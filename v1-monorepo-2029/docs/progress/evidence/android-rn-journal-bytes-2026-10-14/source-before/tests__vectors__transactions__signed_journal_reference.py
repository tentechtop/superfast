"""Independent signed-journal framing from immutable public signed fixtures.

No signing, curve/hash proof algorithm, old suite or new Go implementation runs.
The prior fixed JSON supplies complete envelopes, identities and account facts;
only the new local bootstrap/domain/append/file bytes are constructed here.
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

ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("signed-journal-v0.1.json")
SOURCE = Path(__file__).with_name("signed-account-execution-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/signed-account-journal-candidate.md"
NAMESPACE = "99" * 32
LIMITS = {"maxPayloadBytes": 65536, "maxRecords": 65536, "maxLogBytes": 67108864}


def digest(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()


def binding(path: Path) -> dict:
    data = path.read_bytes()
    return {"path": str(path.resolve()), "bytes": len(data), "sha256": digest(data).hex()}


def bootstrap(state: dict, namespace: str) -> bytes:
    # Existing written canonical bootstrap, reproduced directly as byte fields.
    s, p = state["scope"], state["parameters"]
    out = bytearray(b"SFACTBT1" + struct.pack("<H", 1) + bytes.fromhex(namespace))
    for key in ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex"):
        out.extend(bytes.fromhex(s[key]))
    out.extend(struct.pack("<Q", int(s["height"])))
    out.extend(bytes.fromhex(p["minimumBalanceLEHex"]))
    for key in ("maxValidSpan", "maxTxUnits", "transferUnits", "closeUnits"):
        out.extend(struct.pack("<Q", int(p[key])))
    out.extend(bytes.fromhex(p["unitPriceLEHex"]))
    out.extend(bytes.fromhex(state["feeTotalLEHex"]))
    out.extend(struct.pack("<I", len(state["accounts"])))
    for a in sorted(state["accounts"], key=lambda item: bytes.fromhex(item["addressHex"])):
        out.extend(bytes.fromhex(a["addressHex"]))
        out.extend(bytes((a["category"], a["presence"])))
        out.extend(bytes.fromhex(a["balanceLEHex"]))
        out.extend(struct.pack("<QQ", int(a["nextNonce"]), int(a["generation"])))
    assert len(out) == 310 + 70 * len(state["accounts"])
    return bytes(out)


def journal_id(base: bytes) -> tuple[bytes, bytes]:
    domain = b"SFASJID1" + struct.pack("<HH", 1, 1) + base
    assert len(domain) == 44
    return domain, digest(domain)


def header(state: dict, jid: bytes) -> bytes:
    return b"SFDLOG01" + struct.pack("<H", 1) + b"".join(bytes.fromhex(state["scope"][key])
        for key in ("networkIDHex", "chainIDLEHex", "genesisHashHex")) + jid


def payload(envelope: bytes, txid: bytes, revision: int) -> bytes:
    return b"SFASAPP1" + struct.pack("<HQ", 1, revision) + txid + struct.pack("<I", len(envelope)) + envelope


def frame(body: bytes, revision: int, previous: bytes) -> tuple[bytes, bytes]:
    core = b"SFDREC01" + struct.pack("<HQ", 1, revision) + previous + struct.pack("<I", len(body)) + body
    d = digest(core)
    return struct.pack("<I", len(core) + 32) + core + d, d


def state_view(state: dict, base: bytes, jid: bytes, namespace: str = NAMESPACE) -> dict:
    detached = deepcopy(state)
    detached["accounts"] = sorted(detached["accounts"], key=lambda account: account["addressHex"])
    return {**detached, "namespaceHex": namespace, "baseBootstrapIDHex": base.hex(),
            "journalIDHex": jid.hex(), "meaning": "development_signed_journal_state",
            "trust": "unverified_development_state", "localDurable": True,
            "finalized": False, "productionAccepted": False, "fundsAuthorized": False}


def live_view(receipt: dict, replay: bool = False) -> dict:
    fields = ("envelopeHex", "rawHex", "candidateTxIDHex", "publicKeyHex", "signingDigestHex", "scope",
              "parameters", "senderAfter", "recipientAfter", "feeDebitLEHex", "feeTotalLEHex", "revision")
    return {**{key: deepcopy(receipt[key]) for key in fields},
            "meaning": "development_signed_replay_view" if replay else "development_signed_append_receipt",
            "trust": "unverified_development_state", "localDurable": True, "cryptographicMatch": True,
            "finalized": False, "productionAccepted": False, "fundsAuthorized": False}


def base_data(state: dict, namespace: str = NAMESPACE) -> dict:
    b = bootstrap(state, namespace)
    base = digest(b)
    domain, jid = journal_id(base)
    return {"initial": deepcopy(state), "namespaceHex": namespace, "bootstrapHex": b.hex(),
            "baseBootstrapIDHex": base.hex(), "journalDomainHex": domain.hex(), "journalIDHex": jid.hex(),
            "headerHex": header(state, jid).hex(), "initialState": state_view(state, base, jid, namespace)}


def build(source: dict) -> dict:
    cases = {case["id"]: case for case in source["cases"]}
    fixtures = {fixture["id"]: fixture for fixture in source["fixtures"]}
    init = deepcopy(source["givenStates"][0])
    del init["id"]
    result = []
    for cid in ("signed-transfer-repeat-next-nonce", "close-reopen-permanent-nonce-generation"):
        old = cases[cid]
        row = {"id": cid, **base_data(old["initial"]), "steps": []}
        running = bytes.fromhex(row["headerHex"])
        previous = digest(running)
        for op in old["operations"]:
            if op["action"] != "commit" or not op["expected"]["ok"]:
                continue
            exp = op["expected"]
            receipt = exp["receipt"]
            envelope = bytes.fromhex(receipt["envelopeHex"])
            p = payload(envelope, bytes.fromhex(receipt["candidateTxIDHex"]), int(receipt["revision"]))
            f, previous = frame(p, int(receipt["revision"]), previous)
            running += f
            row["steps"].append({"fixtureID": op["fixtureID"], "envelopeHex": envelope.hex(),
                "payloadHex": p.hex(), "frameHex": f.hex(), "digestHex": previous.hex(), "fileHex": running.hex(),
                "submission": live_view(receipt), "replay": live_view(receipt, True),
                "state": state_view(exp["state"], bytes.fromhex(row["baseBootstrapIDHex"]), bytes.fromhex(row["journalIDHex"]))})
        result.append(row)
    competition = {**base_data(init), "alternatives": []}
    for fid in ("transfer-first", "transfer-alternate"):
        fx = fixtures[fid]
        projection = fx["candidateProjection"]
        state = deepcopy(init)
        accounts = {a["addressHex"]: a for a in state["accounts"]}
        for key in ("senderAfter", "recipientAfter"):
            accounts[projection[key]["addressHex"]] = deepcopy(projection[key])
        state["accounts"] = [accounts[key] for key in sorted(accounts)]
        state["feeTotalLEHex"] = projection["feeDebitLEHex"]
        state["revision"] = "1"
        receipt = {**{key: deepcopy(fx[key]) for key in ("envelopeHex", "rawHex", "candidateTxIDHex", "publicKeyHex", "signingDigestHex")},
                   **{key: deepcopy(projection[key]) for key in ("scope", "parameters", "senderAfter", "recipientAfter", "feeDebitLEHex")},
                   "feeTotalLEHex": state["feeTotalLEHex"], "revision": "1"}
        p = payload(bytes.fromhex(fx["envelopeHex"]), bytes.fromhex(fx["candidateTxIDHex"]), 1)
        f, d = frame(p, 1, digest(bytes.fromhex(competition["headerHex"])))
        competition["alternatives"].append({"fixtureID": fid, "envelopeHex": fx["envelopeHex"],
            "payloadHex": p.hex(), "frameHex": f.hex(), "digestHex": d.hex(),
            "fileHex": competition["headerHex"] + f.hex(), "submission": live_view(receipt),
            "replay": live_view(receipt, True), "state": state_view(state,
                bytes.fromhex(competition["baseBootstrapIDHex"]), bytes.fromhex(competition["journalIDHex"]))})
    bootstrap_cases = []
    variants = [("same-complete-state", deepcopy(init), NAMESPACE), ("same-state-different-order", deepcopy(init), NAMESPACE),
                ("different-namespace", deepcopy(init), "98" * 32), ("different-rules", deepcopy(init), NAMESPACE),
                ("different-retained-nonce", deepcopy(init), NAMESPACE)]
    variants[1][1]["accounts"].reverse()
    variants[3][1]["scope"]["rulesDigestHex"] = "55" * 32
    variants[4][1]["accounts"][0]["nextNonce"] = "10"
    for name, state, namespace in variants:
        row = {"id": name, **base_data(state, namespace)}
        row["equivalent"] = row["journalIDHex"] == result[0]["journalIDHex"]
        bootstrap_cases.append(row)
    return {"scenarios": result, "competition": competition, "bootstrapCases": bootstrap_cases}


def refusals(facts: dict, source: dict) -> list[dict]:
    row = facts["scenarios"][0]
    h = bytes.fromhex(row["headerHex"])
    first = row["steps"][0]
    envelope = bytes.fromhex(first["envelopeHex"])
    txid = bytes.fromhex(first["submission"]["candidateTxIDHex"])
    normal = payload(envelope, txid, 1)
    out = []

    def add(cid: str, p: bytes, code: str) -> None:
        f, _ = frame(p, 1, digest(h))
        out.append({"id": cid, "fileHex": (h + f).hex(), "errorCode": code})

    add("old-unsigned-payload-domain", b"SFACAPP1" + normal[8:], "REPLAY_FRAME")
    add("unknown-payload-version", normal[:8] + struct.pack("<H", 2) + normal[10:], "REPLAY_FRAME")
    add("short-payload-header", normal[:53], "REPLAY_FRAME")
    add("envelope-length-mismatch", normal[:50] + struct.pack("<I", 397) + envelope, "REPLAY_FRAME")
    add("extra-payload-tail", normal + b"\0", "REPLAY_FRAME")
    add("skipped-revision", payload(envelope, txid, 2), "REPLAY_REVISION")
    wrong = bytearray(txid); wrong[0] ^= 1
    add("stored-candidate-id-mismatch", payload(envelope, bytes(wrong), 1), "REPLAY_TXID")
    proof_case = next(c for c in source["cases"] if c["id"] == "proof-scalar-before-invalid-state")
    bad = bytes.fromhex(proof_case["operations"][0]["envelopeHex"])
    add("invalid-signature-in-self-consistent-outer-frame", payload(bad, txid, 1), "REPLAY_PROOF_R_RANGE")
    alt = facts["competition"]["alternatives"][1]
    first_frame, d = frame(normal, 1, digest(h))
    for cid, e, ident, code in (("duplicate-exact-envelope", envelope, txid, "REPLAY_DUPLICATE"),
                              ("same-nonce-different-valid-envelope", bytes.fromhex(alt["envelopeHex"]),
                               bytes.fromhex(alt["submission"]["candidateTxIDHex"]), "REPLAY_EXECUTION_LEDGER_PLAN_SCOPE_MISMATCH")):
        second, _ = frame(payload(e, ident, 2), 2, d)
        out.append({"id": cid, "fileHex": (h + first_frame + second).hex(), "errorCode": code})
    out.append({"id": "old-unsigned-journal-id-domain", "fileHex": header(row["initial"], bytes.fromhex(row["baseBootstrapIDHex"])).hex(), "errorCode": "LOG_HEADER"})
    complete = bytes.fromhex(row["steps"][-1]["fileHex"])
    out.append({"id": "partial-final-frame-real-file", "fileHex": complete[:-1].hex(), "errorCode": "LOG_CORRUPT"})
    return out


def utc() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def exclusive(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    started, clock = utc(), time.perf_counter_ns()
    source = json.loads(SOURCE.read_text(encoding="utf-8"))
    assert source["publicTestDataOnly"] and not source["productionSigner"] and not source["fundsAuthorized"]
    facts = build(source)
    facts["replayCases"] = refusals(facts, source)
    if args.generate:
        corpus = {"format": "superfast.f3.signed-journal-vectors.v1", "version": "0.1.0", "generatedAtUtc": utc(),
                  "publicTestDataOnly": True, "limits": LIMITS, "sourceInputs": [binding(CONTRACT), binding(SOURCE)], **facts}
        exclusive(CORPUS, corpus)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert all(corpus[key] == value for key, value in facts.items())
    assert corpus["publicTestDataOnly"] is True
    for recorded in corpus["sourceInputs"]:
        assert binding(Path(recorded["path"])) == recorded
    sender = corpus["scenarios"][0]["steps"][0]["submission"]["senderAfter"]
    assert sender["balanceLEHex"] == "1a03" + "00" * 30 and sender["nextNonce"] == "8"
    closed = corpus["scenarios"][1]["steps"][0]["submission"]["senderAfter"]
    assert closed["presence"] == 2 and closed["generation"] == "3" and closed["nextNonce"] == "8"
    assert corpus["scenarios"][1]["steps"][-1]["state"]["feeTotalLEHex"] == "16" + "00" * 31
    assert corpus["scenarios"][0]["baseBootstrapIDHex"] != corpus["scenarios"][0]["journalIDHex"]
    report = {"format": "superfast.f3.signed-journal-reference.v1", "status": "passed", "startedAtUtc": started,
              "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
              "mode": "generate-once-and-check" if args.generate else "fixed-replay",
              "counts": {"scenarios": 2, "signedStateFacts": 7, "bootstrapFacts": 5, "replayRefusals": 12, "literalAssertions": 4},
              "bindings": [binding(Path(__file__)), binding(CORPUS), *corpus["sourceInputs"]],
              "runtime": {"python": sys.version, "executable": sys.executable, "executableBinding": binding(Path(sys.executable))},
              "scope": {"newGoSourceRead": False, "oldSuitesExecuted": False, "cryptoAlgorithmsExecuted": False,
                        "signingPerformed": False, "productionSigner": False, "realFilesExercised": False,
                        "trustedAccountHistory": False, "fundsAuthorized": False, "finalized": False}}
    exclusive(args.output.resolve(), report)
    print(json.dumps({"status": "passed", "counts": report["counts"], "corpusSha256": binding(CORPUS)["sha256"]}))


if __name__ == "__main__":
    main()
