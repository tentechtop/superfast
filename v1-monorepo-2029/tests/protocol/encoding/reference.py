"""Offline independent F2 primitive oracle; no node, signatures, or network schema."""

import argparse
import hashlib
import json
import platform
import random
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

VERSION = "0.1.0"
UNSET = object()
HARD_LIMITS = {
    "maxInputBytes": 65536,
    "maxOutputBytes": 65536,
    "maxCollectionBytes": 16384,
    "maxStringBytes": 8192,
    "maxFixedBytes": 16384,
    "maxEnumVariants": 64,
}
WIDTHS = {"u8": 1, "u16": 2, "u32": 4, "u64": 8, "u128": 16}
LEAVES = set(WIDTHS) | {"bool", "bytes", "string", "unit"}


class ReferenceError(ValueError):
    pass


def require(condition, detail):
    if not condition:
        raise ReferenceError(detail)


def exact_dict(value, keys):
    require(type(value) is dict and set(value) == set(keys), "exact object fields required")


def limits_for(supplied=UNSET):
    supplied = {} if supplied is UNSET else supplied
    require(type(supplied) is dict, "limits must be an object")
    limits = HARD_LIMITS.copy()
    for key, value in supplied.items():
        require(key in HARD_LIMITS, "unknown limit")
        low = 1 if key == "maxEnumVariants" else 0
        require(type(value) is int and low <= value <= HARD_LIMITS[key], "invalid/increased limit")
        limits[key] = value
    return limits


def leaf_schema(schema, limits):
    if type(schema) is str and schema in LEAVES:
        return schema, None
    exact_dict(schema, ["type", "length"])
    require(schema["type"] == "fixedbytes", "unsupported leaf type")
    length = schema["length"]
    require(type(length) is int and 0 <= length <= limits["maxFixedBytes"], "fixedbytes bounds")
    return "fixedbytes", length


def schema_for(schema, limits):
    if type(schema) is dict and schema.get("type") == "option":
        exact_dict(schema, ["type", "value"])
        return "option", leaf_schema(schema["value"], limits)
    if type(schema) is dict and schema.get("type") == "enum":
        exact_dict(schema, ["type", "variants"])
        variants = schema["variants"]
        require(type(variants) is list and 1 <= len(variants) <= limits["maxEnumVariants"], "enum bounds")
        return "enum", tuple(leaf_schema(item, limits) for item in variants)
    return leaf_schema(schema, limits)


def strict_hex(text, cap):
    require(type(text) is str and len(text) <= cap * 2, "hex type or resource bound")
    require(re.fullmatch(r"(?:[0-9a-f]{2})*", text) is not None, "canonical hex required")
    return bytes.fromhex(text)


def utf8_size(text):
    size = 0
    for character in text:
        scalar = ord(character)
        require(not 0xD800 <= scalar <= 0xDFFF, "unpaired surrogate")
        size += 1 if scalar < 0x80 else 2 if scalar < 0x800 else 3 if scalar < 0x10000 else 4
    return size


def value_from_json(schema, value, limits):
    kind, child = schema
    if kind == "option":
        if value is None:
            return None
        exact_dict(value, ["some"])
        return {"some": value_from_json(child, value["some"], limits)}
    if kind == "enum":
        exact_dict(value, ["index", "value"])
        index = value["index"]
        require(type(index) is int and 0 <= index < len(child), "enum index")
        return {"index": index, "value": value_from_json(child[index], value["value"], limits)}
    if kind in {"u64", "u128"}:
        exact_dict(value, ["decimal"])
        text = value["decimal"]
        require(type(text) is str, "decimal string required")
        require(len(text) <= (20 if kind == "u64" else 39), "decimal width bound")
        require(re.fullmatch(r"0|[1-9][0-9]*", text) is not None, "canonical decimal required")
        number = int(text)
        require(number < 1 << (WIDTHS[kind] * 8), "integer overflow")
        return number
    if kind in WIDTHS:
        require(type(value) is int and 0 <= value < 1 << (WIDTHS[kind] * 8), "integer range/type")
        return value
    if kind in {"bytes", "fixedbytes"}:
        exact_dict(value, ["hexBytes"])
        cap = limits["maxCollectionBytes"] if kind == "bytes" else limits["maxFixedBytes"]
        result = strict_hex(value["hexBytes"], cap)
        if kind == "fixedbytes":
            require(len(result) == child, "fixedbytes exact size")
        return result
    if kind == "bool":
        require(type(value) is bool, "boolean required")
    elif kind == "string":
        require(type(value) is str, "string required")
        # Count Unicode scalar bytes before allocating an encoded payload.
        require(len(value) <= limits["maxStringBytes"], "string lower byte bound")
        require(utf8_size(value) <= limits["maxStringBytes"], "string UTF8 byte bound")
    elif kind == "unit":
        require(value is None, "unit requires null")
    return value


def encode_value(schema, value, limits, budget):
    kind, child = schema
    if kind == "option":
        require(budget >= 1, "output prefix bound")
        return b"\0" if value is None else b"\1" + encode_value(child, value["some"], limits, budget - 1)
    if kind == "enum":
        require(budget >= 1, "output prefix bound")
        return bytes([value["index"]]) + encode_value(child[value["index"]], value["value"], limits, budget - 1)
    if kind in WIDTHS:
        require(budget >= WIDTHS[kind], "output integer bound")
        return value.to_bytes(WIDTHS[kind], byteorder="little", signed=False)
    if kind == "bool":
        require(budget >= 1, "output bool bound")
        return b"\1" if value else b"\0"
    if kind == "unit":
        return b""
    if kind == "fixedbytes":
        require(budget >= len(value), "output fixed bound")
        return bytes(value)
    if kind == "bytes":
        require(budget >= 4 + len(value), "output bytes bound")
        return len(value).to_bytes(4, "little") + value
    if kind == "string":
        require(budget >= 4 + utf8_size(value), "output string bound")
        encoded = value.encode("utf-8", errors="strict")
        return len(encoded).to_bytes(4, "little") + encoded
    raise ReferenceError("unknown normalized schema")


class Reader:
    def __init__(self, data, limits):
        require(type(data) is bytes and len(data) <= limits["maxInputBytes"], "input type/bound")
        self.data = data
        self.offset = 0
        self.limits = limits

    def take(self, length):
        require(0 <= length <= len(self.data) - self.offset, "truncated input")
        start = self.offset
        self.offset += length
        return self.data[start:self.offset]

    def value(self, schema):
        kind, child = schema
        if kind in WIDTHS:
            return int.from_bytes(self.take(WIDTHS[kind]), "little", signed=False)
        if kind == "unit":
            return None
        if kind == "bool":
            byte = self.take(1)[0]
            require(byte in {0, 1}, "invalid boolean tag")
            return byte == 1
        if kind == "fixedbytes":
            return bytes(self.take(child))
        if kind in {"bytes", "string"}:
            length = int.from_bytes(self.take(4), "little", signed=False)
            cap = self.limits["maxCollectionBytes"] if kind == "bytes" else self.limits["maxStringBytes"]
            require(length <= cap, "declared collection byte bound")
            raw = self.take(length)
            if kind == "bytes":
                return bytes(raw)
            try:
                return raw.decode("utf-8", errors="strict")
            except UnicodeDecodeError as error:
                raise ReferenceError("invalid UTF8") from error
        if kind == "option":
            tag = self.take(1)[0]
            require(tag in {0, 1}, "invalid option tag")
            return None if tag == 0 else {"some": self.value(child)}
        if kind == "enum":
            index = self.take(1)[0]
            require(index < len(child), "invalid enum discriminant")
            return {"index": index, "value": self.value(child[index])}
        raise ReferenceError("unknown schema")


def json_value(schema, value):
    kind, child = schema
    if kind in {"u64", "u128"}:
        return {"decimal": str(value)}
    if kind in {"bytes", "fixedbytes"}:
        return {"hexBytes": value.hex()}
    if kind == "option":
        return None if value is None else {"some": json_value(child, value["some"])}
    if kind == "enum":
        return {"index": value["index"], "value": json_value(child[value["index"]], value["value"])}
    return value


def encode(schema, json_input, supplied=UNSET):
    limits = limits_for(supplied)
    normalized = schema_for(schema, limits)
    value = value_from_json(normalized, json_input, limits)
    encoded = encode_value(normalized, value, limits, limits["maxOutputBytes"])
    require(len(encoded) <= limits["maxOutputBytes"], "complete output bound")
    return encoded


def decode(schema, data, supplied=UNSET):
    limits = limits_for(supplied)
    normalized = schema_for(schema, limits)
    reader = Reader(data, limits)
    value = reader.value(normalized)
    require(reader.offset == len(data), "trailing data")
    return json_value(normalized, value)


def derived_cases():
    rng = random.Random(20261012)
    rows = []
    for kind, width in WIDTHS.items():
        top = (1 << (width * 8)) - 1
        numbers = sorted({0, 1, top // 2, top // 2 + 1, top - 1, top} | {rng.getrandbits(width * 8) for _ in range(40)})
        for number in numbers:
            value = {"decimal": str(number)} if width >= 8 else number
            rows.append({"id": f"python-{kind}-{number}", "schema": kind, "value": value, "hex": number.to_bytes(width, "little").hex()})
    for value in ["", "A", "\u0000", "中", "😀", "\ufeffA", "é", "e\u0301"]:
        raw = value.encode("utf-8", errors="strict")
        rows.append({"id": "python-string-" + str(len(rows)), "schema": "string", "value": value, "hex": (len(raw).to_bytes(4, "little") + raw).hex()})
    return rows


def run(root, output):
    sources = ["reference.py", "interop.mjs", "codec.mjs", "codec.test.mjs", "vectors.json", "README.md", "run.mjs"]
    paths = ["tests/protocol/encoding/" + name for name in sources] + ["docs/protocol-freeze/encoding-primitives.md"]
    def hashes_for_sources():
        return [{"path": p, "algorithm": "sha256-utf8-LF", "sha256": hashlib.sha256((root / p).read_text(encoding="utf-8").replace("\r\n", "\n").encode()).hexdigest()} for p in paths]
    hashes = hashes_for_sources()
    vector_path = root / "tests/protocol/encoding/vectors.json"
    require(vector_path.stat().st_size <= 1024 * 1024, "fixture byte bound")
    document = json.loads(vector_path.read_text(encoding="utf-8-sig"))
    require(document["format"] == "superfast.f2.literal-vectors.v1" and document["version"] == VERSION, "fixture format")
    require(type(document["valid"]) is list and type(document["invalid"]) is list, "fixture arrays")
    cases = document["valid"] + document["invalid"]
    require(document["valid"] and document["invalid"] and len(cases) <= 1000, "nonempty bounded matrix")
    identifiers = [case["id"] for case in cases]
    require(all(type(item) is str and item for item in identifiers) and len(set(identifiers)) == len(identifiers), "unique ids")
    rows = []
    for case in document["valid"]:
        try:
            expected = strict_hex(case["hex"], HARD_LIMITS["maxInputBytes"])
            supplied = case.get("limits", UNSET)
            encoded = encode(case["schema"], case["value"], supplied)
            decoded = decode(case["schema"], expected, supplied)
            normalized = schema_for(case["schema"], limits_for(supplied))
            value = json_value(normalized, value_from_json(normalized, case["value"], limits_for(supplied)))
            rows.append({"id": case["id"], "kind": "valid", "result": "passed" if encoded == expected and decoded == value else "failed", "actualHex": encoded.hex(), "decoded": decoded})
        except ReferenceError as error:
            rows.append({"id": case["id"], "kind": "valid", "result": "failed", "error": str(error)})
    for case in document["invalid"]:
        try:
            supplied = case.get("limits", UNSET)
            limits = limits_for(supplied)
            schema = schema_for(case["schema"], limits)
            if case["operation"] == "decode":
                decode(case["schema"], strict_hex(case["hex"], HARD_LIMITS["maxInputBytes"]), supplied)
            elif case["operation"] == "encode":
                encode(case["schema"], case["value"], supplied)
            elif case["operation"] == "fromJsonValue":
                value_from_json(schema, case["value"], limits)
            else:
                raise RuntimeError("unknown vector operation")
            rows.append({"id": case["id"], "kind": "invalid", "result": "failed", "error": "accepted invalid vector"})
        except ReferenceError as error:
            rows.append({"id": case["id"], "kind": "invalid", "result": "passed", "rejection": str(error), "limitation": "Independent rejection fact; Python does not implement Node error-code mapping."})
    stable = hashes == hashes_for_sources()
    result = "passed" if stable and rows and all(row["result"] == "passed" for row in rows) else "failed"
    report = {"result": result, "actualExitCode": 0 if result == "passed" else 1, "reference": {"version": VERSION, "command": sys.argv, "runtime": sys.version, "executable": sys.executable, "platform": platform.system(), "machine": platform.machine(), "sourceHashes": hashes}, "scope": "Independent Python stdlib integer/UTF8/reader facts for Node literal vectors. Both runtimes on Windows host, no Go/RN/native/cross-platform/signature/network acceptance.", "count": len(rows), "validCount": len(document["valid"]), "invalidCount": len(document["invalid"]), "checks": rows}
    output.parent.mkdir(parents=True, exist_ok=True)
    report["recordedAt"] = datetime.now(timezone.utc).isoformat()
    report["sourceStable"] = stable
    output.write_text(json.dumps(report, ensure_ascii=True, indent=2) + "\n", encoding="utf-8")
    derived = derived_cases()
    (output.parent / "python-derived-vectors.json").write_text(json.dumps({"format": "superfast.f2.python-derived.v1", "seed": 20261012, "cases": derived}, ensure_ascii=True, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"result": result, "count": len(rows), "derivedCount": len(derived), "failed": [row for row in rows if row["result"] != "passed"]}))
    return 0 if result == "passed" else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    repository = Path(__file__).resolve().parents[3]
    report_path = Path(args.output).resolve()
    try:
        report_relative = report_path.relative_to(repository).as_posix().lower()
    except ValueError:
        parser.error("output must remain inside checkout")
    if re.fullmatch(r"docs/progress/evidence/f2-codec-2026-10-12/(?:final|wip)[a-z0-9-]*-python\.json", report_relative) is None:
        parser.error("output must be a final*-python.json or wip*-python.json in this batch evidence directory")
    derived_path = report_path.parent / "python-derived-vectors.json"
    if report_path == derived_path:
        parser.error("report cannot overwrite derived fixture")
    sys.exit(run(repository, report_path))
