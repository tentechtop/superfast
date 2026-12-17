"""Independent bitmap/integer facts; no snapshot authentication or BLS."""
import argparse
import hashlib
import json
import pathlib
import re
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
VECTOR = ROOT / "tests/vectors/encoding/quorum-bitmap-v0.1.json"
CONTEXT = ROOT / "tests/vectors/encoding/context-v0.1.json"


def lf_digest(path):
    return hashlib.sha256(path.read_text(encoding="utf-8").replace("\r\n", "\n").encode()).hexdigest()


def integer(value):
    if not isinstance(value, str) or not re.fullmatch(r"0|[1-9][0-9]*", value):
        raise ValueError("canonical decimal fixture")
    return int(value)


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{64}", value):
        raise ValueError("32-byte canonical fixture identifier")
    return bytes.fromhex(value)


def facts(value):
    required = {"id", "members", "selected", "maxWireBytes", "hex", "total", "selectedWeight", "signerCount", "meetsWeightThreshold"}
    if set(value) != required or not value["members"]:
        raise ValueError("exact nonempty fixture fields")
    members = []
    keys = set()
    ids = set()
    for member in value["members"]:
        if set(member) != {"id", "keyID", "weight"}:
            raise ValueError("exact member fields")
        member_id, key = identifier(member["id"]), identifier(member["keyID"])
        weight = integer(member["weight"])
        if member_id in ids or key in keys or weight <= 0:
            raise ValueError("duplicate or nonpositive member")
        ids.add(member_id)
        keys.add(key)
        members.append((member_id, weight))
    members.sort(key=lambda m: m[0])
    positions = {member_id: i for i, (member_id, _) in enumerate(members)}
    selected = [identifier(v) for v in value["selected"]]
    if len(set(selected)) != len(selected) or not set(selected) <= ids:
        raise ValueError("duplicate or unknown selection")
    n = len(members)
    bitmap = bytearray(n // 8 + bool(n % 8))
    for member_id in selected:
        i = positions[member_id]
        bitmap[i // 8] |= 1 << (i % 8)
    wire = struct.pack("<I", len(bitmap)) + bitmap
    budget = value["maxWireBytes"]
    if type(budget) is not int or not 5 <= budget <= 16388 or len(wire) > budget:
        raise ValueError("fixture budget")
    raw = bytes.fromhex(value["hex"])
    if len(raw) < 4 or struct.unpack("<I", raw[:4])[0] != len(bitmap) or len(raw) != 4 + len(bitmap):
        raise ValueError("fixed length/prefix")
    if n % 8 and raw[-1] >> (n % 8):
        raise ValueError("fixed padding")
    decoded_ids = {member_id for i, (member_id, _) in enumerate(members) if raw[4 + i // 8] & (1 << (i % 8))}
    total = sum(weight for _, weight in members)
    chosen = sum(weight for member_id, weight in members if member_id in decoded_ids)
    threshold = 3 * chosen > 2 * total
    passed = (raw == wire and decoded_ids == set(selected) and str(total) == value["total"]
              and str(chosen) == value["selectedWeight"] and type(value["signerCount"]) is int
              and len(decoded_ids) == value["signerCount"] and type(value["meetsWeightThreshold"]) is bool
              and threshold == value["meetsWeightThreshold"])
    return {"id": value["id"], "result": "passed" if passed else "failed", "hex": wire.hex(),
            "total": str(total), "selectedWeight": str(chosen), "signerCount": len(decoded_ids), "meetsWeightThreshold": threshold}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    output = pathlib.Path(args.output).resolve()
    allowed = ROOT / "docs/progress/evidence/f2-bitmap-2026-10-12"
    if output.parent != allowed.resolve() or not re.fullmatch(r"(?:final|wip)[a-z0-9-]*-python\.json", output.name):
        parser.error("output must be a fresh named Python report in this batch directory")
    if output.exists() or output.is_symlink():
        parser.error("preserve existing report")
    for path in [VECTOR, CONTEXT]:
        if not path.is_file() or path.stat().st_size > 1024 * 1024:
            raise ValueError("fixture type/budget")
    doc = json.loads(VECTOR.read_bytes())
    if set(doc) != {"format", "version", "contextVectorsSHA256LF", "contextPrepareHex", "vectors"}:
        raise ValueError("exact fixture metadata")
    if doc["format"] != "superfast.f2.quorum-bitmap-vectors.v1" or doc["version"] != "0.1.0":
        raise ValueError("fixture metadata")
    old = json.loads(CONTEXT.read_bytes())
    expected_context = next(v["hex"] for v in old["vectors"] if v["id"] == "prepare-distinct")
    if doc["contextVectorsSHA256LF"] != lf_digest(CONTEXT) or doc["contextPrepareHex"] != expected_context:
        raise ValueError("fixed context binding")
    if len(doc["vectors"]) != 15 or len({v["id"] for v in doc["vectors"]}) != 15:
        raise ValueError("complete unique corpus")
    rows = [facts(v) for v in doc["vectors"]]
    files = ["tests/vectors/encoding/quorum_bitmap_reference.py", "tests/vectors/encoding/quorum-bitmap-v0.1.json",
             "tests/vectors/encoding/context-v0.1.json", "docs/protocol-freeze/complete-message-layouts.md",
             "superfas-node/internal/protocol/quorumbitmap/bitmap.go"]
    passed = all(r["result"] == "passed" for r in rows)
    report = {"result": "passed" if passed else "failed", "actualExitCode": 0 if passed else 1,
              "scope": "15 independent stdlib bitmap/integer facts only; same author, not independent review, authenticated sets, signatures, QCs or finality.",
              "runtime": sys.version, "executable": sys.executable, "command": sys.argv,
              "fixtureSHA256": hashlib.sha256(VECTOR.read_bytes()).hexdigest(), "rows": rows,
              "sourceHashes": [{"path": p, "algorithm": "sha256-utf8-LF", "sha256": lf_digest(ROOT / p)} for p in files]}
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print(json.dumps({"result": report["result"], "rows": len(rows)}))
    return report["actualExitCode"]


if __name__ == "__main__":
    sys.exit(main())
