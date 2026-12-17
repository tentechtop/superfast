"""Independent JSON host facts from the written SFTXPRE1 wallet contract.

This file never imports the Go/TypeScript codec, old fixtures, or a signer.
bytesHex is a corpus carrier notation; only an exact canonical wrapper models
a Uint8Array. Native JS descriptors, proxies and backing stores are outside
this oracle and must be exercised in Node/Hermes itself.
"""

import argparse
import copy
import datetime
import hashlib
import json
import pathlib
import platform
import sys

MAX64 = (1 << 64) - 1
MAX256 = (1 << 256) - 1
FIELDS = ["version", "kind", "networkID", "chainIDLE", "genesisHash",
          "rulesDigest", "sender", "generation", "nonce", "validFromHeight",
          "validThroughHeight", "maxFeeLE", "resourceLimit", "maxUnitFeeLE",
          "recipient", "amountLE"]
WIDTHS = {"networkID": 32, "chainIDLE": 32, "genesisHash": 32,
          "rulesDigest": 32, "sender": 20, "maxFeeLE": 32,
          "maxUnitFeeLE": 32, "recipient": 20, "amountLE": 32}
U64 = ["generation", "nonce", "validFromHeight", "validThroughHeight", "resourceLimit"]
DEFAULT = {"maxInputBytes": 317, "maxOutputBytes": 317}
CONTRACT = {"intentFields": FIELDS, "byteWidths": WIDTHS, "u64Fields": U64,
            "limitsFields": list(DEFAULT), "hardMaxBytes": 317,
            "carrierNotation": "exact canonical lowercase bytesHex wrapper; other JSON values remain ordinary JS values",
            "nativeJSHostProbes": "not modeled: descriptors, getters, proxies, realms, typed-array slots, SAB/resizable/detached backing",
            "meaning": "unsigned candidate syntax only; no signature, hash, authorization, funds or account state"}
ANCHORS = [{"label": "u64_max_le", "decimal": "18446744073709551615", "littleEndianHex": "ffffffffffffffff"},
           {"label": "u256_max_le", "decimal": "115792089237316195423570985008687907853269984665640564039457584007913129639935", "littleEndianHex": "ff" * 32},
           {"label": "u256_2pow255_le", "decimal": "57896044618658097711785492504343953926634992332820282019728792003956564819968", "littleEndianHex": "00" * 31 + "80"}]
EXPECTED_COUNTS = {"encodeCases": 107, "decodeCases": 30, "amountCases": 23}
EXPECTED_CODES = {"success": 29, "HOST_INTENT": 71, "VERSION": 3, "KIND": 3,
                  "UNUSED_AMOUNT": 1, "LIMIT_OUTPUT": 2, "LIMIT_CONFIG": 26,
                  "LIMIT_INPUT": 3, "HOST_BYTES": 22}


def wrapper(raw):
    return {"bytesHex": bytes(raw).hex()}


def carrier(value):
    if type(value) is not dict or set(value) != {"bytesHex"}:
        return None
    encoded = value["bytesHex"]
    if type(encoded) is not str or len(encoded) % 2 or any(c not in "0123456789abcdef" for c in encoded):
        return None
    return bytes.fromhex(encoded)


def integer_number(value, ceiling):
    return type(value) in (int, float) and value >= 0 and value <= ceiling and int(value) == value


def limits_ok(value):
    if type(value) is not dict or set(value) != set(DEFAULT):
        return False
    return all(integer_number(value[k], 317) and value[k] > 0 for k in DEFAULT)


def canonical_u64(value):
    if type(value) is not str or not 1 <= len(value) <= 20:
        return False
    if any(c not in "0123456789" for c in value) or (len(value) > 1 and value[0] == "0"):
        return False
    return int(value) <= MAX64


def host_intent(value):
    if type(value) is not dict or set(value) != set(FIELDS):
        return False
    if not integer_number(value["version"], 65535) or not integer_number(value["kind"], 255):
        return False
    for key, width in WIDTHS.items():
        raw = carrier(value[key])
        if raw is None or len(raw) != width:
            return False
    return all(canonical_u64(value[key]) for key in U64)


def encode(value, limits):
    if not limits_ok(limits):
        return "LIMIT_CONFIG", None
    if not host_intent(value):
        return "HOST_INTENT", None
    if value["version"] != 1:
        return "VERSION", None
    if value["kind"] not in (0, 1):
        return "KIND", None
    size = 317 if value["kind"] == 0 else 285
    if size > limits["maxOutputBytes"]:
        return "LIMIT_OUTPUT", None
    if value["kind"] == 1 and any(carrier(value["amountLE"])):
        return "UNUSED_AMOUNT", None
    raw = bytearray(b"SFTXPRE1\x01\x00\x01\x01" + bytes([int(value["kind"])]))
    for key in ("networkID", "chainIDLE", "genesisHash", "rulesDigest", "sender"):
        raw.extend(carrier(value[key]))
    for key in ("generation", "nonce", "validFromHeight", "validThroughHeight"):
        raw.extend(int(value[key]).to_bytes(8, "little"))
    raw.extend(carrier(value["maxFeeLE"]))
    raw.extend(int(value["resourceLimit"]).to_bytes(8, "little"))
    raw.extend(carrier(value["maxUnitFeeLE"]))
    raw.extend(carrier(value["recipient"]))
    if value["kind"] == 0:
        raw.extend(carrier(value["amountLE"]))
    assert len(raw) == size
    return None, bytes(raw).hex()


def decode(value, limits):
    if not limits_ok(limits):
        return "LIMIT_CONFIG", None
    raw = carrier(value)
    if raw is None:
        return "HOST_BYTES", None
    if len(raw) > limits["maxInputBytes"]:
        return "LIMIT_INPUT", None
    if len(raw) < 13:
        return "TRUNCATED", None
    if raw[:8] != b"SFTXPRE1":
        return "DOMAIN", None
    if raw[8:10] != b"\x01\x00":
        return "VERSION", None
    if raw[10] != 1:
        return "PURPOSE", None
    if raw[11] != 1:
        return "ENTRY", None
    if raw[12] not in (0, 1):
        return "KIND", None
    size = 317 if raw[12] == 0 else 285
    if len(raw) < size:
        return "TRUNCATED", None
    if len(raw) > size:
        return "TRAILING", None
    value = {"version": 1, "kind": raw[12]}
    offset = 13
    for key in ("networkID", "chainIDLE", "genesisHash", "rulesDigest", "sender"):
        width = WIDTHS[key]
        value[key] = wrapper(raw[offset:offset + width])
        offset += width
    for key in ("generation", "nonce", "validFromHeight", "validThroughHeight"):
        value[key] = str(int.from_bytes(raw[offset:offset + 8], "little"))
        offset += 8
    value["maxFeeLE"] = wrapper(raw[offset:offset + 32])
    offset += 32
    value["resourceLimit"] = str(int.from_bytes(raw[offset:offset + 8], "little"))
    offset += 8
    value["maxUnitFeeLE"] = wrapper(raw[offset:offset + 32])
    offset += 32
    value["recipient"] = wrapper(raw[offset:offset + 20])
    offset += 20
    value["amountLE"] = wrapper(raw[offset:offset + 32] if raw[12] == 0 else bytes(32))
    return None, value


def amount(value):
    raw = carrier(value)
    if raw is None or len(raw) != 32:
        return "HOST_BYTES", None
    return None, str(int.from_bytes(raw, "little"))


def baseline():
    value = {"version": 1, "kind": 0,
             "networkID": wrapper(range(1, 33)),
             "chainIDLE": wrapper((31337).to_bytes(32, "little")),
             "genesisHash": wrapper(range(32, 64)), "rulesDigest": wrapper(range(64, 96)),
             "sender": wrapper(range(160, 180)), "generation": "0", "nonce": str(MAX64),
             "validFromHeight": "9007199254740993", "validThroughHeight": "1",
             "maxFeeLE": wrapper(((1 << 255) + 257).to_bytes(32, "little")),
             "resourceLimit": "4294967296", "maxUnitFeeLE": wrapper((1).to_bytes(32, "little")),
             "recipient": wrapper(range(192, 212)), "amountLE": wrapper(MAX256.to_bytes(32, "little"))}
    assert host_intent(value)
    return value


def make_corpus():
    enc, dec, amt = [], [], []
    base = baseline()

    def ec(identifier, value=None, limits=None):
        v = copy.deepcopy(base if value is None else value)
        lim = copy.deepcopy(DEFAULT if limits is None else limits)
        code, result = encode(v, lim)
        enc.append({"id": identifier, "input": v, "limits": lim, "expectedCode": code, "expectedHex": result})

    def mutate(**changes):
        v = copy.deepcopy(base)
        v.update(changes)
        return v

    def dc(identifier, value, limits=None):
        lim = copy.deepcopy(DEFAULT if limits is None else limits)
        code, result = decode(value, lim)
        dec.append({"id": identifier, "input": value, "limits": lim, "expectedCode": code, "expectedFields": result})

    def ac(identifier, value):
        code, result = amount(value)
        amt.append({"id": identifier, "input": value, "expectedCode": code, "expectedDecimal": result})

    ec("full_width_transfer")
    ec("close_zero_amount", mutate(kind=1, amountLE=wrapper(bytes(32))))
    ec("close_output_exact_285", mutate(kind=1, amountLE=wrapper(bytes(32))), {"maxInputBytes": 1, "maxOutputBytes": 285})
    ec("transfer_ignores_input_limit", limits={"maxInputBytes": 1, "maxOutputBytes": 317})
    for key in U64:
        ec(key + "_max", mutate(**{key: str(MAX64)}))
        ec(key + "_zero", mutate(**{key: "0"}))
        ec(key + "_overflow", mutate(**{key: str(MAX64 + 1)}))
        ec(key + "_numeric", mutate(**{key: 1}))
    bad_u64 = {"empty": "", "leading_zero": "01", "zeroes": "00", "plus": "+1", "minus": "-1",
               "space": " 1", "trailing_space": "1 ", "newline": "1\n", "exponent": "1e1",
               "fraction": "1.0", "unicode": "１", "arabic": "١", "21_digits": "1" * 21,
               "bool": True, "null": None, "array": [], "object": {},
               "unsafe_number": 9007199254740993}
    for label, value in bad_u64.items():
        ec("nonce_" + label, mutate(nonce=value))
    for key, width in WIDTHS.items():
        ec(key + "_short", mutate(**{key: wrapper(bytes(width - 1))}))
        ec(key + "_long", mutate(**{key: wrapper(bytes(width + 1))}))
    for field, value in [("version", 0), ("version", 65535), ("kind", 2), ("kind", 255)]:
        ec(field + "_unknown_" + str(value), mutate(**{field: value}))
    for label, field, value in [("version_negative", "version", -1), ("version_u16_overflow", "version", 65536),
                                ("version_fraction", "version", 1.5), ("version_string", "version", "1"),
                                ("version_bool", "version", True), ("kind_u8_overflow", "kind", 256),
                                ("kind_null", "kind", None), ("kind_bool", "kind", False),
                                ("kind_negative", "kind", -1), ("kind_fraction", "kind", 0.5)]:
        ec(label, mutate(**{field: value}))
    missing = copy.deepcopy(base)
    del missing["amountLE"]
    ec("missing_amount", missing)
    ec("extra_field", mutate(memo="unused"))
    ec("intent_array", [])
    ec("intent_string", "intent")
    ec("intent_bool", True)
    enc.append({"id": "intent_null", "input": None, "limits": copy.deepcopy(DEFAULT),
                "expectedCode": "HOST_INTENT", "expectedHex": None})
    for label, value in [("array", [0] * 32), ("string", "00" * 32), ("number", 32),
                         ("null", None), ("object", {}), ("extra_wrapper", {"bytesHex": "00" * 32, "extra": 1}),
                         ("uppercase_wrapper", {"bytesHex": "AA" * 32}), ("odd_wrapper", {"bytesHex": "0"})]:
        ec("amount_carrier_" + label, mutate(amountLE=value))
    ec("close_nonzero_unused", mutate(kind=1))
    ec("close_output_before_unused", mutate(kind=1), {"maxInputBytes": 317, "maxOutputBytes": 284})
    ec("version_before_kind_output_unused", mutate(version=2, kind=3), {"maxInputBytes": 317, "maxOutputBytes": 1})
    ec("host_before_version", mutate(version=2, nonce="01"))
    ec("kind_before_output", mutate(kind=2), {"maxInputBytes": 317, "maxOutputBytes": 1})
    ec("transfer_output_short", limits={"maxInputBytes": 317, "maxOutputBytes": 316})
    bad_limits = [("null", None), ("array", []), ("bool", True), ("number", 317),
                  ("missing_input", {"maxOutputBytes": 317}), ("missing_output", {"maxInputBytes": 317}),
                  ("extra", {**DEFAULT, "extra": 1}), ("input_zero", {**DEFAULT, "maxInputBytes": 0}),
                  ("output_negative", {**DEFAULT, "maxOutputBytes": -1}),
                  ("input_over_hard", {**DEFAULT, "maxInputBytes": 318}),
                  ("output_fraction", {**DEFAULT, "maxOutputBytes": 1.5}),
                  ("input_string", {**DEFAULT, "maxInputBytes": "317"}),
                  ("output_bool", {**DEFAULT, "maxOutputBytes": True})]
    # None is intentional here, distinct from the convenience ec default.
    for label, lim in bad_limits:
        code, result = encode("also_invalid_host", lim)
        enc.append({"id": "limits_" + label, "input": "also_invalid_host", "limits": lim,
                    "expectedCode": code, "expectedHex": result})
    transfer_raw = bytes.fromhex(encode(base, DEFAULT)[1])
    close = mutate(kind=1, amountLE=wrapper(bytes(32)))
    close_raw = bytes.fromhex(encode(close, DEFAULT)[1])
    dc("full_width_transfer", wrapper(transfer_raw))
    dc("close_exact", wrapper(close_raw), {"maxInputBytes": 285, "maxOutputBytes": 1})
    dc("output_limit_not_decode_budget", wrapper(transfer_raw), {"maxInputBytes": 317, "maxOutputBytes": 1})
    dc("input_limit_before_malformed_header", wrapper(bytes(317)), {"maxInputBytes": 316, "maxOutputBytes": 317})
    dc("input_limit_before_empty_header", wrapper(bytes(2)), {"maxInputBytes": 1, "maxOutputBytes": 317})
    dc("close_budget_short", wrapper(close_raw), {"maxInputBytes": 284, "maxOutputBytes": 317})
    for label, value in [("null", None), ("string", transfer_raw.hex()), ("number", 317), ("bool", True),
                         ("ordinary_array", list(transfer_raw)), ("object", {}),
                         ("extra_wrapper", {**wrapper(transfer_raw), "extra": 1}),
                         ("uppercase_wrapper", {"bytesHex": transfer_raw.hex().upper()}),
                         ("odd_wrapper", {"bytesHex": "0"}), ("nonhex_wrapper", {"bytesHex": "gg"}),
                         ("nested_wrapper", {"bytesHex": wrapper(transfer_raw)})]:
        dc("host_" + label, value)
    for label, lim in bad_limits:
        code, result = decode("also_invalid_carrier", lim)
        dec.append({"id": "limits_" + label, "input": "also_invalid_carrier", "limits": lim,
                    "expectedCode": code, "expectedFields": result})
    for number in (0, 1, 255, 256, 65536, (1 << 64) - 1, 1 << 64, 9007199254740993,
                   (1 << 128) + 1, 1 << 255, MAX256):
        ac("decimal_" + str(number), wrapper(number.to_bytes(32, "little")))
    ac("asymmetric_little_endian", wrapper(range(32)))
    for label, value in [("short", wrapper(bytes(31))), ("long", wrapper(bytes(33))),
                         ("empty", wrapper(b"")), ("null", None), ("string", "00" * 32),
                         ("array", [0] * 32), ("bool", False), ("number", 0), ("object", {}),
                         ("extra_wrapper", {"bytesHex": "00" * 32, "extra": 1}),
                         ("uppercase_wrapper", {"bytesHex": "FF" * 32})]:
        ac("host_" + label, value)
    return {"format": "superfast.f8.wallet-account-host-vectors.v1", "version": "0.1.0",
            "contract": copy.deepcopy(CONTRACT), "literalIntegerAnchors": copy.deepcopy(ANCHORS),
            "encodeCases": enc, "decodeCases": dec, "amountCases": amt}


def verify(corpus):
    if set(corpus) != {"format", "version", "contract", "literalIntegerAnchors", "encodeCases", "decodeCases", "amountCases"}:
        raise ValueError("corpus shape")
    if corpus["format"] != "superfast.f8.wallet-account-host-vectors.v1" or corpus["version"] != "0.1.0":
        raise ValueError("corpus version")
    if corpus["contract"] != CONTRACT:
        raise ValueError("corpus contract metadata")
    if corpus["literalIntegerAnchors"] != ANCHORS:
        raise ValueError("literal integer anchor shape or content")
    counts = {}
    codes = {}
    for family, call, result_name in [("encodeCases", encode, "expectedHex"),
                                      ("decodeCases", decode, "expectedFields"),
                                      ("amountCases", amount, "expectedDecimal")]:
        seen = set()
        for case in corpus[family]:
            if type(case["id"]) is not str or not case["id"] or case["id"] in seen:
                raise ValueError("duplicate case ID")
            seen.add(case["id"])
            expected_keys = {"id", "input", "expectedCode", result_name}
            if family != "amountCases":
                expected_keys.add("limits")
            if set(case) != expected_keys:
                raise ValueError("case shape")
            code, result = call(case["input"], case["limits"]) if family != "amountCases" else call(case["input"])
            if code != case["expectedCode"] or result != case[result_name]:
                raise ValueError("independent fact mismatch: " + family + "/" + case["id"])
            codes[code or "success"] = codes.get(code or "success", 0) + 1
        counts[family] = len(seen)
    if counts != EXPECTED_COUNTS or codes != EXPECTED_CODES:
        raise ValueError("corpus case counts or outcome scope")
    for anchor in corpus["literalIntegerAnchors"]:
        if int.from_bytes(bytes.fromhex(anchor["littleEndianHex"]), "little") != int(anchor["decimal"]):
            raise ValueError("literal integer anchor")
    return counts, codes


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def runtime_files():
    rows = []
    for name, module in sorted(sys.modules.items()):
        location = getattr(module, "__file__", None)
        if not location:
            continue
        path = pathlib.Path(location).resolve()
        if path.is_file():
            rows.append({"module": name, "path": str(path), "rawSha256": digest(path)})
    return rows


def main():
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True)
    parser.add_argument("--corpus", default=str(pathlib.Path(__file__).with_name("wallet-account-host-v0.1.json")))
    args = parser.parse_args()
    corpus_path = pathlib.Path(args.corpus).resolve()
    if args.generate:
        with corpus_path.open("x", encoding="utf-8", newline="\n") as stream:
            json.dump(make_corpus(), stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
    with corpus_path.open(encoding="utf-8") as stream:
        corpus = json.load(stream)
    counts, codes = verify(corpus)
    executable = pathlib.Path(sys.executable).resolve()
    source = pathlib.Path(__file__).resolve()
    report = {"format": "superfast.f8.wallet-account-host-reference-result.v1", "result": "passed",
              "actualExitCode": 0, "startedAtUTC": started,
              "endedAtUTC": datetime.datetime.now(datetime.timezone.utc).isoformat(),
              "pythonVersion": sys.version, "implementation": platform.python_implementation(),
              "executable": str(executable), "executableRawSha256": digest(executable),
              "caseCounts": counts, "caseCount": sum(counts.values()), "codeCounts": codes,
              "literalIntegerAnchors": len(corpus["literalIntegerAnchors"]),
              "sources": [{"path": str(p), "rawSha256": digest(p)} for p in (source, corpus_path)],
              "runtimeFiles": runtime_files(), "distributions": [],
              "scope": "stdlib JSON host model and exact unsigned bytes only; native JS object probes require actual Node/Hermes"}
    with pathlib.Path(args.output).open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2, allow_nan=False)
        stream.write("\n")
    print(json.dumps({k: report[k] for k in ("result", "actualExitCode", "caseCounts", "caseCount", "codeCounts", "literalIntegerAnchors")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
