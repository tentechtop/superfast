"""Independent struct-only PUBLIC_TEST local-vault container facts.

Synthetic metadata/ciphertext/tag are public constants, not AES encryption,
authenticated keys, a selected recovery profile, secret storage or authority.
No cryptographic provider, C/Go source/output, RNG, device or old suite is used.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import struct
import sys
import time

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("vault-envelope-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/wallet-native-custody-candidate.md"
CHOICES = ROOT / "docs/protocol-freeze/wallet-key-profile-choices.md"
FORMAT = "superfast.f8.vault-envelope-vectors.v1"
MAGIC = b"SFVAULT1"
HEADER_BYTES = 165
MAX_BLOB = 4277
MAX_CIPHERTEXT = 4112
DEFAULT_LIMITS = {"maxBlobBytes": MAX_BLOB, "maxCiphertextBytes": MAX_CIPHERTEXT}
LAYOUT = [
    {"name": "magic", "offset": 0, "bytes": 8},
    {"name": "containerVersion", "offset": 8, "bytes": 2},
    {"name": "localAEADSuite", "offset": 10, "bytes": 2},
    {"name": "walletIDHex", "offset": 12, "bytes": 16},
    {"name": "profileDigestHex", "offset": 28, "bytes": 32},
    {"name": "accountIndex", "offset": 60, "bytes": 4},
    {"name": "publicKeyHex", "offset": 64, "bytes": 65},
    {"name": "addressHex", "offset": 129, "bytes": 20},
    {"name": "ciphertextLength", "offset": 149, "bytes": 4},
    {"name": "nonceHex", "offset": 153, "bytes": 12},
    {"name": "ciphertextAndTagHex", "offset": 165, "bytes": "ciphertextLength"},
]


class Refusal(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def binding(path):
    data = Path(path).read_bytes()
    return {"path": str(Path(path).resolve()), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def write_exclusive(path, data):
    path = Path(path).resolve()
    assert path.parent.is_dir() and not path.exists()
    with path.open("xb") as stream:
        stream.write(data)


def write_json(path, value):
    write_exclusive(path, (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode())


def limit_config(limits):
    if not (0 < limits["maxBlobBytes"] <= MAX_BLOB and 0 < limits["maxCiphertextBytes"] <= MAX_CIPHERTEXT):
        raise Refusal("LIMIT_CONFIG")


def metadata_valid(metadata):
    if metadata["containerVersion"] != 1:
        raise Refusal("VERSION")
    if metadata["localAEADSuite"] != 1:
        raise Refusal("SUITE")
    if bytes.fromhex(metadata["walletIDHex"]) == bytes(16):
        raise Refusal("WALLET_ID")
    if bytes.fromhex(metadata["profileDigestHex"]) == bytes(32):
        raise Refusal("PROFILE")
    if metadata["accountIndex"] >= 1 << 31:
        raise Refusal("INDEX")
    if bytes.fromhex(metadata["publicKeyHex"])[0] != 4:
        raise Refusal("PUBLIC_PREFIX")


def ciphertext_length(length):
    if not 17 <= length <= MAX_CIPHERTEXT:
        raise Refusal("CIPHERTEXT_LENGTH")


def header(metadata, length):
    # Independent concatenation of explicit fixed-width little-endian fields.
    pieces = [MAGIC, struct.pack("<HH", metadata["containerVersion"], metadata["localAEADSuite"]),
              bytes.fromhex(metadata["walletIDHex"]), bytes.fromhex(metadata["profileDigestHex"]),
              struct.pack("<I", metadata["accountIndex"]), bytes.fromhex(metadata["publicKeyHex"]),
              bytes.fromhex(metadata["addressHex"]), struct.pack("<I", length), bytes.fromhex(metadata["nonceHex"])]
    assert [len(p) for p in pieces] == [8, 4, 16, 32, 4, 65, 20, 4, 12]
    result = b"".join(pieces)
    assert len(result) == HEADER_BYTES
    return result


def fields(metadata):
    return {**deepcopy(metadata), "ciphertextLength": len(bytes.fromhex(metadata["ciphertextAndTagHex"])),
            "meaning": "unverified_ciphertext", "formatParsed": True, "authenticated": False,
            "secretsAvailable": False, "fundsAuthorized": False}


def encode(metadata, limits):
    limit_config(limits)
    metadata_valid(metadata)
    ct = bytes.fromhex(metadata["ciphertextAndTagHex"])
    ciphertext_length(len(ct))
    if len(ct) > limits["maxCiphertextBytes"]:
        raise Refusal("LIMIT_CIPHERTEXT")
    if HEADER_BYTES + len(ct) > limits["maxBlobBytes"]:
        raise Refusal("LIMIT_OUTPUT")
    aad = header(metadata, len(ct))
    return aad + ct, aad, fields(metadata)


def decode(raw, limits):
    limit_config(limits)
    if len(raw) > limits["maxBlobBytes"]:
        raise Refusal("LIMIT_INPUT")
    if len(raw) < HEADER_BYTES:
        raise Refusal("TRUNCATED")
    if raw[:8] != MAGIC:
        raise Refusal("MAGIC")
    metadata = {"containerVersion": struct.unpack_from("<H", raw, 8)[0],
                "localAEADSuite": struct.unpack_from("<H", raw, 10)[0],
                "walletIDHex": raw[12:28].hex(), "profileDigestHex": raw[28:60].hex(),
                "accountIndex": struct.unpack_from("<I", raw, 60)[0],
                "publicKeyHex": raw[64:129].hex(), "addressHex": raw[129:149].hex(),
                "nonceHex": raw[153:165].hex()}
    metadata_valid(metadata)
    length = struct.unpack_from("<I", raw, 149)[0]
    ciphertext_length(length)
    if length > limits["maxCiphertextBytes"]:
        raise Refusal("LIMIT_CIPHERTEXT")
    total = HEADER_BYTES + length
    if len(raw) < total:
        raise Refusal("TRUNCATED")
    if len(raw) > total:
        raise Refusal("TRAILING")
    metadata["ciphertextAndTagHex"] = raw[HEADER_BYTES:].hex()
    return bytes(raw), bytes(raw[:HEADER_BYTES]), fields(metadata)


def synthetic_metadata(cid):
    base = {"containerVersion": 1, "localAEADSuite": 1, "walletIDHex": "11" * 16,
            "profileDigestHex": "22" * 32, "accountIndex": 0,
            "publicKeyHex": "04" + "00" * 64, "addressHex": "33" * 20,
            "nonceHex": "00" * 12, "ciphertextAndTagHex": bytes(range(17)).hex()}
    if cid == "nominal":
        base.update(walletIDHex=bytes(range(16)).hex(), profileDigestHex=bytes(range(32)).hex(), accountIndex=1,
                    publicKeyHex="04" + bytes(range(64)).hex(), addressHex="44" * 20,
                    nonceHex="55" * 12, ciphertextAndTagHex=bytes((i * 37 + 9) % 256 for i in range(48)).hex())
    elif cid == "max-ciphertext-and-index":
        base.update(walletIDHex="ab" * 16, profileDigestHex="cd" * 32, accountIndex=(1 << 31) - 1,
                    publicKeyHex="04" + "ff" * 64, addressHex="00" * 20,
                    nonceHex="ff" * 12, ciphertextAndTagHex=bytes((i * 17 + 3) % 256 for i in range(4112)).hex())
    elif cid == "sparse-identifiers":
        base.update(walletIDHex="01" + "00" * 15, profileDigestHex="01" + "00" * 31, accountIndex=17,
                    nonceHex="01" * 12, ciphertextAndTagHex=bytes((i * 11) % 256 for i in range(33)).hex())
    else:
        assert cid == "minimum-zero-nonce"
    return base


def patch(raw, offset, value):
    output = bytearray(raw)
    output[offset:offset + len(value)] = value
    return bytes(output)


def actual(case):
    try:
        if case["mode"] == "encode":
            blob, aad, metadata = encode(case["metadata"], case["limits"])
        else:
            blob, aad, metadata = decode(bytes.fromhex(case["rawHex"]), case["limits"])
        return "OK", blob.hex(), aad.hex(), metadata
    except Refusal as exc:
        return exc.code, None, None, None


def build():
    cases = []

    def add(cid, mode, code="OK", metadata=None, raw=None, limits=None):
        case = {"id": cid, "publicTestDataOnly": True, "mode": mode,
                "limits": deepcopy(DEFAULT_LIMITS if limits is None else limits)}
        if mode == "encode":
            case["metadata"] = deepcopy(metadata)
        else:
            case["rawHex"] = raw.hex()
        result = actual(case)
        assert result[0] == code, cid + ":" + result[0] + "!=" + code
        case.update(expectedCode=code, expectedBlobHex=result[1], expectedAADHex=result[2], expectedFields=result[3])
        cases.append(case)

    for cid in ("minimum-zero-nonce", "nominal", "max-ciphertext-and-index", "sparse-identifiers"):
        metadata = synthetic_metadata(cid)
        raw, _, _ = encode(metadata, DEFAULT_LIMITS)
        add("encode-" + cid, "encode", metadata=metadata)
        add("decode-" + cid, "decode", raw=raw)
    minimum = synthetic_metadata("minimum-zero-nonce")
    raw, _, _ = encode(minimum, DEFAULT_LIMITS)
    for cid, offset, value, code in (
        ("magic", 0, b"X", "MAGIC"), ("version", 8, struct.pack("<H", 2), "VERSION"),
        ("suite", 10, struct.pack("<H", 2), "SUITE"), ("wallet-zero", 12, bytes(16), "WALLET_ID"),
        ("profile-zero", 28, bytes(32), "PROFILE"), ("hardened-index", 60, struct.pack("<I", 1 << 31), "INDEX"),
        ("public-prefix", 64, b"\x02", "PUBLIC_PREFIX"),
        ("ciphertext-zero", 149, struct.pack("<I", 0), "CIPHERTEXT_LENGTH"),
        ("ciphertext-tag-only", 149, struct.pack("<I", 16), "CIPHERTEXT_LENGTH"),
        ("ciphertext-over-cap", 149, struct.pack("<I", 4113), "CIPHERTEXT_LENGTH"),
        ("ciphertext-u32-max", 149, struct.pack("<I", (1 << 32) - 1), "CIPHERTEXT_LENGTH")):
        add("decode-" + cid, "decode", code, raw=patch(raw, offset, value))
    add("decode-header-short", "decode", "TRUNCATED", raw=raw[:164])
    add("decode-ciphertext-one-short", "decode", "TRUNCATED", raw=raw[:-1])
    add("decode-trailing", "decode", "TRAILING", raw=raw + b"\0")
    for name, value in (("maxBlobBytes", 0), ("maxBlobBytes", -1), ("maxBlobBytes", 4278),
                        ("maxCiphertextBytes", 0), ("maxCiphertextBytes", -1), ("maxCiphertextBytes", 4113)):
        limits = {**DEFAULT_LIMITS, name: value}
        add("decode-config-" + name + "-" + str(value), "decode", "LIMIT_CONFIG", raw=b"", limits=limits)
    add("decode-blob-budget", "decode", "LIMIT_INPUT", raw=raw, limits={**DEFAULT_LIMITS, "maxBlobBytes": 181})
    add("decode-ciphertext-budget", "decode", "LIMIT_CIPHERTEXT", raw=raw,
        limits={**DEFAULT_LIMITS, "maxCiphertextBytes": 16})
    add("decode-budget-before-magic", "decode", "LIMIT_INPUT", raw=patch(raw, 0, b"X"),
        limits={**DEFAULT_LIMITS, "maxBlobBytes": 181})
    add("decode-magic-before-version", "decode", "MAGIC", raw=patch(patch(raw, 0, b"X"), 8, b"\x02"))
    add("decode-wallet-before-profile", "decode", "WALLET_ID", raw=patch(patch(raw, 12, bytes(16)), 28, bytes(32)))
    add("decode-index-before-public-prefix", "decode", "INDEX",
        raw=patch(patch(raw, 60, struct.pack("<I", 1 << 31)), 64, b"\x02"))
    add("decode-length-before-body-truncation", "decode", "CIPHERTEXT_LENGTH", raw=patch(raw[:165], 149, bytes(4)))
    add("decode-cipher-budget-before-body-truncation", "decode", "LIMIT_CIPHERTEXT", raw=raw[:165],
        limits={**DEFAULT_LIMITS, "maxCiphertextBytes": 16})
    for cid, key, value, code in (
        ("version", "containerVersion", 2, "VERSION"), ("suite", "localAEADSuite", 2, "SUITE"),
        ("wallet-zero", "walletIDHex", "00" * 16, "WALLET_ID"),
        ("profile-zero", "profileDigestHex", "00" * 32, "PROFILE"),
        ("hardened-index", "accountIndex", 1 << 31, "INDEX"),
        ("public-prefix", "publicKeyHex", "02" + "00" * 64, "PUBLIC_PREFIX"),
        ("ciphertext-empty", "ciphertextAndTagHex", "", "CIPHERTEXT_LENGTH"),
        ("ciphertext-tag-only", "ciphertextAndTagHex", "00" * 16, "CIPHERTEXT_LENGTH"),
        ("ciphertext-over-cap", "ciphertextAndTagHex", "00" * 4113, "CIPHERTEXT_LENGTH")):
        add("encode-" + cid, "encode", code, metadata={**minimum, key: value})
    add("encode-ciphertext-budget", "encode", "LIMIT_CIPHERTEXT", metadata=minimum,
        limits={**DEFAULT_LIMITS, "maxCiphertextBytes": 16})
    add("encode-blob-budget", "encode", "LIMIT_OUTPUT", metadata=minimum,
        limits={**DEFAULT_LIMITS, "maxBlobBytes": 181})
    return {"format": FORMAT, "version": "0.1.0", "publicTestDataOnly": True,
            "productionAccepted": False, "authenticated": False, "secretsAvailable": False, "fundsAuthorized": False,
            "meaning": "synthetic unverified ciphertext structure; no AES/tag authentication or custody success",
            "productionProfileChoice": None, "headerBytes": HEADER_BYTES, "blobRange": [182, 4277],
            "ciphertextRange": [17, 4112], "integerByteOrder": "little", "layout": LAYOUT, "cases": cases}


def verify_new(corpus):
    assert corpus["format"] == FORMAT and corpus["publicTestDataOnly"] is True
    assert corpus["productionProfileChoice"] is None
    ids, results = [], []
    for case in corpus["cases"]:
        ids.append(case["id"])
        before = deepcopy(case)
        result = actual(case)
        expected = (case["expectedCode"], case["expectedBlobHex"], case["expectedAADHex"], case["expectedFields"])
        assert result == expected and case == before, case["id"]
        if result[0] == "OK":
            blob, aad, metadata = bytes.fromhex(result[1]), bytes.fromhex(result[2]), result[3]
            assert aad == blob[:165] and len(blob) == 165 + metadata["ciphertextLength"]
            assert metadata["meaning"] == "unverified_ciphertext"
            assert metadata["formatParsed"] is True
            assert not metadata["authenticated"] and not metadata["secretsAvailable"] and not metadata["fundsAuthorized"]
            copied = {k: metadata[k] for k in ("containerVersion", "localAEADSuite", "walletIDHex", "profileDigestHex",
                       "accountIndex", "publicKeyHex", "addressHex", "nonceHex", "ciphertextAndTagHex")}
            assert encode(copied, case["limits"])[0] == blob
            assert decode(blob, case["limits"])[2] == metadata
        results.append({"id": case["id"], "status": "passed", "code": result[0]})
    assert len(ids) == len(set(ids))
    by_id = {case["id"]: case for case in corpus["cases"]}
    assert len(bytes.fromhex(by_id["encode-minimum-zero-nonce"]["expectedBlobHex"])) == 182
    assert len(bytes.fromhex(by_id["encode-max-ciphertext-and-index"]["expectedBlobHex"])) == 4277
    assert bytes.fromhex(by_id["encode-minimum-zero-nonce"]["expectedAADHex"])[153:165] == bytes(12)
    assert bytes.fromhex(by_id["encode-max-ciphertext-and-index"]["expectedAADHex"])[60:64] == b"\xff\xff\xff\x7f"
    assert bytes.fromhex(by_id["encode-minimum-zero-nonce"]["expectedAADHex"])[149:153] == b"\x11\0\0\0"
    assert bytes.fromhex(by_id["encode-max-ciphertext-and-index"]["expectedAADHex"])[149:153] == b"\x10\x10\0\0"
    return results


def runtime_modules():
    modules = {}
    for name, module in tuple(sys.modules.items()):
        location = getattr(module, "__file__", None)
        if location is not None and Path(location).is_file():
            modules.setdefault(Path(location).resolve(), []).append(name)
    return [{**binding(path), "modules": sorted(names)} for path, names in sorted(modules.items(), key=lambda item: str(item[0]))]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    assert output.parent.is_dir() and not output.exists()
    assert not args.generate or not CORPUS.exists()
    started, clock = utc(), time.perf_counter_ns()
    sources = [Path(__file__), CONTRACT, CHOICES]
    before = [binding(path) for path in sources]
    if args.generate:
        write_exclusive(output.with_name(output.stem + "-source.py.snapshot"), Path(__file__).read_bytes())
        corpus = build()
        corpus.update(generatedAtUtc=utc(), sourceInputs=before)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
        assert corpus["sourceInputs"] == before
    results = verify_new(corpus)
    if args.generate:
        write_json(CORPUS, corpus)
        write_exclusive(output.with_name(output.stem + "-corpus.json.snapshot"), CORPUS.read_bytes())
    assert before == [binding(path) for path in sources]
    positives = sum(case["expectedCode"] == "OK" for case in corpus["cases"])
    report = {"format": "superfast.f8.vault-envelope-reference-result.v1", "version": "0.1.0", "result": "passed",
              "mode": "generate-once-and-self-verify" if args.generate else "new-fixed-facts-verify",
              "startedAtUtc": started, "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
              "counts": {"cases": len(results), "positive": positives, "refused": len(results) - positives,
                         "validMetadata": 4, "encode": sum(c["mode"] == "encode" for c in corpus["cases"]),
                         "decode": sum(c["mode"] == "decode" for c in corpus["cases"]),
                         "literalByteAssertions": 6, "inputImmutabilityChecks": len(results)},
              "sourceStable": True, "sourceBindings": [*before, binding(CORPUS)],
              "runtime": {"python": sys.version, "executable": binding(sys.executable), "loadedFiles": runtime_modules()},
              "independence": {"stdlibStructOnly": True, "readCGoSourceOrOutput": False, "ranOldSuites": False,
                               "usedCryptoRNGSecretsStorageSigning": False},
              "scope": {"productionProfileChoice": None, "authenticated": False, "secretsAvailable": False,
                        "fundsAuthorized": False, "productionAccepted": False, "nativeDeviceRun": False,
                        "professionalReview": False}, "cases": results}
    write_json(output, report)
    print(json.dumps({"result": "passed", "mode": report["mode"], "counts": report["counts"], "sourceStable": True,
                      "sourceBinding": binding(Path(__file__)), "corpusBinding": binding(CORPUS), "report": str(output)}))


if __name__ == "__main__":
    main()
