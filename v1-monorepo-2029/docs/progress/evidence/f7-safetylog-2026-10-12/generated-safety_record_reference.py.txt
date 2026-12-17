"""Independent stdlib-only safety-record bytes and local journal oracle.

No Go module or prior oracle is imported. Inputs are public synthetic identifiers,
not key material. This checks fixed bytes and a single bound-context intent log;
it does not implement Safe1, locks, entry, signatures, trusted history, fencing,
freshness, rollback prevention, outbox, finality or wallet authorization.
"""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import struct
import sys

ROOT = Path(__file__).resolve().parents[3]
CORPUS = ROOT / "tests/vectors/storage/safety-record-v0.1.json"
MAGIC = b"SFSAF001"
MAX_BYTES = 298
KEY_ID = bytes(range(0xc0, 0xe0))
CONTEXT = (bytes(range(32)) + b"\x01" + b"\x00" * 30 + b"\x80"
           + bytes(range(0x20, 0x40)) + struct.pack("<Q", 17)
           + bytes(range(0x40, 0x60)) + bytes(range(0x60, 0x80))
           + bytes(range(0x80, 0xa0)))
assert len(CONTEXT) == 200
BLOCK_A = bytes(range(0xa0, 0xc0))
BLOCK_B = b"\xbb" * 32
PREPARE_ID = b"\xdd" * 32  # Opaque; no QC1 or linkage authentication here.
PREFIX = MAGIC + struct.pack("<H", 1)


def preimage(purpose, view, block=BLOCK_A, prepare_id=PREPARE_ID, context=CONTEXT):
    out = b"SFCPRE01\x01\x00" + bytes([purpose]) + context + struct.pack("<Q", view)
    if purpose in (1, 2):
        out += block
    if purpose == 2:
        out += prepare_id
    assert len(out) == {1: 251, 2: 283, 3: 219}[purpose]
    return out


def bind(context=CONTEXT, key_id=KEY_ID):
    return PREFIX + b"\x01" + context + key_id


def intent(raw):
    return PREFIX + b"\x02" + struct.pack("<I", len(raw)) + raw


def halt(reason):
    return PREFIX + bytes([3, reason])


def decode(raw, max_bytes=MAX_BYTES):
    """Length/budget checks precede any parsing; returned arrays are immutable."""
    if max_bytes <= 0 or max_bytes > MAX_BYTES:
        return "limits", None
    if len(raw) > max_bytes:
        return "limits", None
    if len(raw) < 11:
        return "length", None
    if raw[:8] != MAGIC:
        return "domain", None
    if raw[8:10] != b"\x01\x00":
        return "version", None
    kind = raw[10]
    if kind == 1:
        if len(raw) != 243:
            return "length", None
        return "none", {"kind": kind, "context": raw[11:211], "keyID": raw[211:243]}
    if kind == 2:
        if len(raw) < 15:
            return "length", None
        size = struct.unpack_from("<I", raw, 11)[0]
        if size not in (251, 283, 219) or len(raw) != 15 + size:
            return "length", None
        value = raw[15:]
        if value[:8] != b"SFCPRE01":
            return "preimage_domain", None
        if value[8:10] != b"\x01\x00":
            return "preimage_version", None
        purpose = value[10]
        if purpose not in (1, 2, 3) or size != {1: 251, 2: 283, 3: 219}[purpose]:
            return "preimage_purpose", None
        return "none", {"kind": kind, "context": value[11:211], "purpose": purpose,
                        "view": struct.unpack_from("<Q", value, 211)[0], "raw": value}
    if kind == 3:
        if len(raw) != 12:
            return "length", None
        if raw[11] not in (1, 2, 3, 4, 5):
            return "halt_reason", None
        return "none", {"kind": kind, "reason": raw[11]}
    return "kind", None


def replay(events, expected_bind=None):
    """Single fixed-context syntax/state replay, never a signer safety decision."""
    expected_bind = bind() if expected_bind is None else expected_bind
    failure, expected = decode(expected_bind)
    assert failure == "none" and expected["kind"] == 1
    if not events or events[0] != expected_bind:
        return "binding", None
    seen, floor, stopped, reason = {}, 0, False, 0
    for raw in events[1:]:
        failure, event = decode(raw)
        if failure != "none":
            return "codec", None
        if stopped:
            return "after_halt", None
        if event["kind"] == 1:
            return "second_bind", None
        if event["kind"] == 3:
            stopped, reason = True, event["reason"]
            continue
        if event["context"] != expected["context"]:
            return "context", None
        slot = (event["purpose"], event["view"])
        if slot in seen:
            return "duplicate" if seen[slot] == event["raw"] else "conflict", None
        if event["purpose"] in (1, 2) and event["view"] < floor:
            return "exited_view", None
        seen[slot] = event["raw"]
        if event["purpose"] == 3:
            floor = max(floor, event["view"])
    return "none", {"intentCount": len(seen), "exitedBelow": str(floor),
                    "halted": stopped, "haltReason": reason}


def frame(sequence, previous, payload):
    body = (b"SFDREC01\x01\x00" + struct.pack("<Q", sequence) + previous
            + struct.pack("<I", len(payload)) + payload)
    digest = hashlib.sha256(body).digest()
    return struct.pack("<I", len(body) + 32) + body + digest, digest


def journal(events):
    first = events[0]
    failure, event = decode(first)
    assert failure == "none" and event["kind"] == 1
    journal_id = hashlib.sha256(b"SFSAFETYJOURNAL01" + first).digest()
    context = event["context"]
    header = b"SFDLOG01\x01\x00" + context[:96] + journal_id
    assert len(header) == 138
    previous, records, raw = hashlib.sha256(header).digest(), [], header
    for sequence, payload in enumerate(events, 1):
        wire, previous = frame(sequence, previous, payload)
        records.append({"sequence": sequence, "payloadHex": payload.hex(),
                        "frameHex": wire.hex(), "digestHex": previous.hex()})
        raw += wire
    return {"journalIDHex": journal_id.hex(), "headerHex": header.hex(),
            "headerDigestHex": hashlib.sha256(header).hexdigest(), "records": records,
            "validLogHex": raw.hex(), "bytes": len(raw)}


def parse_journal(raw, expected_header):
    """Exact durable-log framing only; no actual I/O or fsync is performed."""
    if len(raw) < 138 or raw[:138] != expected_header:
        return "header", []
    offset, previous, payloads = 138, hashlib.sha256(expected_header).digest(), []
    while offset < len(raw):
        if len(raw) - offset < 4:
            return "corrupt", []
        size = struct.unpack_from("<I", raw, offset)[0]
        if size < 86 or size > 86 + MAX_BYTES or size > len(raw) - offset - 4:
            return "corrupt", []
        body = raw[offset + 4:offset + 4 + size]
        if body[:10] != b"SFDREC01\x01\x00" or struct.unpack_from("<Q", body, 10)[0] != len(payloads) + 1:
            return "corrupt", []
        if body[18:50] != previous or struct.unpack_from("<I", body, 50)[0] != size - 86:
            return "corrupt", []
        if hashlib.sha256(body[:-32]).digest() != body[-32:]:
            return "corrupt", []
        previous = body[-32:]
        payloads.append(body[54:-32])
        offset += size + 4
    return "none", payloads


def generate():
    records = {"bind-distinct": bind(), "bind-zero-syntax": bind(b"\x00" * 200, b"\x00" * 32),
               "intent-prepare": intent(preimage(1, 3)), "intent-commit": intent(preimage(2, 3)),
               "intent-exit": intent(preimage(3, 5)),
               "intent-maximum-view": intent(preimage(1, 0xffffffffffffffff))}
    records.update({"halt-" + label: halt(value) for label, value in
                    (("io", 1), ("rollback", 2), ("history-gap", 3), ("fence-loss", 4), ("operator-stop", 5))})
    vectors = [{"id": identifier, "kind": raw[10], "hex": raw.hex(), "accepted": True,
                "bytes": len(raw), "expectedFailure": "none"} for identifier, raw in records.items()]
    codec_cases = []
    def add(identifier, raw, failure, max_bytes=MAX_BYTES):
        codec_cases.append({"id": identifier, "hex": raw.hex(), "accepted": failure == "none",
                            "expectedFailure": failure, "maxBytes": max_bytes})
    def changed(raw, offset):
        out = bytearray(raw)
        out[offset] ^= 1
        return bytes(out)
    for identifier, raw in records.items():
        add("valid-" + identifier, raw, "none")
    add("wrong-domain", changed(bind(), 0), "domain")
    add("wrong-version", changed(bind(), 8), "version")
    add("unknown-kind", PREFIX + b"\xff", "kind")
    add("bind-truncated", bind()[:-1], "length")
    add("bind-trailer", bind() + b"\x00", "length")
    add("intent-truncated-length", PREFIX + b"\x02\x01", "length")
    add("intent-unknown-length", PREFIX + b"\x02" + struct.pack("<I", 250), "length")
    add("intent-u32max-length", PREFIX + b"\x02\xff\xff\xff\xff", "length")
    prepare = records["intent-prepare"]
    add("intent-truncated-payload", prepare[:-1], "length")
    add("intent-trailer", prepare + b"\x00", "length")
    add("intent-wrong-inner-domain", changed(prepare, 15), "preimage_domain")
    add("intent-wrong-inner-version", changed(prepare, 23), "preimage_version")
    add("intent-wrong-purpose", changed(prepare, 25), "preimage_purpose")
    add("intent-purpose-size-mismatch", prepare[:25] + b"\x02" + prepare[26:], "preimage_purpose")
    add("halt-zero-reason", halt(0), "halt_reason")
    add("halt-unknown-reason", halt(6), "halt_reason")
    add("halt-trailer", halt(1) + b"\x00", "length")
    add("halt-truncated", halt(1)[:-1], "length")
    add("record-over-max", records["intent-commit"] + b"\x00", "limits")
    add("zero-budget", bind(), "limits", 0)
    add("loosened-budget", bind(), "limits", MAX_BYTES + 1)
    add("tight-bind-at-budget", bind(), "none", 243)
    add("tight-bind-below-budget", bind(), "limits", 242)
    add("tight-halt-at-budget", halt(1), "none", 12)
    add("tight-commit-below-budget", records["intent-commit"], "limits", 297)

    transition_cases = []
    def transition(identifier, events, failure, expected_state=None):
        row = {"id": identifier, "events": [value.hex() for value in events],
               "accepted": failure == "none", "expectedFailure": failure}
        if expected_state is not None:
            row["expectedState"] = expected_state
        transition_cases.append(row)
    def state(count, floor=0, stopped=False, reason=0):
        return {"intentCount": count, "exitedBelow": str(floor), "halted": stopped, "haltReason": reason}
    transition("bind-only", [bind()], "none", state(0))
    transition("prepare-commit-exit-halt", [bind(), records["intent-prepare"], records["intent-commit"], records["intent-exit"], halt(5)], "none", state(3, 5, True, 5))
    transition("commit-without-local-prepare", [bind(), intent(preimage(2, 3))], "none", state(1))
    transition("different-phases-same-view-different-block-syntax", [bind(), intent(preimage(1, 3)), intent(preimage(2, 3, BLOCK_B))], "none", state(2))
    transition("prepare-equals-exit-floor", [bind(), intent(preimage(3, 5)), intent(preimage(1, 5))], "none", state(2, 5))
    transition("lower-exit-retains-floor", [bind(), intent(preimage(3, 5)), intent(preimage(3, 3)), intent(preimage(2, 5))], "none", state(3, 5))
    transition("maximum-exit-floor", [bind(), intent(preimage(3, 0xffffffffffffffff)), intent(preimage(1, 0xffffffffffffffff))], "none", state(2, 0xffffffffffffffff))
    transition("missing-bind", [records["intent-prepare"]], "binding")
    transition("wrong-key-bind", [bind(key_id=b"\xff" * 32)], "binding")
    transition("second-bind", [bind(), bind()], "second_bind")
    transition("duplicate-prepare", [bind(), intent(preimage(1, 3)), intent(preimage(1, 3))], "duplicate")
    transition("conflicting-prepare", [bind(), intent(preimage(1, 3)), intent(preimage(1, 3, BLOCK_B))], "conflict")
    transition("conflicting-commit-prepareID", [bind(), intent(preimage(2, 3)), intent(preimage(2, 3, prepare_id=b"\xee" * 32))], "conflict")
    transition("duplicate-exit", [bind(), intent(preimage(3, 5)), intent(preimage(3, 5))], "duplicate")
    transition("prepare-below-exit-floor", [bind(), intent(preimage(3, 5)), intent(preimage(1, 4))], "exited_view")
    transition("commit-below-exit-floor", [bind(), intent(preimage(3, 5)), intent(preimage(2, 4))], "exited_view")
    for label, offset in (("network", 0), ("chain", 32), ("genesis", 64), ("height", 96), ("rules", 104), ("set", 136), ("parent", 168)):
        transition("wrong-context-" + label, [bind(), intent(preimage(1, 3, context=changed(CONTEXT, offset)))], "context")
    transition("intent-after-halt", [bind(), halt(1), intent(preimage(1, 3))], "after_halt")
    transition("halt-after-halt", [bind(), halt(1), halt(2)], "after_halt")
    transition("malformed-event", [bind(), prepare[:-1]], "codec")
    valid_events = [bind(), intent(preimage(1, 3)), intent(preimage(2, 3)), intent(preimage(3, 5)), halt(5)]
    fixed_journal = journal(valid_events)
    prefix_cases = [
        {"id": "older-observation-present", "sequence": 1, "digestHex": fixed_journal["records"][0]["digestHex"], "accepted": True},
        {"id": "latest-observation-present", "sequence": 5, "digestHex": fixed_journal["records"][4]["digestHex"], "accepted": True},
        {"id": "missing-observation", "sequence": 6, "digestHex": fixed_journal["records"][4]["digestHex"], "accepted": False},
        {"id": "wrong-observation-digest", "sequence": 1, "digestHex": "00" * 32, "accepted": False},
        {"id": "sequence-zero-not-record", "sequence": 0, "digestHex": fixed_journal["headerDigestHex"], "accepted": False},
    ]
    return {"format": "superfast.f7.safety-record-vectors.v1", "version": "0.1.0",
            "layout": {"magic": "SFSAF001", "formatVersion": 1, "maxBytes": MAX_BYTES,
                       "bindBytes": 243, "intentBytes": {"prepare": 266, "commit": 298, "exit": 234}, "haltBytes": 12},
            "binding": {"contextHex": CONTEXT.hex(), "keyIDHex": KEY_ID.hex(), "bindHex": bind().hex()},
            "vectors": vectors, "codecCases": codec_cases, "transitionCases": transition_cases,
            "journal": fixed_journal, "prefixCases": prefix_cases,
            "limitations": ["All identity and context fields are unauthenticated synthetic caller inputs.",
                            "COMMIT without this node's PREPARE is accepted; Safe1, QC1, locking and signing rechecks are outside this component.",
                            "A prior observed sequence/digest only checks local prefix inclusion; it is neither authenticated freshness nor rollback prevention.",
                            "Halt is a durable event here only after a caller-requested successful append; detecting and persisting arbitrary I/O/fencing failures is outside this byte oracle.",
                            "No disk I/O, power loss, host fencing, signature, chain finality or funds permission is tested."]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    if args.generate:
        CORPUS.parent.mkdir(parents=True, exist_ok=True)
        with CORPUS.open("x", encoding="utf-8", newline="\n") as destination:
            json.dump(generate(), destination, indent=2)
            destination.write("\n")
    doc = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert doc == generate(), "Fixed fixture differs from independent construction"
    codec_rows, transitions, prefixes = [], [], []
    for row in doc["codecCases"]:
        failure, event = decode(bytes.fromhex(row["hex"]), row["maxBytes"])
        assert failure == row["expectedFailure"] and (event is not None) == row["accepted"], (row["id"], failure)
        codec_rows.append({"id": row["id"], "result": "passed", "failure": failure})
    short_prefix_count = 0
    for row in doc["vectors"]:
        raw = bytes.fromhex(row["hex"])
        assert len(raw) == row["bytes"] and decode(raw)[0] == "none"
        for length in range(len(raw)):
            assert decode(raw[:length])[0] != "none", (row["id"], length)
            short_prefix_count += 1
    for row in doc["transitionCases"]:
        failure, state = replay([bytes.fromhex(value) for value in row["events"]])
        assert failure == row["expectedFailure"] and (failure == "none") == row["accepted"], (row["id"], failure)
        if row["accepted"]:
            assert state == row["expectedState"], (row["id"], state)
        transitions.append({"id": row["id"], "result": "passed", "failure": failure})
    fixed = doc["journal"]
    failure, events = parse_journal(bytes.fromhex(fixed["validLogHex"]), bytes.fromhex(fixed["headerHex"]))
    assert failure == "none" and [event.hex() for event in events] == [row["payloadHex"] for row in fixed["records"]]
    assert replay(events)[0] == "none"
    for row in doc["prefixCases"]:
        sequence = row["sequence"]
        accepted = 0 < sequence <= len(fixed["records"]) and fixed["records"][sequence - 1]["digestHex"] == row["digestHex"]
        assert accepted == row["accepted"], row["id"]
        prefixes.append({"id": row["id"], "result": "passed", "accepted": accepted})
    providers = []
    for name in ("hashlib", "json", "struct", "_hashlib", "_json", "_struct"):
        provider = sys.modules.get(name)
        if provider is not None:
            location = getattr(provider, "__file__", None)
            providers.append({"name": name, "path": location,
                              "sha256": hashlib.sha256(Path(location).read_bytes()).hexdigest() if location else None})
    report = {"format": "superfast.f7.safety-record-python-result.v1", "result": "passed",
              "python": sys.version, "implementation": platform.python_implementation(), "executable": sys.executable,
              "stdlibOnly": True, "codecCaseCount": len(codec_rows), "codecCases": codec_rows,
              "shortPrefixChecks": short_prefix_count, "transitionCaseCount": len(transitions), "transitionCases": transitions,
              "prefixCaseCount": len(prefixes), "prefixCases": prefixes, "journalBytes": fixed["bytes"],
              "journalRecords": len(events), "journalReplay": "passed",
              "rollbackFreshnessDiskSyncSigningAndFinality": "not_tested",
              "sources": [{"path": str(path), "sha256LF": hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()}
                          for path in (Path(__file__), CORPUS)], "providers": providers}
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8", newline="\n") as destination:
        json.dump(report, destination, indent=2)
        destination.write("\n")
    print(json.dumps({"result": "passed", "codecCases": len(codec_rows), "transitionCases": len(transitions),
                      "shortPrefixChecks": short_prefix_count, "prefixCases": len(prefixes), "output": str(output)}))


if __name__ == "__main__":
    main()
