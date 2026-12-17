"""Independent new TC/QC1 proof-image composition, public TEST data only.

No new Go implementation is imported or used as an expected-value oracle.
Existing fixed TC bytes and pure old byte helpers are inputs, not old-suite runs.
The parent runner executes generation once after preserving original bindings.
"""

import argparse
import copy
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import importlib.util
import json
from pathlib import Path
import struct
import sys


ROOT = Path(__file__).resolve().parents[3]
CORPUS = ROOT / "tests/vectors/consensus/proof-image-v0.1.json"
CONTRACT = "docs/protocol-freeze/consensus-proof-journal-candidate.md"
CONTRACT_SHA256 = "04e2ec7dd63e2812bc70f4bb409fda9b52a99368699aa6e763d9b40e83251100"
SOURCE_PATHS = [
    CONTRACT,
    "docs/protocol-freeze/consensus-state-machine.md",
    "docs/protocol-freeze/encoding-layouts-v1.md",
    "docs/protocol-freeze/consensus-identity-v1.md",
    "docs/protocol-freeze/complete-certificates.md",
    "docs/protocol-freeze/bls-suite-v1.md",
    "docs/protocol-freeze/durable-log-candidate.md",
    "tests/vectors/encoding/context-v0.1.json",
    "tests/vectors/consensus/timeout-journal-v0.1.json",
    "tests/vectors/consensus/timeout_journal_reference.py",
]
FLAGS = {
    "trust": "unverified_given_history", "localDurable": True,
    "historyAuthenticated": False, "blockValidated": False,
    "signingAuthorized": False, "finalized": False, "fundsAuthorized": False,
}


def old_helpers():
    spec = importlib.util.spec_from_file_location("fixed_timeout_bytes", ROOT / SOURCE_PATHS[-1])
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sha(raw):
    return hashlib.sha256(raw).digest()


def journal_id(bootstrap, old):
    raw = b"SFCPJID1" + struct.pack("<HH", 1, 1) + sha(old.bootstrap_bytes(bootstrap))
    assert len(raw) == 44
    return sha(raw)


def header_bytes(bootstrap, old):
    context = bootstrap["context"]
    raw = b"SFDLOG01" + struct.pack("<H", 1)
    raw += b"".join(old.fixed(context[k], 32)
                    for k in ("networkID", "chainIDLE", "genesisHash"))
    raw += journal_id(bootstrap, old)
    assert len(raw) == 138
    return raw


def prepare_bytes(context, view, block, old):
    raw = b"SFCPRE01" + struct.pack("<HB", 1, 1)
    raw += old.context_bytes(context) + old.uint(view, 8) + old.fixed(block, 32)
    assert len(raw) == 251
    return raw


def payload_bytes(kind, first, second=b""):
    raw = b"SFCPAPP1" + struct.pack("<HB", 1, kind)
    raw += struct.pack("<I", len(first)) + first
    if kind == 3:
        raw += struct.pack("<I", len(second)) + second
    else:
        assert kind in (1, 2) and not second
    assert len(raw) == (19 + len(first) + len(second) if kind == 3 else 15 + len(first))
    return raw


def verify_qc1(bootstrap, raw, old, bls):
    """New PREPARE statements under the existing canonical certificate rules."""
    if len(raw) > 876:
        raise ValueError("QC1_LIMIT")
    if len(raw) < 13:
        raise ValueError("QC1_TRUNCATED")
    if raw[:8] != b"SFCCER01":
        raise ValueError("QC1_DOMAIN")
    if raw[8:10] != b"\x01\x00":
        raise ValueError("QC1_VERSION")
    if raw[10] != 1:
        raise ValueError("QC1_KIND")
    if raw[11:13] != b"\x01\x00":
        raise ValueError("QC1_SUITE")
    members = sorted(bootstrap["members"], key=lambda m: old.fixed(m["idHex"], 32))
    bitmap_size = (len(members) + 7) // 8
    if len(raw) < 364 + bitmap_size:
        raise ValueError("QC1_TRUNCATED")
    if len(raw) > 364 + bitmap_size:
        raise ValueError("QC1_TRAILING")
    message = raw[13:264]
    assert message[:11] == b"SFCPRE01\x01\x00\x01", "bounded facts use canonical PREPARE headers"
    if message[11:211] != old.context_bytes(bootstrap["context"]):
        raise ValueError("QC1_CONTEXT")
    bitmap = raw[268:268 + bitmap_size]
    assert raw[264:268] == struct.pack("<I", bitmap_size)
    if len(members) % 8 and bitmap[-1] >> (len(members) % 8):
        raise ValueError("BITMAP_PADDING")
    chosen = [m for i, m in enumerate(members) if bitmap[i // 8] & (1 << (i % 8))]
    total = sum(int(m["weight"]) for m in members)
    selected = sum(int(m["weight"]) for m in chosen)
    if 3 * selected <= 2 * total:
        raise ValueError("QUORUM")
    if not bls.FastAggregateVerify([old.fixed(m["publicKeyHex"], 48) for m in chosen],
                                   message, raw[-96:]):
        raise ValueError("BLS_VERIFY")
    return {
        "view": int.from_bytes(message[211:219], "little"),
        "blockHashHex": message[219:251].hex(), "prepareBytesHex": message.hex(),
        "prepareIDHex": sha(message).hex(), "qc1Hex": raw.hex(),
        "totalWeight": str(total), "selectedWeight": str(selected),
        "signerCount": str(len(chosen)),
    }


def binding(path):
    raw = path.read_bytes()
    return {"path": path.relative_to(ROOT).as_posix(), "bytes": len(raw), "sha256": sha(raw).hex()}


def initial_image(bootstrap, old):
    return {
        "context": copy.deepcopy(bootstrap["context"]),
        "namespaceHex": bootstrap["namespaceHex"],
        "journalIDHex": journal_id(bootstrap, old).hex(),
        "memberCount": str(len(bootstrap["members"])),
        "totalWeight": str(sum(int(m["weight"]) for m in bootstrap["members"])),
        "viewFloor": "0", "latestTCHex": "", "observedQC1Hex": "",
        "observedPrepareIDHex": "00" * 32, "observedView": "0",
        "observedBlockHashHex": "00" * 32, "conflictAHex": "", "conflictBHex": "",
        "halted": False, "sequence": "0", "recordDigestHex": "00" * 32,
        "meaning": "development_consensus_proof_state", "cryptographicMatch": False,
        **FLAGS,
    }


def verify_tc(bootstrap, raw, old, bls):
    try:
        return old.verify_tc(bootstrap, raw, bls)
    except old.Refusal as error:
        raise ValueError(str(error)) from None


def apply_payload(bootstrap, image, accepted, kind, first, second, old, bls):
    """Apply only complete checked proof bytes; never a block, vote or lock."""
    if image["halted"]:
        raise ValueError("HALTED")
    next_image = copy.deepcopy(image)
    if kind == 1:
        target, _, _ = verify_tc(bootstrap, first, old, bls)
        if target <= int(image["viewFloor"]):
            raise ValueError("NO_ADVANCE")
        next_image["viewFloor"] = str(target)
        next_image["latestTCHex"] = first.hex()
    elif kind == 2:
        qc = verify_qc1(bootstrap, first, old, bls)
        if qc["view"] > int(image["viewFloor"]):
            raise ValueError("FUTURE_QC1")
        if qc["view"] in accepted:
            stored = accepted[qc["view"]]
            if sha(stored[13:264]).hex() == qc["prepareIDHex"]:
                raise ValueError("NO_ADVANCE")
            raise ValueError("CONFLICT_REQUIRED")
        if image["observedQC1Hex"] and qc["view"] < int(image["observedView"]):
            raise ValueError("NO_ADVANCE")
        accepted[qc["view"]] = first
        next_image.update({
            "observedQC1Hex": first.hex(), "observedPrepareIDHex": qc["prepareIDHex"],
            "observedView": str(qc["view"]), "observedBlockHashHex": qc["blockHashHex"],
        })
    elif kind == 3:
        a = verify_qc1(bootstrap, first, old, bls)
        b = verify_qc1(bootstrap, second, old, bls)
        if a["view"] not in accepted:
            raise ValueError("CONFLICT_ORDER")
        if first != accepted[a["view"]]:
            raise ValueError("CONFLICT_STORED")
        if a["view"] != b["view"]:
            raise ValueError("CONFLICT_VIEW")
        if a["prepareIDHex"] == b["prepareIDHex"]:
            raise ValueError("CONFLICT_SAME")
        next_image.update({"halted": True, "conflictAHex": first.hex(), "conflictBHex": second.hex()})
    else:
        raise AssertionError("unsupported reference record kind")
    return next_image


def live_payload(bootstrap, image, accepted, operation, raw, old, bls):
    if image["halted"]:
        raise ValueError("HALTED")
    kind = 1 if operation == "tc" else 2
    try:
        next_image = apply_payload(bootstrap, image, accepted, kind, raw, b"", old, bls)
        return kind, payload_bytes(kind, raw), next_image
    except ValueError as error:
        if str(error) != "CONFLICT_REQUIRED" or operation != "qc1":
            raise
        view = int.from_bytes(raw[13 + 211:13 + 219], "little")
        stored = accepted[view]
        next_image = apply_payload(bootstrap, image, accepted, 3, stored, raw, old, bls)
        return 3, payload_bytes(3, stored, raw), next_image


def entry_view(kind, payload, image, replay=False):
    result = copy.deepcopy(image)
    result["meaning"] = ("development_consensus_proof_replay_view" if replay
                         else "development_consensus_proof_append_receipt")
    return {"kind": kind, "payloadHex": payload.hex(), "image": result}


def history(bootstrap, inputs, old, bls):
    image = initial_image(bootstrap, old)
    accepted = {}
    header = header_bytes(bootstrap, old)
    log, previous, rows = bytearray(header), sha(header), []
    for sequence, item in enumerate(inputs, 1):
        raw = bytes.fromhex(item["valueHex"])
        kind, payload, image = live_payload(bootstrap, image, accepted, item["operation"], raw, old, bls)
        frame, digest = old.frame_bytes(sequence, previous, payload)
        image.update({"sequence": str(sequence), "recordDigestHex": digest.hex(),
                      "cryptographicMatch": True})
        log += frame
        rows.append({"id": item["id"], "operation": item["operation"], "valueHex": raw.hex(),
                     "payloadHex": payload.hex(), "frameHex": frame.hex(),
                     "receipt": entry_view(kind, payload, image),
                     "replay": entry_view(kind, payload, image, True),
                     "state": copy.deepcopy(image)})
        previous = digest
    return rows, bytes(log), image, accepted


def decode_payload(raw):
    if len(raw) < 15 or len(raw) > 1771 or raw[:10] != b"SFCPAPP1\x01\x00" or raw[10] not in (1, 2, 3):
        raise ValueError("FRAME")
    kind = raw[10]
    count = int.from_bytes(raw[11:15], "little")
    if 15 + count > len(raw):
        raise ValueError("FRAME")
    first = raw[15:15 + count]
    if kind == 3:
        cursor = 15 + count
        if cursor + 4 > len(raw):
            raise ValueError("FRAME")
        second_count = int.from_bytes(raw[cursor:cursor + 4], "little")
        if cursor + 4 + second_count != len(raw):
            raise ValueError("FRAME")
        return kind, first, raw[cursor + 4:]
    if 15 + count != len(raw):
        raise ValueError("FRAME")
    return kind, first, b""


def replay_failure(bootstrap, wire, old, bls):
    header = header_bytes(bootstrap, old)
    if len(wire) < 138 or wire[:138] != header:
        return "LOG_HEADER"
    cursor, sequence, previous = 138, 0, sha(header)
    payloads = []
    # durablelog validates the whole outer file before the proof-image reducer.
    while cursor < len(wire):
        if len(wire) - cursor < 4:
            return "LOG_CORRUPT"
        size = int.from_bytes(wire[cursor:cursor + 4], "little")
        cursor += 4
        if size < 86 or cursor + size > len(wire):
            return "LOG_CORRUPT"
        body = wire[cursor:cursor + size]
        cursor += size
        sequence += 1
        payload_size = int.from_bytes(body[50:54], "little")
        if (body[:10] != b"SFDREC01\x01\x00"
                or int.from_bytes(body[10:18], "little") != sequence
                or body[18:50] != previous or size != 86 + payload_size
                or sha(body[:-32]) != body[-32:]):
            return "LOG_CORRUPT"
        payloads.append(body[54:-32])
        previous = body[-32:]
    image = initial_image(bootstrap, old)
    accepted = {}
    for payload in payloads:
        if image["halted"]:
            return "REPLAY_TERMINAL"
        try:
            kind, first, second = decode_payload(payload)
            image = apply_payload(bootstrap, image, accepted, kind, first, second, old, bls)
        except ValueError as error:
            return "REPLAY_" + str(error)
    return None


def build(old, bls):
    previous = json.loads((ROOT / SOURCE_PATHS[-2]).read_text(encoding="utf-8"))
    base = next(row for row in previous["bootstraps"] if row["id"] == "base")
    bootstrap = copy.deepcopy(base["bootstrap"])
    canonical = old.bootstrap_bytes(bootstrap)
    assert canonical.hex() == base["expected"]["canonicalHex"]
    assert sha(canonical).hex() == base["expected"]["journalIDHex"]
    old_steps = previous["histories"][0]["steps"]
    tcs = [bytes.fromhex(row["tcHex"]) for row in old_steps]
    assert [int(row["state"]["viewFloor"]) for row in old_steps] == [1, 2, (1 << 64) - 1]
    # Old public proofs are checked as this new composition's bootstrap inputs.
    # No old PoP/certificate suite or main() is executed.
    for member in bootstrap["members"]:
        assert bls.PopVerify(old.fixed(member["publicKeyHex"], 48), old.fixed(member["popHex"], 96))
    contexts = json.loads((ROOT / SOURCE_PATHS[-3]).read_text(encoding="utf-8"))
    block_a = next(row["blockHash"] for row in contexts["vectors"] if row["id"] == "prepare-distinct")
    block_b = old.changed(bytes.fromhex(block_a), 0).hex()
    signatures = {}
    qcs = {}

    def qc(identifier, view, block, scalars=(1, 2)):
        message = prepare_bytes(bootstrap["context"], view, block, old)
        values = []
        for scalar in scalars:
            key = scalar, message
            if key not in signatures:
                signatures[key] = bls.Sign(scalar, message)
            values.append(signatures[key])
        bitmap = sum(1 << (0 if scalar == 1 else 1 if scalar == 2 else 2) for scalar in scalars)
        raw = b"SFCCER01" + struct.pack("<HBH", 1, 1, 1)
        raw += message + struct.pack("<I", 1) + bytes([bitmap]) + bytes(bls.Aggregate(values))
        assert len(raw) == 365
        data = verify_qc1(bootstrap, raw, old, bls)
        assert data["view"] == view and data["blockHashHex"] == block
        assert data["selectedWeight"] == ("90" if len(scalars) == 3 else "70")
        qcs[identifier] = raw

    qc("view0-a", 0, block_a)
    qc("view1-a", 1, block_a)
    qc("view3-a", 3, block_a)
    qc("view1-b", 1, block_b)
    qc("view0-b", 0, block_b)
    qc("view1-a-alternate-proof", 1, block_a, (1, 2, 42))
    assert len(signatures) == 11
    assert qcs["view1-a"] != qcs["view1-a-alternate-proof"]
    assert sha(qcs["view1-a"][13:264]) == sha(qcs["view1-a-alternate-proof"][13:264])
    assert sha(qcs["view1-a"][13:264]) != sha(qcs["view1-b"][13:264])

    def item(identifier, operation, raw):
        return {"id": identifier, "operation": operation, "valueHex": raw.hex()}

    inputs = [item("tc1", "tc", tcs[0]), item("qc1-view0", "qc1", qcs["view0-a"]),
              item("tc2-retains-qc1", "tc", tcs[1]), item("qc1-view1", "qc1", qcs["view1-a"]),
              item("conflicting-qc1-terminal", "qc1", qcs["view1-b"])]
    steps, complete_log, final_image, _ = history(bootstrap, inputs, old, bls)
    assert steps[2]["state"]["observedQC1Hex"] == qcs["view0-a"].hex()
    assert steps[2]["state"]["observedView"] == "0" and steps[2]["state"]["viewFloor"] == "2"
    assert steps[-1]["receipt"]["kind"] == 3 and final_image["halted"] is True
    assert final_image["observedQC1Hex"] == final_image["conflictAHex"] == qcs["view1-a"].hex()
    assert final_image["conflictBHex"] == qcs["view1-b"].hex()
    older_inputs = inputs[:4] + [item("archived-view0-conflict-terminal", "qc1", qcs["view0-b"])]
    older_steps, older_log, older_final, _ = history(bootstrap, older_inputs, old, bls)
    assert older_final["halted"] is True and older_steps[-1]["receipt"]["kind"] == 3
    assert older_final["observedQC1Hex"] == qcs["view1-a"].hex()
    assert older_final["observedView"] == "1" and older_final["viewFloor"] == "2"
    assert older_final["conflictAHex"] == qcs["view0-a"].hex()
    assert older_final["conflictBHex"] == qcs["view0-b"].hex()
    observe_cases = []

    def refusal(identifier, initial, operation, raw, code, limits=None):
        _, log, image, accepted = history(bootstrap, initial, old, bls)
        try:
            _, _, _ = live_payload(bootstrap, image, dict(accepted), operation, raw, old, bls)
            if limits is not None and len(initial) >= int(limits["maxRecords"]):
                raise ValueError("LOG_LIMIT")
        except ValueError as error:
            assert str(error) == code, (identifier, str(error), code)
        else:
            raise AssertionError((identifier, "expected refusal"))
        observe_cases.append({
            "id": identifier, "bootstrapID": "base",
            "initial": [{"operation": row["operation"], "valueHex": row["valueHex"]} for row in initial],
            "operation": operation, "valueHex": raw.hex(), "limits": limits,
            "expected": {"ok": False, "errorCode": code, "receipt": None, "state": image,
                         "logHex": log.hex()},
        })

    preterminal = inputs[:4]
    refusal("future-qc1-no-floor-entry", preterminal, "qc1", qcs["view3-a"], "FUTURE_QC1")
    unaccepted_lower_initial = [inputs[0], inputs[2], inputs[3]]
    refusal("unaccepted-lower-qc1-no-replace", unaccepted_lower_initial, "qc1", qcs["view0-a"], "NO_ADVANCE")
    refusal("same-id-different-valid-proof-no-replace", preterminal, "qc1", qcs["view1-a-alternate-proof"], "NO_ADVANCE")
    refusal("same-tc-no-write-or-qc-clear", preterminal, "tc", tcs[1], "NO_ADVANCE")
    refusal("terminal-refuses-later-tc", inputs, "tc", tcs[2], "HALTED")
    bad_signature = qcs["view1-b"][:-96] + qcs["view3-a"][-96:]
    refusal("bad-signature-does-not-halt", preterminal, "qc1", bad_signature, "BLS_VERIFY")
    bad_context = old.changed(qcs["view1-b"], 87)
    refusal("complete-chain-context-does-not-halt", preterminal, "qc1", bad_context, "QC1_CONTEXT")
    refusal("one-record-cap-no-observation", inputs[:1], "qc1", qcs["view0-a"], "LOG_LIMIT",
            {"maxPayloadBytes": "65536", "maxRecords": "1", "maxLogBytes": "67108864"})
    replay_cases = []

    def file_with(initial, payloads):
        _, log, image, _ = history(bootstrap, initial, old, bls)
        previous_digest = bytes.fromhex(image["recordDigestHex"]) if initial else sha(header_bytes(bootstrap, old))
        sequence = len(initial)
        out = bytearray(log)
        for payload in payloads:
            sequence += 1
            frame, previous_digest = old.frame_bytes(sequence, previous_digest, payload)
            out += frame
        return bytes(out)

    def replay(identifier, wire, code):
        assert replay_failure(bootstrap, wire, old, bls) == code, identifier
        replay_cases.append({"id": identifier, "bootstrapID": "base", "logHex": wire.hex(),
                             "expected": {"ok": False, "errorCode": code, "state": None}})

    assert replay_failure(bootstrap, complete_log, old, bls) is None
    assert replay_failure(bootstrap, older_log, old, bls) is None
    replay("old-tc-only-domain-cannot-open", bytes.fromhex(previous["histories"][0]["logHex"]), "LOG_HEADER")
    replay("terminal-file-truncated-tail", complete_log[:-1], "LOG_CORRUPT")
    unknown_kind = old.changed(payload_bytes(1, tcs[0]), 10)
    # 1 xor 1 becomes unsupported kind0; all outer lengths/hash remain correct.
    replay("canonical-outer-unknown-kind", file_with([], [unknown_kind]), "REPLAY_FRAME")
    replay("canonical-outer-bad-qc-signature", file_with(preterminal, [payload_bytes(2, bad_signature)]), "REPLAY_BLS_VERIFY")
    replay("canonical-outer-future-qc1", file_with(inputs[:3], [payload_bytes(2, qcs["view3-a"])]), "REPLAY_FUTURE_QC1")
    replay("canonical-outer-same-id-new-proof", file_with(preterminal, [payload_bytes(2, qcs["view1-a-alternate-proof"])]), "REPLAY_NO_ADVANCE")
    replay("canonical-outer-single-conflict-not-kind3", file_with(preterminal, [payload_bytes(2, qcs["view1-b"])]), "REPLAY_CONFLICT_REQUIRED")
    replay("canonical-outer-conflict-without-stored-qc", file_with(inputs[:1], [payload_bytes(3, qcs["view1-a"], qcs["view1-b"])]), "REPLAY_CONFLICT_ORDER")
    replay("canonical-outer-conflict-first-proof-not-stored", file_with(preterminal, [payload_bytes(3, qcs["view1-a-alternate-proof"], qcs["view1-b"])]), "REPLAY_CONFLICT_STORED")
    replay("canonical-outer-conflict-mismatched-view", file_with(preterminal, [payload_bytes(3, qcs["view1-a"], qcs["view0-a"])]), "REPLAY_CONFLICT_VIEW")
    replay("canonical-outer-conflict-same-prepare-id", file_with(preterminal, [payload_bytes(3, qcs["view1-a"], qcs["view1-a-alternate-proof"])]), "REPLAY_CONFLICT_SAME")
    replay("canonical-outer-record-after-terminal", file_with(inputs, [payload_bytes(1, tcs[2])]), "REPLAY_TERMINAL")
    max_shaped_qc1 = qcs["view1-a"] + bytes(876 - len(qcs["view1-a"]))
    maximum_payload = payload_bytes(3, max_shaped_qc1, max_shaped_qc1)
    assert len(maximum_payload) == 1771
    replay("maximum-payload1771-trailing-qc1", file_with([], [maximum_payload]), "REPLAY_QC1_TRAILING")
    assert len(observe_cases) == 8 and len(replay_cases) == 13
    fact_count = 1 + 2 + len(observe_cases) + len(replay_cases)
    assert fact_count == 24
    return {
        "format": "superfast.f1-f7.consensus-proof-image-vectors.v1", "version": "0.1.0",
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "sourceInputs": [binding(ROOT / path) for path in SOURCE_PATHS],
        "scope": {**previous["scope"], "blockValidated": False, "protocolLockImplemented": False},
        "bootstraps": [{"id": "base", "bootstrap": bootstrap, "expected": {
            "ok": True, "errorCode": None, "canonicalHex": canonical.hex(),
            "bootstrapIDHex": sha(canonical).hex(),
            "journalIDPreimageHex": (b"SFCPJID1" + struct.pack("<HH", 1, 1) + sha(canonical)).hex(),
            "journalIDHex": journal_id(bootstrap, old).hex(),
            "headerHex": header_bytes(bootstrap, old).hex(), "state": initial_image(bootstrap, old),
        }}],
        "histories": [{"id": "tc-and-qc1-then-terminal-conflict", "bootstrapID": "base",
                       "steps": steps, "logHex": complete_log.hex(), "expectedState": final_image},
                      {"id": "archived-lower-view-conflict-preserves-highest", "bootstrapID": "base",
                       "steps": older_steps, "logHex": older_log.hex(), "expectedState": older_final}],
        "observeCases": observe_cases, "replayCases": replay_cases,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--library-root", required=True)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    if not args.generate:
        raise SystemExit("This single-generation composition tool requires --generate; old suites are never run.")
    output = Path(args.output)
    if not output.is_absolute():
        output = ROOT / output
    assert not CORPUS.exists() and not output.exists(), "WX generation must not overwrite prior facts"
    assert sha((ROOT / CONTRACT).read_bytes()).hex() == CONTRACT_SHA256, "contract changed before generation"
    library = Path(args.library_root).resolve()
    sys.path.insert(0, str(library))
    import py_ecc
    from py_ecc.bls import G2ProofOfPossession as bls
    assert importlib.metadata.version("py-ecc") == "8.0.0"
    assert Path(py_ecc.__file__).resolve().is_relative_to(library)
    assert bls.DST == b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    assert bls.POP_TAG == b"BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    doc = build(old_helpers(), bls)
    with CORPUS.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(doc, stream, indent=2); stream.write("\n")
    provider_paths = [Path(py_ecc.__file__), library / "py_ecc/bls/ciphersuites.py",
                      library / "py_ecc/bls/hash_to_curve.py", library / "py_ecc/bls/point_compression.py"]
    report = {
        "result": "passed", "command": sys.argv, "executable": sys.executable,
        "runtime": sys.version, "provider": "py-ecc==8.0.0", "facts": 24,
        "bootstrapCases": 1, "histories": 2, "historySteps": 10, "observeRefusals": 8, "replayRefusals": 13,
        "newPrepareMessagesSigned": 5, "newPublicTestSignatures": 11, "newQC1Aggregates": 6,
        "newTCSignatures": 0, "oldTCBytesReused": 3, "givenBootstrapPoPsChecked": 4,
        "maximumPayloadBytesFact": 1771,
        "oldSuitesExecuted": False, "newGoReadOrExecuted": False,
        "sourceBindings": [binding(Path(__file__)), binding(CORPUS), *doc["sourceInputs"]],
        "providerBindings": [{"path": str(path), "bytes": path.stat().st_size,
                              "sha256": sha(path.read_bytes()).hex()} for path in provider_paths],
        "notRun": ["Go/native consumer", "old crypto/model suites", "trusted historical membership",
                   "unique effective stake ownership", "block/parent/execution validation",
                   "protocol lock/Safe1", "local EXIT/vote signing intent", "whole consensus/finality",
                   "anti-rollback/global fencing/known HALT", "all I/O cuts/race", "physical power failure",
                   "real network", "Android/iOS", "wallet or real funds", "professional review"],
    }
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, indent=2); stream.write("\n")
    print(json.dumps({"result": "passed", "facts": 24, "histories": 2, "historySteps": 10,
                      "observeRefusals": 8, "replayRefusals": 13}))


if __name__ == "__main__":
    main()
