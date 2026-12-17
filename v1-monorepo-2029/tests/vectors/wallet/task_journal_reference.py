"""Independent public local-journal file facts using only struct and zlib.

No C/Go implementation/output, old generator, crypto, secret, device or network
is read. Payloads are fixed synthetic PUBLIC_TEST data, not trusted financial
records. CRC detects accidental corruption; it is not authenticity or freshness.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import struct
import sys
import time
import zlib

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("task-journal-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/native-task-journal-candidate.md"
FORMAT = "superfast.f8.task-journal-vectors.v1"
MAGIC = b"SFTASK01"
MAX_PAYLOAD = 140000
MAX_REVISION = 9007199254740991


class Refusal(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def binding(path):
    raw = Path(path).read_bytes()
    return {"path": str(Path(path).resolve()), "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def write_exclusive(path, raw):
    path = Path(path).resolve()
    assert path.parent.is_dir() and not path.exists()
    with path.open("xb") as stream:
        stream.write(raw)


def write_json(path, value):
    write_exclusive(path, (json.dumps(value, indent=2) + "\n").encode())


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def encode(journal_id, revision, payload):
    assert len(journal_id) == 16 and any(journal_id)
    assert 0 <= revision <= MAX_REVISION and 1 <= len(payload) <= MAX_PAYLOAD
    prefix = struct.pack("<8sHH16sQI", MAGIC, 1, 0, journal_id, revision, len(payload))
    assert len(prefix) == 40
    crc = zlib.crc32(prefix + payload) & 0xffffffff
    return prefix + struct.pack("<I", crc) + payload


def decode(raw, expected_id):
    if len(raw) > 44 + MAX_PAYLOAD:
        raise Refusal("LIMIT_INPUT")
    if len(raw) < 44:
        raise Refusal("TRUNCATED")
    if raw[:8] != MAGIC:
        raise Refusal("MAGIC")
    if struct.unpack_from("<H", raw, 8)[0] != 1:
        raise Refusal("VERSION")
    if struct.unpack_from("<H", raw, 10)[0] != 0:
        raise Refusal("RESERVED")
    if raw[12:28] != expected_id or not any(raw[12:28]):
        raise Refusal("JOURNAL_ID")
    revision = struct.unpack_from("<Q", raw, 28)[0]
    if revision > MAX_REVISION:
        raise Refusal("REVISION")
    length = struct.unpack_from("<I", raw, 36)[0]
    if not 1 <= length <= MAX_PAYLOAD:
        raise Refusal("PAYLOAD_LENGTH")
    if len(raw) < 44 + length:
        raise Refusal("TRUNCATED")
    if len(raw) > 44 + length:
        raise Refusal("TRAILING")
    crc = struct.unpack_from("<I", raw, 40)[0]
    if crc != zlib.crc32(raw[:40] + raw[44:]) & 0xffffffff:
        raise Refusal("CRC")
    return {"payloadHex": raw[44:].hex(), "revision": str(revision), "present": True,
            "durable": False, "crc32LEHex": raw[40:44].hex()}


def patch(raw, offset, replacement):
    result = bytearray(raw)
    result[offset:offset + len(replacement)] = replacement
    return bytes(result)


def outcome(raw, journal_id):
    try:
        return "OK", decode(raw, journal_id)
    except Refusal as failure:
        return failure.code, None


def build():
    facts = []
    def add(cid, revision, payload, expected_code="OK", transform=None):
        journal_id = (len(facts) + 1).to_bytes(16, "big")
        raw = encode(journal_id, revision, payload)
        if transform is not None:
            raw = transform(raw)
        code, expected = outcome(raw, journal_id)
        assert code == expected_code, cid + ":" + code + "!=" + expected_code
        facts.append({"id": cid, "publicTestDataOnly": True, "journalIDHex": journal_id.hex(),
                      "revision": str(revision), "payloadHex": payload.hex(), "fileHex": raw.hex(),
                      "expectedCode": expected_code, "expected": expected})
    add("minimum-one-byte", 0, b"P")
    add("opaque-public-task", 7, b'{"taskID":"PUBLIC_TEST_TASK","status":"broadcast_unknown","attempts":1}')
    add("maximum-safe-revision", MAX_REVISION, b"PUBLIC_TEST_MAX_REVISION")
    add("maximum-payload", 0, bytes((index * 17 + 3) % 256 for index in range(MAX_PAYLOAD)))
    for cid, offset, replacement, code in (
        ("bad-magic", 0, b"X", "MAGIC"),
        ("bad-version", 8, struct.pack("<H", 2), "VERSION"),
        ("bad-reserved", 10, struct.pack("<H", 1), "RESERVED"),
        ("zero-file-id", 12, bytes(16), "JOURNAL_ID"),
        ("different-file-id", 12, b"\xff" * 16, "JOURNAL_ID"),
        ("revision-above-safe", 28, struct.pack("<Q", MAX_REVISION + 1), "REVISION"),
        ("zero-payload-length", 36, struct.pack("<I", 0), "PAYLOAD_LENGTH"),
        ("payload-length-over-cap", 36, struct.pack("<I", MAX_PAYLOAD + 1), "PAYLOAD_LENGTH"),
        ("bad-crc", 40, bytes(4), "CRC")):
        add(cid, 3, b"PUBLIC_TEST", code, lambda raw, offset=offset, replacement=replacement: patch(raw, offset, replacement))
    add("short-header", 3, b"PUBLIC_TEST", "TRUNCATED", lambda raw: raw[:43])
    add("short-payload", 3, b"PUBLIC_TEST", "TRUNCATED", lambda raw: raw[:-1])
    add("trailing-byte", 3, b"PUBLIC_TEST", "TRAILING", lambda raw: raw + b"\0")
    return {"format": FORMAT, "version": "0.1.0", "publicTestDataOnly": True,
            "headerBytes": 44, "crcCoverage": "first-40-header-bytes-concatenated-with-complete-payload",
            "crcKind": "IEEE CRC32", "maxPayloadBytes": MAX_PAYLOAD, "maxRevision": str(MAX_REVISION),
            "authenticated": False, "freshnessProved": False, "fundsAuthorized": False,
            "financialPayloadValidated": False, "fileFacts": facts}


def verify(corpus):
    assert corpus["format"] == FORMAT and corpus["publicTestDataOnly"] is True
    ids = []
    for fact in corpus["fileFacts"]:
        ids.append(fact["id"])
        actual = outcome(bytes.fromhex(fact["fileHex"]), bytes.fromhex(fact["journalIDHex"]))
        assert actual == (fact["expectedCode"], fact["expected"]), fact["id"]
        if fact["expectedCode"] == "OK":
            assert encode(bytes.fromhex(fact["journalIDHex"]), int(fact["revision"]), bytes.fromhex(fact["payloadHex"])).hex() == fact["fileHex"]
    assert len(ids) == len(set(ids))
    assert zlib.crc32(b"123456789") == 0xcbf43926
    by_id = {fact["id"]: fact for fact in corpus["fileFacts"]}
    assert len(bytes.fromhex(by_id["minimum-one-byte"]["fileHex"])) == 45
    assert len(bytes.fromhex(by_id["maximum-payload"]["fileHex"])) == 140044
    assert bytes.fromhex(by_id["maximum-safe-revision"]["fileHex"])[28:36] == b"\xff\xff\xff\xff\xff\xff\x1f\0"
    assert bytes.fromhex(by_id["maximum-payload"]["fileHex"])[36:40] == b"\xe0\x22\x02\0"
    return 5


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    output = args.output.resolve()
    assert output.parent.is_dir() and not output.exists()
    assert not args.generate or not CORPUS.exists()
    started, clock = utc(), time.perf_counter_ns()
    before = [binding(Path(__file__)), binding(CONTRACT)]
    if args.generate:
        write_exclusive(output.with_name(output.stem + "-source.py.snapshot"), Path(__file__).read_bytes())
        corpus = build()
        corpus.update(generatedAtUtc=utc(), sourceInputs=before)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
        assert corpus["sourceInputs"] == before
    literals = verify(corpus)
    if args.generate:
        write_json(CORPUS, corpus)
        write_exclusive(output.with_name(output.stem + "-corpus.json.snapshot"), CORPUS.read_bytes())
    assert before == [binding(Path(__file__)), binding(CONTRACT)]
    modules = []
    for name, module in tuple(sys.modules.items()):
        location = getattr(module, "__file__", None)
        if location and Path(location).is_file():
            modules.append({"module": name, **binding(location)})
    good = sum(f["expectedCode"] == "OK" for f in corpus["fileFacts"])
    report = {"format": "superfast.f8.task-journal-reference-result.v1", "result": "passed",
              "mode": "generate-once-and-self-verify" if args.generate else "new-fixed-facts-verify",
              "startedAtUtc": started, "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
              "counts": {"fullFileFacts": len(corpus["fileFacts"]), "positive": good,
                         "refused": len(corpus["fileFacts"]) - good, "literalAssertions": literals},
              "sourceStable": True, "sourceBindings": [*before, binding(CORPUS)],
              "runtime": {"python": sys.version, "executable": binding(sys.executable), "loadedFiles": modules},
              "independence": {"stdlibStructZlibOnly": True, "readCGoSourceOrOutput": False, "ranOldSuites": False},
              "scope": {"authenticated": False, "freshnessProved": False, "financialPayloadValidated": False,
                        "realAppUIDRun": False, "fundsAuthorized": False, "powerLossRun": False},
              "facts": [{"id": f["id"], "code": f["expectedCode"], "status": "passed"} for f in corpus["fileFacts"]]}
    write_json(output, report)
    print(json.dumps({"result": "passed", "counts": report["counts"], "sourceStable": True,
                      "sourceBinding": binding(Path(__file__)), "corpusBinding": binding(CORPUS)}))


if __name__ == "__main__":
    main()
