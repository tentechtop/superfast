"""Independent standard-library durable-log byte oracle, not disk durability proof.

The synthetic fixture has no keys, transactions, authentic history or signer
authorization. This parser proves the supplied bytes only; a complete valid
prefix rollback and an independently copied journal remain undetectable here.
"""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import struct
import sys

ROOT = Path(__file__).resolve().parents[3]
CORPUS = ROOT / "tests/vectors/storage/durable-log-v0.1.json"
HEADER = b"SFDLOG01" + struct.pack("<H", 1) + b"\x11" * 32 + b"\x22" * 32 + b"\x33" * 32 + b"\x44" * 32
assert len(HEADER) == 138
LIMITS = {"maxPayloadBytes": 64, "maxRecords": 8, "maxLogBytes": 1024}


def frame(sequence, previous, payload):
    body = b"SFDREC01" + struct.pack("<HQ", 1, sequence) + previous + struct.pack("<I", len(payload)) + payload
    digest = hashlib.sha256(body).digest()
    return struct.pack("<I", len(body) + 32) + body + digest, digest


def parse(raw):
    if len(raw) > LIMITS["maxLogBytes"]:
        return "limits", []
    if len(raw) < 138 or raw[:138] != HEADER:
        return "header", []
    records, offset, previous = [], 138, hashlib.sha256(HEADER).digest()
    while offset < len(raw):
        if len(records) == LIMITS["maxRecords"]:
            return "limits", []
        if len(raw) - offset < 4:
            return "corrupt", []
        size = struct.unpack_from("<I", raw, offset)[0]
        if size < 86:
            return "corrupt", []
        if size > 86 + LIMITS["maxPayloadBytes"]:
            return "limits", []
        if size > len(raw) - offset - 4:
            return "corrupt", []
        body = raw[offset + 4:offset + 4 + size]
        sequence = struct.unpack_from("<Q", body, 10)[0]
        payload_size = struct.unpack_from("<I", body, 50)[0]
        if body[:10] != b"SFDREC01\x01\x00" or sequence != len(records) + 1:
            return "corrupt", []
        if payload_size > LIMITS["maxPayloadBytes"]:
            return "limits", []
        if body[18:50] != previous or payload_size + 86 != size:
            return "corrupt", []
        if hashlib.sha256(body[:-32]).digest() != body[-32:]:
            return "corrupt", []
        previous = body[-32:]
        records.append({"sequence": sequence, "payloadHex": body[54:-32].hex(), "digestHex": previous.hex()})
        offset += 4 + size
    return "none", records


def generate():
    raw, previous, records = HEADER, hashlib.sha256(HEADER).digest(), []
    prefixes = [len(raw)]
    for sequence, payload in enumerate((b"", bytes.fromhex("00ff53464c"), bytes(range(64))), 1):
        encoded, previous = frame(sequence, previous, payload)
        raw += encoded
        records.append({"sequence": sequence, "payloadHex": payload.hex(), "digestHex": previous.hex(), "frameHex": encoded.hex()})
        prefixes.append(len(raw))
    cases = []
    def add(identifier, value, failure):
        cases.append({"id": identifier, "hex": value.hex(), "accepted": failure == "none", "expectedFailure": failure})
    def change(value, offset):
        changed = bytearray(value)
        changed[offset] ^= 1
        return bytes(changed)
    def change_record(value, start, offset, *, reseal):
        changed = bytearray(value)
        changed[start + 4 + offset] ^= 1
        size = struct.unpack_from("<I", changed, start)[0]
        if reseal:
            end = start + 4 + size
            changed[end - 32:end] = hashlib.sha256(changed[start + 4:end - 32]).digest()
        return bytes(changed)
    add("valid-header-only", HEADER, "none")
    add("valid-first-empty-payload", raw[:prefixes[1]], "none")
    add("valid-two-records", raw[:prefixes[2]], "none")
    add("valid-three-records-at-payload-limit", raw, "none")
    for label, offset in (("magic", 0), ("version", 8), ("network", 10), ("chain", 42), ("genesis", 74), ("journal", 106)):
        add("header-wrong-" + label, change(raw, offset), "header")
    add("first-frame-too-small-length", HEADER + struct.pack("<I", 85) + raw[142:], "corrupt")
    add("first-frame-over-limit-length", HEADER + struct.pack("<I", 151) + raw[142:], "limits")
    add("first-frame-u32-max-length", HEADER + struct.pack("<I", 0xffffffff) + raw[142:], "limits")
    for label, offset in (("magic", 0), ("version", 8), ("sequence", 10), ("previous-hash", 18), ("payload-length", 50)):
        add("first-record-wrong-" + label + "-resealed", change_record(raw, 138, offset, reseal=True), "corrupt")
    add("first-record-hash-mismatch", change_record(raw, 138, 54, reseal=False), "corrupt")
    add("second-record-sequence-mismatch-resealed", change_record(raw, prefixes[1], 10, reseal=True), "corrupt")
    add("second-record-payload-mismatch", change_record(raw, prefixes[1], 54, reseal=False), "corrupt")
    add("second-record-previous-mismatch-resealed", change_record(raw, prefixes[1], 18, reseal=True), "corrupt")
    add("trailing-zero", raw + b"\x00", "corrupt")
    add("trailing-length-no-record", raw + struct.pack("<I", 86), "corrupt")
    add("file-over-limit", raw + b"\x00" * (LIMITS["maxLogBytes"] + 1 - len(raw)), "limits")
    count_raw, prev = HEADER, hashlib.sha256(HEADER).digest()
    for sequence in range(1, 10):
        encoded, prev = frame(sequence, prev, b"")
        count_raw += encoded
    add("record-count-over-limit", count_raw, "limits")
    return {"format": "superfast.f7.durable-log-vectors.v1", "version": "0.1.0", "headerHex": HEADER.hex(), "headerDigestHex": hashlib.sha256(HEADER).hexdigest(), "limits": LIMITS, "validLogHex": raw.hex(), "validPrefixLengths": prefixes, "records": records, "cases": cases, "limitations": ["A complete valid prefix is accepted without an independently trusted freshness checkpoint.", "Identical bytes in another private directory are not detected as a cross-directory clone.", "Byte validation does not establish fsync, power-loss survival, signer fencing or authenticated chain history."]}


def main():
    arguments = argparse.ArgumentParser()
    arguments.add_argument("--generate", action="store_true")
    arguments.add_argument("--output", required=True)
    args = arguments.parse_args()
    if args.generate:
        CORPUS.parent.mkdir(parents=True, exist_ok=True)
        with CORPUS.open("x", encoding="utf-8", newline="\n") as target:
            json.dump(generate(), target, indent=2)
            target.write("\n")
    doc = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert doc["format"] == "superfast.f7.durable-log-vectors.v1" and doc["version"] == "0.1.0"
    assert doc["headerHex"] == HEADER.hex() and doc["limits"] == LIMITS
    assert doc["headerDigestHex"] == hashlib.sha256(HEADER).hexdigest()
    expected = generate()
    assert doc == expected, "Fixture differs from independent exact construction"
    rows = []
    for case in doc["cases"]:
        failure, _ = parse(bytes.fromhex(case["hex"]))
        assert failure == case["expectedFailure"] and (failure == "none") == case["accepted"], (case["id"], failure)
        rows.append({"id": case["id"], "result": "passed", "failure": failure})
    raw = bytes.fromhex(doc["validLogHex"])
    expected_records = [{key: row[key] for key in ("sequence", "payloadHex", "digestHex")} for row in doc["records"]]
    assert parse(raw) == ("none", expected_records)
    accepted_prefixes = []
    for length in range(len(raw) + 1):
        failure, _ = parse(raw[:length])
        assert (failure == "none") == (length in doc["validPrefixLengths"]), (length, failure)
        if failure == "none":
            accepted_prefixes.append(length)
    assert parse(raw[:-1])[0] == "corrupt"
    assert parse(raw[:doc["validPrefixLengths"][-2]])[0] == "none", "Complete-prefix rollback is an expected detection limitation"
    provider_names = ("hashlib", "json", "struct", "_hashlib", "_json", "_struct")
    providers = []
    for name in provider_names:
        provider = sys.modules.get(name)
        if provider is None:
            continue
        provider_path = getattr(provider, "__file__", None)
        providers.append({"name": name, "path": provider_path, "sha256": hashlib.sha256(Path(provider_path).read_bytes()).hexdigest() if provider_path else None})
    report = {"format": "superfast.f7.durable-log-python-result.v1", "result": "passed", "python": sys.version, "implementation": platform.python_implementation(), "executable": sys.executable, "stdlibOnly": True, "cases": rows, "caseCount": len(rows), "prefixChecks": len(raw) + 1, "acceptedPrefixLengths": accepted_prefixes, "undetectableCompletePrefixRollback": "expected_limitation", "crossDirectoryClone": "not_detected_by_byte_oracle", "diskSyncPowerLossAndSignerSafety": "not_tested", "sources": [{"path": str(path), "sha256LF": hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()} for path in (Path(__file__), CORPUS)], "providers": providers}
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8", newline="\n") as target:
        json.dump(report, target, indent=2)
        target.write("\n")
    print(json.dumps({"result": "passed", "cases": len(rows), "prefixChecks": len(raw) + 1, "output": str(output)}))


if __name__ == "__main__":
    main()
