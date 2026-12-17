#!/usr/bin/env python3
"""Independent SFTXPRE1 byte facts; Python standard library only.

This file implements the written candidate contract, not Go/TS behavior. It
does not sign, hash a transaction identifier, inspect balances, or authorize an
operation. SHA256 below is used only for evidence-file provenance.
"""

import argparse
import copy
import hashlib
import json
import os
import pathlib
import struct
import sys
import sysconfig
from collections import Counter
from datetime import datetime, timezone

FORMAT = "superfast.f2f3.account-wire-vectors.v1"
RESULT_FORMAT = "superfast.f2f3.account-wire-reference-result.v1"
DOMAIN = b"SFTXPRE1"
MAX_BYTES = 317
FIELDS = {
    "version", "kind", "networkIDHex", "chainIDLEHex", "genesisHashHex",
    "rulesDigestHex", "senderHex", "generation", "nonce", "validFromHeight",
    "validThroughHeight", "maxFeeLEHex", "resourceLimit", "maxUnitFeeLEHex",
    "recipientHex", "amountLEHex",
}
WIDTHS = {
    "networkIDHex": 32, "chainIDLEHex": 32, "genesisHashHex": 32,
    "rulesDigestHex": 32, "senderHex": 20, "maxFeeLEHex": 32,
    "maxUnitFeeLEHex": 32, "recipientHex": 20, "amountLEHex": 32,
}
UINT_FIELDS = (
    "generation", "nonce", "validFromHeight", "validThroughHeight",
    "resourceLimit",
)
CONTRACT = {
    "domain": "SFTXPRE1", "version": 1, "purpose": 1, "entry": 1,
    "headerBytes": 13, "commonBytes": 265, "recipientEnd": 285,
    "nativeTransferKind": 0, "nativeTransferBytes": 317,
    "closeAccountKind": 1, "closeAccountBytes": 285,
    "hardMaxBytes": 317, "closeHostAmountMustBeZero": True,
    "zeroFieldsAndReverseHeightsAreSyntax": True,
    "encodeErrorOrder": [
        "LIMIT_CONFIG", "VERSION", "KIND", "LIMIT_OUTPUT", "UNUSED_AMOUNT",
    ],
    "decodeErrorOrder": [
        "LIMIT_CONFIG", "LIMIT_INPUT", "HEADER_TRUNCATED", "DOMAIN",
        "VERSION", "PURPOSE", "ENTRY", "KIND", "BODY_TRUNCATED", "TRAILING",
    ],
    "meaning": "unverified native account statement only; no signature, transaction ID, acceptance, fee or balance execution",
}


class WireError(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def exact_keys(obj, keys, context):
    if not isinstance(obj, dict) or set(obj) != set(keys):
        raise AssertionError("unexpected keys in " + context)


def fixed_hex(value, width):
    if not isinstance(value, str) or len(value) != width * 2:
        raise AssertionError("fixed-width hex length")
    if any(c not in "0123456789abcdef" for c in value):
        raise AssertionError("noncanonical hex")
    return bytes.fromhex(value)


def unsigned_decimal(value, bits):
    if not isinstance(value, str) or not value or not value.isascii() or not value.isdecimal():
        raise AssertionError("unsigned decimal string")
    if len(value) > 1 and value[0] == "0":
        raise AssertionError("noncanonical unsigned decimal")
    result = int(value)
    if result >= 1 << bits:
        raise AssertionError("unsigned decimal overflow")
    return result


def validate_fields(fields):
    exact_keys(fields, FIELDS, "fields")
    for name, width in WIDTHS.items():
        fixed_hex(fields[name], width)
    for name in UINT_FIELDS:
        unsigned_decimal(fields[name], 64)
    for name, upper in (("version", 65535), ("kind", 255)):
        if type(fields[name]) is not int or not 0 <= fields[name] <= upper:
            raise AssertionError("host integer range")


def validate_limits(limits):
    exact_keys(limits, {"maxInputBytes", "maxOutputBytes"}, "limits")
    if any(type(value) is not int or not 1 <= value <= MAX_BYTES for value in limits.values()):
        raise WireError("LIMIT_CONFIG")


def encode(fields, limits):
    validate_limits(limits)
    validate_fields(fields)
    if fields["version"] != 1:
        raise WireError("VERSION")
    kind = fields["kind"]
    if kind not in (0, 1):
        raise WireError("KIND")
    size = 317 if kind == 0 else 285
    if size > limits["maxOutputBytes"]:
        raise WireError("LIMIT_OUTPUT")
    if kind == 1 and fixed_hex(fields["amountLEHex"], 32) != bytes(32):
        raise WireError("UNUSED_AMOUNT")
    raw = DOMAIN + struct.pack("<HBBB", fields["version"], 1, 1, kind)
    for name in ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex", "senderHex"):
        raw += bytes.fromhex(fields[name])
    for name in ("generation", "nonce", "validFromHeight", "validThroughHeight"):
        raw += struct.pack("<Q", int(fields[name]))
    raw += bytes.fromhex(fields["maxFeeLEHex"])
    raw += struct.pack("<Q", int(fields["resourceLimit"]))
    raw += bytes.fromhex(fields["maxUnitFeeLEHex"])
    raw += bytes.fromhex(fields["recipientHex"])
    if kind == 0:
        raw += bytes.fromhex(fields["amountLEHex"])
    assert len(raw) == size
    return raw


def decode(raw, limits):
    validate_limits(limits)
    if len(raw) > limits["maxInputBytes"]:
        raise WireError("LIMIT_INPUT")
    if len(raw) < 13:
        raise WireError("TRUNCATED")
    if raw[:8] != DOMAIN:
        raise WireError("DOMAIN")
    version, purpose, entry, kind = struct.unpack_from("<HBBB", raw, 8)
    if version != 1:
        raise WireError("VERSION")
    if purpose != 1:
        raise WireError("PURPOSE")
    if entry != 1:
        raise WireError("ENTRY")
    if kind not in (0, 1):
        raise WireError("KIND")
    size = 317 if kind == 0 else 285
    if len(raw) < size:
        raise WireError("TRUNCATED")
    if len(raw) > size:
        raise WireError("TRAILING")
    fields = {"version": version, "kind": kind}
    offset = 13
    for name in ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex", "senderHex"):
        width = WIDTHS[name]
        fields[name] = raw[offset:offset + width].hex()
        offset += width
    for name in ("generation", "nonce", "validFromHeight", "validThroughHeight"):
        fields[name] = str(struct.unpack_from("<Q", raw, offset)[0])
        offset += 8
    fields["maxFeeLEHex"] = raw[offset:offset + 32].hex()
    offset += 32
    fields["resourceLimit"] = str(struct.unpack_from("<Q", raw, offset)[0])
    offset += 8
    fields["maxUnitFeeLEHex"] = raw[offset:offset + 32].hex()
    offset += 32
    fields["recipientHex"] = raw[offset:offset + 20].hex()
    offset += 20
    fields["amountLEHex"] = raw[offset:offset + 32].hex() if kind == 0 else bytes(32).hex()
    if kind == 0:
        offset += 32
    assert offset == size
    validate_fields(fields)
    return fields


def blank(kind=0):
    result = {name: bytes(width).hex() for name, width in WIDTHS.items()}
    result.update({name: "0" for name in UINT_FIELDS})
    result.update(version=1, kind=kind)
    return result


def limits(input_size=317, output_size=317):
    return {"maxInputBytes": input_size, "maxOutputBytes": output_size}


def mutation(raw, offset, replacement):
    result = bytearray(raw)
    result[offset:offset + len(replacement)] = replacement
    return bytes(result)


def verify_anchors(corpus):
    """Run the six literal byte anchors on generation and every replay."""
    statements = corpus["statements"]
    assert statements[0]["rawHex"] == "53465458505245310100010100" + "00" * 304
    assert len(bytes.fromhex(statements[2]["rawHex"])) == 285
    assert bytes.fromhex(statements[1]["rawHex"])[161:169] == bytes.fromhex("ffffffffffffffff")
    assert bytes.fromhex(statements[1]["rawHex"])[169:177] == bytes.fromhex("0807060504030201")
    assert bytes.fromhex(statements[2]["rawHex"])[265:285] == bytes.fromhex("55" * 20)
    assert bytes.fromhex(statements[2]["rawHex"])[233:265] == bytes.fromhex("0100" + "00" * 30)


def generate():
    zero = blank()
    wide = blank()
    for index, (name, width) in enumerate(WIDTHS.items()):
        wide[name] = bytes((index * 31 + position * 7 + 3) % 256 for position in range(width)).hex()
    wide.update(generation=str((1 << 64) - 1), nonce="72623859790382856",
                validFromHeight="18446744073709551614", validThroughHeight="3",
                resourceLimit=str((1 << 64) - 1))
    close = blank(1)
    close.update(networkIDHex="11" * 32, chainIDLEHex="ff" * 32,
                 genesisHashHex="22" * 32, rulesDigestHex="33" * 32,
                 senderHex="44" * 20, generation="17", nonce="19",
                 validFromHeight="29", validThroughHeight="31",
                 maxFeeLEHex="ff" * 32, resourceLimit="37",
                 maxUnitFeeLEHex="0100" + "00" * 30, recipientHex="55" * 20)
    reverse = blank(1)
    reverse.update(generation=str((1 << 64) - 1), nonce=str((1 << 64) - 1),
                   validFromHeight="100", validThroughHeight="7", resourceLimit="1",
                   recipientHex="a5" * 20)
    statements = []
    for name, fields in (("zero-transfer", zero), ("wide-transfer", wide),
                         ("close-target", close), ("reverse-close", reverse)):
        statements.append({"id": name, "fields": fields, "rawHex": encode(fields, limits()).hex()})

    dec, enc = [], []

    def d(name, raw, expected_code=None, expected=None, cap=None):
        dec.append({"id": name, "inputHex": raw.hex(), "limits": cap or limits(),
                    "expectedCode": expected_code, "expected": expected})

    def e(name, fields, expected_code=None, expected_hex=None, cap=None):
        enc.append({"id": name, "fields": copy.deepcopy(fields), "limits": cap or limits(),
                    "expectedCode": expected_code, "expectedHex": expected_hex})

    for statement in statements:
        d(statement["id"], bytes.fromhex(statement["rawHex"]), expected=statement["fields"])
        e(statement["id"], statement["fields"], expected_hex=statement["rawHex"])
    transfer = bytes.fromhex(statements[1]["rawHex"])
    close_raw = bytes.fromhex(statements[2]["rawHex"])
    cuts = (0, 1, 7, 8, 9, 10, 11, 12, 13, 44, 76, 108, 140, 160,
            168, 176, 184, 192, 224, 232, 264, 284, 285, 316)
    for size in cuts:
        d("transfer-truncated-" + str(size), transfer[:size], "TRUNCATED")
    for size in (13, 160, 169, 233, 265, 284):
        d("close-truncated-" + str(size), close_raw[:size], "TRUNCATED")

    d("wrong-domain", mutation(transfer, 0, b"X"), "DOMAIN")
    d("wrong-version-zero", mutation(transfer, 8, b"\x00\x00"), "VERSION")
    d("wrong-version-max", mutation(transfer, 8, b"\xff\xff"), "VERSION")
    d("wrong-purpose", mutation(transfer, 10, b"\x00"), "PURPOSE")
    d("wrong-entry", mutation(transfer, 11, b"\x02"), "ENTRY")
    d("wrong-kind-two", mutation(transfer, 12, b"\x02"), "KIND")
    d("wrong-kind-max", mutation(transfer, 12, b"\xff"), "KIND")
    d("transfer-kind-close-trailing", mutation(transfer, 12, b"\x01"), "TRAILING")
    d("close-kind-transfer-truncated", mutation(close_raw, 12, b"\x00"), "TRUNCATED")
    d("close-extra-zero", close_raw + b"\x00", "TRAILING")
    d("close-extra-transfer-size", close_raw + bytes(32), "TRAILING")
    d("transfer-extra-zero-input-budget-first", transfer + b"\x00", "LIMIT_INPUT")

    bad_all = bytearray(transfer[:13])
    bad_all[0] = 0
    bad_all[8:10] = bytes(2)
    bad_all[10:13] = bytes(3)
    d("domain-precedes-other-header-errors", bytes(bad_all), "DOMAIN")
    bad_all[0:8] = DOMAIN
    d("version-precedes-purpose-entry-kind", bytes(bad_all), "VERSION")
    bad_all[8:10] = b"\x01\x00"
    d("purpose-precedes-entry-kind-body", bytes(bad_all), "PURPOSE")
    bad_all[10] = 1
    bad_all[12] = 255
    d("entry-precedes-kind-body", bytes(bad_all), "ENTRY")
    bad_all[11] = 1
    d("kind-precedes-body-truncated", bytes(bad_all), "KIND")
    d("short-header-precedes-domain", bytes(12), "TRUNCATED")
    d("input-budget-precedes-short-header", bytes(12), "LIMIT_INPUT", cap=limits(11))
    d("input-budget-precedes-domain", bytes(13), "LIMIT_INPUT", cap=limits(12))
    d("config-precedes-input-and-header", bytes(318), "LIMIT_CONFIG", cap=limits(0))

    d("transfer-input-exact-output-one", transfer, expected=wide, cap=limits(317, 1))
    d("close-input-exact-output-one", close_raw, expected=close, cap=limits(285, 1))
    d("transfer-input-one-short", transfer, "LIMIT_INPUT", cap=limits(316))
    d("close-input-one-short", close_raw, "LIMIT_INPUT", cap=limits(284))
    for label, cap in (("input-zero", limits(0)), ("output-zero", limits(317, 0)),
                       ("input-over-hard-max", limits(318)), ("output-over-hard-max", limits(317, 318))):
        d("config-" + label, transfer, "LIMIT_CONFIG", cap=cap)
        e("config-" + label, wide, "LIMIT_CONFIG", cap=cap)

    for version in (0, 65535):
        changed = copy.deepcopy(wide)
        changed["version"] = version
        e("version-" + str(version), changed, "VERSION")
    for kind in (2, 255):
        changed = copy.deepcopy(wide)
        changed["kind"] = kind
        e("kind-" + str(kind), changed, "KIND")
    e("transfer-output-exact-input-one", wide, expected_hex=transfer.hex(), cap=limits(1, 317))
    e("close-output-exact-input-one", close, expected_hex=close_raw.hex(), cap=limits(1, 285))
    e("transfer-output-one-short", wide, "LIMIT_OUTPUT", cap=limits(317, 316))
    e("close-output-one-short", close, "LIMIT_OUTPUT", cap=limits(317, 284))
    e("transfer-output-one", wide, "LIMIT_OUTPUT", cap=limits(317, 1))
    e("close-output-one", close, "LIMIT_OUTPUT", cap=limits(317, 1))
    unused = copy.deepcopy(close)
    unused["amountLEHex"] = "01" + "00" * 31
    e("close-unused-amount-low-bit", unused, "UNUSED_AMOUNT")
    unused_high = copy.deepcopy(close)
    unused_high["amountLEHex"] = "00" * 31 + "80"
    e("close-unused-amount-high-bit", unused_high, "UNUSED_AMOUNT")
    e("output-precedes-unused-amount", unused, "LIMIT_OUTPUT", cap=limits(317, 284))
    version_kind = copy.deepcopy(unused)
    version_kind.update(version=0, kind=255)
    e("version-precedes-kind-output-unused", version_kind, "VERSION", cap=limits(317, 1))
    e("config-precedes-version-kind-output-unused", version_kind, "LIMIT_CONFIG", cap=limits(0, 1))
    unknown = copy.deepcopy(unused)
    unknown["kind"] = 255
    e("kind-precedes-output-unused", unknown, "KIND", cap=limits(317, 1))

    return {"format": FORMAT, "version": "0.1.0", "contract": CONTRACT,
            "statements": statements, "decodeCases": dec, "encodeCases": enc}


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise AssertionError("duplicate JSON key")
        result[key] = value
    return result


def verify(corpus):
    exact_keys(corpus, {"format", "version", "contract", "statements", "decodeCases", "encodeCases"}, "corpus")
    assert corpus["format"] == FORMAT and corpus["version"] == "0.1.0"
    assert corpus["contract"] == CONTRACT
    for family, count in (("statements", 4), ("decodeCases", 63), ("encodeCases", 24)):
        assert isinstance(corpus[family], list) and len(corpus[family]) == count
    ids = set()
    counts = Counter()
    for statement in corpus["statements"]:
        exact_keys(statement, {"id", "fields", "rawHex"}, "statement")
        assert isinstance(statement["id"], str) and statement["id"].strip()
        assert statement["id"] not in ids
        ids.add(statement["id"])
        raw = bytes.fromhex(statement["rawHex"])
        assert encode(statement["fields"], limits()) == raw
        assert decode(raw, limits()) == statement["fields"]
    verify_anchors(corpus)
    for family in ("decodeCases", "encodeCases"):
        ids = set()
        for case in corpus[family]:
            expected_keys = {"id", "limits", "expectedCode"}
            expected_keys |= {"inputHex", "expected"} if family == "decodeCases" else {"fields", "expectedHex"}
            exact_keys(case, expected_keys, family)
            assert isinstance(case["id"], str) and case["id"].strip()
            assert case["id"] not in ids
            ids.add(case["id"])
            try:
                actual = decode(bytes.fromhex(case["inputHex"]), case["limits"]) if family == "decodeCases" else encode(case["fields"], case["limits"]).hex()
            except WireError as error:
                assert error.code == case["expectedCode"], (family, case["id"], error.code, case["expectedCode"])
                assert case["expected" if family == "decodeCases" else "expectedHex"] is None
                counts[error.code] += 1
            else:
                assert case["expectedCode"] is None, (family, case["id"])
                assert actual == case["expected" if family == "decodeCases" else "expectedHex"], (family, case["id"])
                counts["success"] += 1
    return counts


def digest(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def provenance():
    records = []
    seen = set()
    for name, module in sorted(sys.modules.items()):
        filename = getattr(module, "__file__", None)
        if not filename:
            continue
        path = pathlib.Path(filename).resolve()
        if not path.is_file() or str(path) in seen:
            continue
        seen.add(str(path))
        records.append({"module": name, "path": str(path), "rawSha256": digest(path)})
    for name, path_string in (("python-dll", os.path.join(sys.base_prefix, "python312.dll")),
                              ("stdlib-archive", os.path.join(sys.base_prefix, "python312.zip"))):
        path = pathlib.Path(path_string)
        if path.is_file() and str(path.resolve()) not in seen:
            records.append({"module": name, "path": str(path.resolve()), "rawSha256": digest(path)})
    return records


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    started = datetime.now(timezone.utc).isoformat()
    source = pathlib.Path(__file__).resolve()
    vector = source.with_name("account-wire-v0.1.json")
    if args.generate:
        generated = generate()
        with vector.open("x", encoding="utf-8", newline="\n") as handle:
            json.dump(generated, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
    corpus = json.loads(vector.read_text(encoding="utf-8"), object_pairs_hook=unique_object)
    counts = verify(corpus)
    result = {
        "format": RESULT_FORMAT, "result": "passed", "actualExitCode": 0,
        "startedAtUTC": started, "completedAtUTC": datetime.now(timezone.utc).isoformat(),
        "caseCount": len(corpus["decodeCases"]) + len(corpus["encodeCases"]),
        "decodeCases": len(corpus["decodeCases"]), "encodeCases": len(corpus["encodeCases"]),
        "positiveCases": counts["success"], "negativeCases": sum(counts.values()) - counts["success"],
        "fullStatements": len(corpus["statements"]), "literalAnchors": 6,
        "codeCounts": dict(sorted(counts.items())), "pythonVersion": sys.version,
        "executable": str(pathlib.Path(sys.executable).resolve()),
        "executableRawSha256": digest(sys.executable), "runtimeFiles": provenance(),
        "externalLibraries": [], "distributions": [],
        "sources": [{"path": str(path), "rawSha256": digest(path)} for path in (source, vector)],
        "boundaries": "byte contract only; zero values/reverse heights preserved; no signing, transaction ID, fee/state execution or acceptance",
    }
    with pathlib.Path(args.output).open("x", encoding="utf-8", newline="\n") as handle:
        json.dump(result, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    print(json.dumps({"result": result["result"], "caseCount": result["caseCount"],
                      "decodeCases": result["decodeCases"], "encodeCases": result["encodeCases"],
                      "positiveCases": result["positiveCases"], "negativeCases": result["negativeCases"],
                      "fullStatements": result["fullStatements"]}))


if __name__ == "__main__":
    main()
