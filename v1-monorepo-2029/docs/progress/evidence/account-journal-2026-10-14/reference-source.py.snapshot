"""Independent public local account-journal bytes and state facts.

Uses the prior frozen Python account Plan model on new given-state transitions.
Never reads new Go journal source or compares to Go output during generation.
No signature, real account state, node, consensus or funds authority is supplied.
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
import account_ledger_reference as ledger

ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("account-journal-v0.1.json")
OLD_CORPUS = Path(__file__).with_name("account-ledger-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/account-journal-candidate.md"
NAMESPACE = "77" * 32
LIMITS = {"maxPayloadBytes": 65536, "maxRecords": 65536, "maxLogBytes": 67108864}


def h256(b: bytes) -> bytes:
    return hashlib.sha256(b).digest()


def bootstrap(state: dict, namespace: str) -> bytes:
    s, p = state["scope"], state["parameters"]
    accounts = sorted(state["accounts"], key=lambda a: bytes.fromhex(a["addressHex"]))
    out = bytearray(b"SFACTBT1" + struct.pack("<H", 1) + bytes.fromhex(namespace))
    for key in ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex"):
        out.extend(bytes.fromhex(s[key]))
    out.extend(struct.pack("<Q", int(s["height"])))
    out.extend(bytes.fromhex(p["minimumBalanceLEHex"]))
    for key in ("maxValidSpan", "maxTxUnits", "transferUnits", "closeUnits"):
        out.extend(struct.pack("<Q", int(p[key])))
    out.extend(bytes.fromhex(p["unitPriceLEHex"]))
    out.extend(bytes.fromhex(state["feeTotalLEHex"]))
    out.extend(struct.pack("<I", len(accounts)))
    for a in accounts:
        out.extend(bytes.fromhex(a["addressHex"]))
        out.extend(bytes((a["category"], a["presence"])))
        out.extend(bytes.fromhex(a["balanceLEHex"]))
        out.extend(struct.pack("<QQ", int(a["nextNonce"]), int(a["generation"])))
    assert len(out) == 310 + 70 * len(accounts)
    return bytes(out)


def header(state: dict, bootstrap_id: bytes) -> bytes:
    s = state["scope"]
    return (b"SFDLOG01" + struct.pack("<H", 1) + b"".join(bytes.fromhex(s[k])
            for k in ("networkIDHex", "chainIDLEHex", "genesisHashHex")) + bootstrap_id)


def payload(raw: bytes, revision: int) -> bytes:
    return b"SFACAPP1" + struct.pack("<HQI", 1, revision, len(raw)) + raw


def frame(p: bytes, sequence: int, previous: bytes) -> tuple[bytes, bytes]:
    body = b"SFDREC01" + struct.pack("<HQ", 1, sequence) + previous + struct.pack("<I", len(p)) + p
    digest = h256(body)
    return struct.pack("<I", len(body) + 32) + body + digest, digest


def initial() -> dict:
    # Read a fixed previous given, not the old generator or old test suite.
    old = json.loads(OLD_CORPUS.read_text(encoding="utf-8"))
    return deepcopy(old["cases"][0]["initial"])


def commit(state: dict, raw: bytes) -> tuple[dict, dict]:
    updated, handles = deepcopy(state), {}
    ledger.apply(updated, handles, {"action": "prepare", "handle": "new", "rawHex": raw.hex()})
    projection = handles["new"]["projection"]
    ledger.apply(updated, handles, {"action": "commit", "handle": "new", "rawHex": raw.hex()})
    return updated, projection


def state_view(state: dict, bid: bytes) -> dict:
    return {**deepcopy(state), "accounts": sorted(deepcopy(state["accounts"]), key=lambda a: a["addressHex"]),
            "namespaceHex": NAMESPACE, "bootstrapIDHex": bid.hex(),
            "meaning": "development_journal_state", "trust": "unverified_development_state",
            "localDurable": True, "signatureVerified": False, "finalized": False, "fundsAuthorized": False}


def receipt_view(raw: bytes, state: dict, projection: dict, replay: bool = False) -> dict:
    return {"rawHex": raw.hex(), "rawIDHex": h256(raw).hex(), "revision": state["revision"],
            "senderAfter": deepcopy(projection["senderAfter"]), "recipientAfter": deepcopy(projection["recipientAfter"]),
            "feeDebitLEHex": projection["feeDebitLEHex"], "feeTotalLEHex": state["feeTotalLEHex"],
            "meaning": "development_replay_view" if replay else "development_append_receipt",
            "trust": "unverified_development_state", "localDurable": True,
            "signatureVerified": False, "finalized": False, "fundsAuthorized": False}


def scenarios() -> list[dict]:
    out = []
    for name in ("three-distinct-account-transfers", "close-reopen-permanent-sequences"):
        state = initial()
        b = bootstrap(state, NAMESPACE)
        bid = h256(b)
        h = header(state, bid)
        previous, log = h256(h), bytearray(h)
        steps = []
        for index in range(3):
            if name == "three-distinct-account-transfers":
                args = [("aa" * 20, "bb" * 20, 0, 200), ("bb" * 20, "cc" * 20, 0, 300),
                        ("cc" * 20, "aa" * 20, 0, 100)][index]
            else:
                args = [("aa" * 20, "bb" * 20, 1, 0), ("bb" * 20, "aa" * 20, 0, 200),
                        ("aa" * 20, "bb" * 20, 0, 94)][index]
            raw = bytes.fromhex(ledger.statement(state, sender=args[0], recipient=args[1], kind=args[2], amount=args[3]))
            state, projection = commit(state, raw)
            p = payload(raw, int(state["revision"]))
            f, previous = frame(p, index + 1, previous)
            log.extend(f)
            steps.append({"rawHex": raw.hex(), "payloadHex": p.hex(), "frameHex": f.hex(),
                          "digestHex": previous.hex(), "fileHex": log.hex(),
                          "submission": receipt_view(raw, state, projection),
                          "replay": receipt_view(raw, state, projection, True), "state": state_view(state, bid)})
        out.append({"id": name, "namespaceHex": NAMESPACE, "initial": initial(), "bootstrapHex": b.hex(),
                    "bootstrapIDHex": bid.hex(), "headerHex": h.hex(), "initialState": state_view(initial(), bid),
                    "steps": steps})
    return out


def bootstrap_cases() -> list[dict]:
    base = initial()
    result = []

    def add(name: str, state: dict, namespace: str = NAMESPACE) -> None:
        b = bootstrap(state, namespace)
        bid = h256(b)
        result.append({"id": name, "initial": state, "namespaceHex": namespace,
                       "bootstrapHex": b.hex(), "bootstrapIDHex": bid.hex(),
                       "headerHex": header(state, bid).hex(),
                       "equivalent": b == bootstrap(base, NAMESPACE)})

    add("base", deepcopy(base))
    reverse = deepcopy(base)
    reverse["accounts"].reverse()
    add("same-complete-state-different-order", reverse)
    add("namespace", deepcopy(base), "78" * 32)
    for key in ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex", "height"):
        s = deepcopy(base)
        s["scope"][key] = "101" if key == "height" else "55" * 32
        add("scope-" + key, s)
    for key in ("minimumBalanceLEHex", "maxValidSpan", "maxTxUnits", "transferUnits", "closeUnits", "unitPriceLEHex"):
        s = deepcopy(base)
        s["parameters"][key] = ledger.ref.le256(101) if key == "minimumBalanceLEHex" else (
            ledger.ref.le256(3) if key == "unitPriceLEHex" else str(int(s["parameters"][key]) + 1))
        add("parameter-" + key, s)
    s = deepcopy(base)
    s["feeTotalLEHex"] = ledger.ref.le256(1)
    add("fee-total", s)
    for key in ("addressHex", "balanceLEHex", "nextNonce", "generation"):
        s = deepcopy(base)
        s["accounts"][0][key] = ("a9" * 20 if key == "addressHex" else ledger.ref.le256(1001)
                                   if key == "balanceLEHex" else str(int(s["accounts"][0][key]) + 1))
        add("account-" + key, s)
    s = deepcopy(base)
    s["accounts"][0]["presence"] = 2
    s["accounts"][0]["balanceLEHex"] = ledger.ref.le256(0)
    add("account-closed-presence", s)
    s = deepcopy(base)
    s["accounts"].append(ledger.ref.account("cc" * 20, 0, 0))
    add("explicit-never-record-differs-from-absence", s)
    return result


def replay_cases(rows: list[dict]) -> list[dict]:
    scenario = rows[0]
    h = bytes.fromhex(scenario["headerHex"])
    raw = bytes.fromhex(scenario["steps"][0]["rawHex"])
    previous = h256(h)
    result = []

    def add(name: str, body: bytes, code: str) -> None:
        f, _ = frame(body, 1, previous)
        result.append({"id": name, "fileHex": (h + f).hex(), "errorCode": code})

    normal = payload(raw, 1)
    add("payload-wrong-domain", b"X" + normal[1:], "REPLAY_FRAME")
    add("payload-unknown-version", normal[:8] + struct.pack("<H", 2) + normal[10:], "REPLAY_FRAME")
    add("payload-short-header", normal[:21], "REPLAY_FRAME")
    add("payload-declared-length-mismatch", normal[:18] + struct.pack("<I", len(raw) - 1) + raw, "REPLAY_FRAME")
    add("payload-extra-trailing-byte", normal + b"\0", "REPLAY_FRAME")
    add("payload-zero-revision", payload(raw, 0), "REPLAY_REVISION")
    add("payload-skipped-revision", payload(raw, 2), "REPLAY_REVISION")
    add("payload-full-bad-raw", payload(b"X" + raw[1:], 1), "REPLAY_FRAME")
    invalid = bytearray(raw)
    invalid[169:177] = struct.pack("<Q", 8)
    add("payload-old-given-nonce-mismatch", payload(bytes(invalid), 1), "REPLAY_LEDGER_PLAN_SCOPE_MISMATCH")
    first, digest = frame(normal, 1, previous)
    second, _ = frame(payload(raw, 2), 2, digest)
    result.append({"id": "payload-duplicate-full-raw", "fileHex": (h + first + second).hex(),
                   "errorCode": "REPLAY_DUPLICATE"})
    result.append({"id": "actual-file-missing-header", "fileHex": "", "errorCode": "LOG_HEADER"})
    complete = bytes.fromhex(scenario["steps"][-1]["fileHex"])
    result.append({"id": "actual-file-partial-final-frame", "fileHex": complete[:-1].hex(), "errorCode": "LOG_CORRUPT"})
    result.append({"id": "actual-file-extra-bad-tail", "fileHex": (complete + b"\0").hex(), "errorCode": "LOG_CORRUPT"})
    changed = bytearray(complete)
    changed[-1] ^= 1
    result.append({"id": "actual-file-final-frame-hash-corrupt", "fileHex": changed.hex(), "errorCode": "LOG_CORRUPT"})
    return result


def competition() -> dict:
    s = initial()
    b = bootstrap(s, NAMESPACE)
    bid = h256(b)
    h = header(s, bid)
    alternatives = []
    for value in (200, 201):
        raw = bytes.fromhex(ledger.statement(s, amount=value))
        next_state, projection = commit(s, raw)
        p = payload(raw, 1)
        f, digest = frame(p, 1, h256(h))
        alternatives.append({"rawHex": raw.hex(), "payloadHex": p.hex(), "frameHex": f.hex(),
                             "digestHex": digest.hex(), "fileHex": (h + f).hex(),
                             "submission": receipt_view(raw, next_state, projection),
                             "replay": receipt_view(raw, next_state, projection, True),
                             "state": state_view(next_state, bid)})
    return {"initial": s, "namespaceHex": NAMESPACE, "bootstrapHex": b.hex(), "bootstrapIDHex": bid.hex(),
            "headerHex": h.hex(), "alternatives": alternatives}


def binding(path: Path) -> dict:
    data = path.read_bytes()
    return {"path": str(path.resolve()), "bytes": len(data), "sha256": h256(data).hex()}


def utc() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def exclusive(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8", newline="\n") as stream:
        stream.write(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    started, clock = utc(), time.perf_counter_ns()
    if args.generate:
        rows = scenarios()
        fixed = {"format": "superfast.f3.account-journal-vectors.v1", "version": "0.1.0",
                 "generatedAtUtc": utc(), "candidateOnly": True, "limits": LIMITS,
                 "sourceInputs": [binding(CONTRACT), binding(OLD_CORPUS), binding(Path(ledger.__file__)),
                                  binding(Path(ledger.ref.__file__))], "scenarios": rows,
                 "bootstrapCases": bootstrap_cases(), "replayCases": replay_cases(rows), "competition": competition()}
        exclusive(CORPUS, fixed)
    else:
        fixed = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert fixed["format"] == "superfast.f3.account-journal-vectors.v1"
    assert fixed["candidateOnly"] is True
    for source in fixed["sourceInputs"]:
        assert binding(Path(source["path"])) == source
    assert fixed["scenarios"] == scenarios()
    assert fixed["bootstrapCases"] == bootstrap_cases()
    assert fixed["replayCases"] == replay_cases(fixed["scenarios"])
    assert fixed["competition"] == competition()
    first, second = fixed["scenarios"]
    assert first["steps"][0]["state"]["accounts"][0]["balanceLEHex"] == "1a03" + "00" * 30
    assert first["steps"][-1]["state"]["feeTotalLEHex"] == "12" + "00" * 31
    assert second["steps"][0]["state"]["accounts"][0]["nextNonce"] == "8"
    assert second["steps"][0]["state"]["accounts"][0]["generation"] == "3"
    assert second["steps"][-1]["state"]["accounts"][0]["balanceLEHex"] == "64" + "00" * 31
    report = {"format": "superfast.f3.account-journal-reference.v1", "status": "passed",
              "startedAtUtc": started, "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
              "mode": "generate-once-and-check" if args.generate else "fixed-replay",
              "counts": {"scenarios": len(fixed["scenarios"]), "acceptedRawFacts": 8, "literalAnchors": 5,
                         "bootstrapFacts": len(fixed["bootstrapCases"]), "replayRefusals": len(fixed["replayCases"])},
              "bindings": [binding(Path(__file__)), binding(CORPUS), *fixed["sourceInputs"]],
              "runtime": {"python": sys.version, "executable": sys.executable, "executableBinding": binding(Path(sys.executable))},
              "scope": {"newGoSourceRead": False, "oldSuitesReplayed": False, "realFileIO": False,
                        "signatureVerified": False, "finalized": False, "fundsAuthorized": False}}
    exclusive(args.output.resolve(), report)
    print(json.dumps({"status": "passed", "counts": report["counts"], "corpusSha256": binding(CORPUS)["sha256"]}))


if __name__ == "__main__":
    main()
