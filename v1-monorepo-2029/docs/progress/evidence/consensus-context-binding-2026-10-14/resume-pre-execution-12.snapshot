"""Independent complete context-binding facts; generation is owned by root.

Reads the old fixed context/ID inputs and written layouts only. No old suite,
new Go binding implementation, node, signature or certificate is executed.
SHA256 is the existing proposition-ID algorithm, not a new crypto provider.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("context-binding-v0.1.json")
OLD_CONTEXTS = Path(__file__).with_name("context-v0.1.json")
OLD_IDS = Path(__file__).with_name("context-ids-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/consensus-context-binding.md"
FIELDS = (("networkID", 11, 32), ("chainIDLE", 43, 32), ("genesisHash", 75, 32),
          ("height", 107, 8), ("rulesDigest", 115, 32), ("setDigest", 147, 32), ("parentHash", 179, 32))
PURPOSE = {"prepare": 1, "commit": 2, "exit": 3}
SIZE = {"prepare": 251, "commit": 283, "exit": 219}
SCOPE = {"candidateOnly": True, "authority": "none", "contextAuthenticated": False,
         "membershipVerified": False, "signatureVerified": False, "quorumVerified": False,
         "finalityVerified": False, "fundsAuthorized": False, "votingAuthorized": False}


class Refusal(Exception):
    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


def sha(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def decode(raw: bytes, operation: str) -> dict:
    prefix = operation.upper() + "_"
    if len(raw) > 283:
        raise Refusal(prefix + "LIMIT_INPUT")
    if len(raw) < 11:
        raise Refusal(prefix + "TRUNCATED")
    if raw[:8] != b"SFCPRE01":
        raise Refusal(prefix + "DOMAIN")
    if int.from_bytes(raw[8:10], "little") != 1:
        raise Refusal(prefix + "VERSION")
    if raw[10] != PURPOSE[operation]:
        raise Refusal(prefix + "PURPOSE")
    if len(raw) < SIZE[operation]:
        raise Refusal(prefix + "TRUNCATED")
    if len(raw) > SIZE[operation]:
        raise Refusal(prefix + "TRAILING")
    context = {key: str(int.from_bytes(raw[offset:offset + width], "little")) if key == "height"
               else raw[offset:offset + width].hex() for key, offset, width in FIELDS}
    result = {"version": 1, "context": context}
    if operation == "exit":
        result["targetView"] = str(int.from_bytes(raw[211:219], "little"))
    else:
        result["view"] = str(int.from_bytes(raw[211:219], "little"))
        result["blockHash"] = raw[219:251].hex()
        if operation == "commit":
            result["prepareID"] = raw[251:283].hex()
    return result


def evaluate(case: dict) -> dict:
    operation, expected_context = case["operation"], case["expectedContext"]
    raw = bytes.fromhex(case["valueHex"])
    try:
        value = decode(raw, operation)
        if operation == "commit":
            prepare_raw = bytes.fromhex(case["prepareHex"])
            prepare = decode(prepare_raw, "prepare")
            if value["context"] != expected_context or prepare["context"] != expected_context:
                raise Refusal("EXPECTED_CONTEXT")
            if value["context"] != prepare["context"]:
                raise Refusal("LINK_CONTEXT")
            if value["view"] != prepare["view"]:
                raise Refusal("LINK_VIEW")
            if value["blockHash"] != prepare["blockHash"]:
                raise Refusal("LINK_BLOCK")
            if value["prepareID"] != sha(prepare_raw):
                raise Refusal("LINK_PREPARE_ID")
        elif value["context"] != expected_context:
            raise Refusal("EXPECTED_CONTEXT")
        projection = {"valueHex": raw.hex(), "value": value, "propositionID": sha(raw),
                      "meaning": "unverified_" + operation + "_context_binding", "trust": "unverified_given_context"}
        if operation == "commit":
            projection.update(prepareHex=prepare_raw.hex(), prepare=prepare,
                              preparePropositionID=sha(prepare_raw))
        return {"ok": True, "errorCode": None, "projection": projection}
    except Refusal as failure:
        return {"ok": False, "errorCode": failure.code, "projection": None}


def mutate_context(raw: bytes, key: str) -> bytes:
    result = bytearray(raw)
    _, offset, width = next(field for field in FIELDS if field[0] == key)
    # chainID's top bit is deliberately separate from a low-bit mutation.
    if key == "chainIDLE":
        result[offset + width - 1] ^= 0x80
    else:
        result[offset] ^= 1
    return bytes(result)


def build_cases() -> list[dict]:
    contexts = json.loads(OLD_CONTEXTS.read_text(encoding="utf-8"))
    ids = json.loads(OLD_IDS.read_text(encoding="utf-8"))
    vectors = {row["id"]: row for row in contexts["vectors"]}
    links = {row["id"]: row for row in ids["commitLinks"]}
    prepare = bytes.fromhex(vectors["prepare-distinct"]["hex"])
    commit = bytes.fromhex(links["linked-prepare-distinct"]["commitHex"])
    exiting = bytes.fromhex(vectors["exit-distinct"]["hex"])
    expected_context = deepcopy(vectors["prepare-distinct"]["context"])
    values = {"prepare": prepare, "commit": commit, "exit": exiting}
    cases = []

    def add(cid: str, operation: str, value: bytes, given=None, linked=prepare) -> None:
        case = {"id": cid, "operation": operation, "expectedContext": deepcopy(expected_context if given is None else given),
                "valueHex": value.hex(), "prepareHex": linked.hex() if operation == "commit" else ""}
        case["expected"] = evaluate(case)
        cases.append(case)

    add("prepare-full-distinct-given-context", "prepare", prepare)
    add("commit-full-distinct-linked-given-context", "commit", commit)
    add("exit-full-distinct-given-context", "exit", exiting)
    zero = vectors["prepare-zero"]
    add("all-zero-syntax-given-is-not-authenticated", "prepare", bytes.fromhex(zero["hex"]), zero["context"])
    maximum = vectors["prepare-maximum"]
    add("maximum-u64-context-view-linked-commit", "commit", bytes.fromhex(links["linked-prepare-maximum"]["commitHex"]),
        maximum["context"], bytes.fromhex(maximum["hex"]))
    for operation, value in values.items():
        for key, _, _ in FIELDS:
            given = decode(mutate_context(prepare, key), "prepare")["context"]
            add(operation + "-given-mismatch-" + key, operation, value, given)
    for key, _, _ in FIELDS:
        add("commit-prepare-context-only-mismatch-" + key, "commit", commit, linked=mutate_context(prepare, key))
    wrong_view = bytearray(commit); wrong_view[211] ^= 1
    wrong_block = bytearray(commit); wrong_block[219] ^= 1
    wrong_id = bytearray(commit); wrong_id[251] ^= 1
    wrong_phase_id = bytearray(commit); wrong_phase_id[251:283] = hashlib.sha256(exiting).digest()
    add("commit-link-view-mismatch", "commit", bytes(wrong_view))
    add("commit-link-block-mismatch", "commit", bytes(wrong_block))
    add("commit-link-prepare-id-mismatch", "commit", bytes(wrong_id))
    add("commit-link-exit-id-is-not-prepare-id", "commit", bytes(wrong_phase_id))
    for operation, value in values.items():
        variants = {"short-header": value[:10], "wrong-domain": b"X" + value[1:],
                    "unknown-version": value[:8] + b"\x02\x00" + value[10:],
                    "wrong-phase": value[:10] + bytes(((PURPOSE[operation] % 3) + 1,)) + value[11:],
                    "truncated-complete-object": value[:-1], "malformed-suffix": value + b"\x00",
                    "over-max-budget": b"\x00" * 284}
        for name, bad in variants.items():
            add(operation + "-" + name, operation, bad)
    add("priority-commit-domain-before-prepare-domain", "commit", b"X" + commit[1:], linked=b"X" + prepare[1:])
    add("priority-prepare-version-before-expected-commit-context", "commit", mutate_context(commit, "networkID"),
        linked=prepare[:8] + b"\x02\x00" + prepare[10:])
    combined = bytearray(mutate_context(commit, "networkID")); combined[211] ^= 1; combined[219] ^= 1; combined[251] ^= 1
    add("priority-whole-context-before-all-link-errors", "commit", bytes(combined))
    return cases


def anchors(cases: list[dict]) -> None:
    cases_by_id = {case["id"]: case["expected"] for case in cases}
    assert cases_by_id["prepare-full-distinct-given-context"]["projection"]["propositionID"] == "9261d550fec47e3d911cfe012a98f9f1f539a1e17b55aae1434e26956a4228a9"
    assert cases_by_id["commit-full-distinct-linked-given-context"]["projection"]["propositionID"] == "7ee1ac2484c19b77c9faaeb1670040d63e746b441b2d53d035cc041c048aba42"
    assert cases_by_id["exit-full-distinct-given-context"]["projection"]["propositionID"] == "d43e31148d0f33fb5f4a21724fd6dd28ad39316af5f1301f1c84682849ccddc0"
    assert cases_by_id["all-zero-syntax-given-is-not-authenticated"]["projection"]["propositionID"] == "250751ea681f87abb0207cb150cd8baebb3213ba076ecf3a64de19284bd64595"
    assert cases_by_id["commit-link-exit-id-is-not-prepare-id"]["errorCode"] == "LINK_PREPARE_ID"
    assert cases_by_id["commit-malformed-suffix"]["errorCode"] == "COMMIT_LIMIT_INPUT"
    assert cases_by_id["prepare-malformed-suffix"]["errorCode"] == "PREPARE_TRAILING"
    assert cases_by_id["priority-prepare-version-before-expected-commit-context"]["errorCode"] == "PREPARE_VERSION"


def binding(path: Path) -> dict:
    data = path.read_bytes()
    return {"path": str(path.resolve()), "bytes": len(data), "sha256": sha(data)}


def utc() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def write_exclusive(path: Path, value: dict) -> None:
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
        cases = build_cases(); anchors(cases)
        assert len(cases) == 61 and len(cases) <= 64
        inputs = [CONTRACT, ROOT / "docs/protocol-freeze/encoding-layouts-v1.md",
                  ROOT / "docs/protocol-freeze/consensus-identity-v1.md", OLD_CONTEXTS, OLD_IDS]
        corpus = {"format": "superfast.f1.context-binding-vectors.v1", "version": "0.1.0",
                  "sourceInputs": [binding(path) for path in inputs], "generatedAtUtc": utc(), "scope": SCOPE, "cases": cases}
        write_exclusive(CORPUS, corpus)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert corpus["format"] == "superfast.f1.context-binding-vectors.v1" and corpus["version"] == "0.1.0"
    assert corpus["scope"] == SCOPE
    for case in corpus["cases"]:
        before = deepcopy(case)
        assert evaluate(case) == case["expected"], case["id"]
        assert case == before, "input copy changed"
    anchors(corpus["cases"])
    positives = sum(case["expected"]["ok"] for case in corpus["cases"])
    result = {"format": "superfast.f1.context-binding-reference.v1", "status": "passed", "startedAtUtc": started,
              "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
              "mode": "generate-once-and-check" if args.generate else "fixed-replay",
              "counts": {"cases": len(corpus["cases"]), "completePositiveProjections": positives,
                         "refusals": len(corpus["cases"]) - positives, "literalAssertions": 8},
              "bindings": [binding(Path(__file__)), binding(CORPUS), *corpus["sourceInputs"]],
              "runtime": {"python": sys.version, "executable": sys.executable, "executableBinding": binding(Path(sys.executable))},
              "scope": {**SCOPE, "newImplementationRead": False, "oldSuitesExecuted": False,
                        "nodeOrGoExecuted": False, "realCertificateOrClockVerified": False}}
    write_exclusive(args.output.resolve(), result)
    print(json.dumps({"status": "passed", "counts": result["counts"], "corpusSha256": binding(CORPUS)["sha256"]}))


if __name__ == "__main__":
    main()
