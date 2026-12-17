"""Independent PUBLIC_TEST signed-envelope/development-state combination facts.

Only public scalars 1/2, written contracts and existing Python math are used.
Old corpus generation/replay functions and all Go implementations are unread.
This is not a signer API, ledger authority, production receipt or funds permit.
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

sys.dont_write_bytecode = True
import account_proof_reference as proof
import account_plan_reference as plan

ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("signed-account-execution-v0.1.json")
CONTRACTS = [ROOT / "docs/protocol-freeze" / name for name in (
    "signed-account-execution-candidate.md", "account-proof-candidate.md",
    "account-plan-candidate.md", "account-ledger-candidate.md",
    "account-wire-candidate.md")]
FORMAT = "superfast.f3.signed-account-execution-vectors.v1"
SCOPE_FIELDS = ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex")
PUBLIC_ADDRESS_1 = proof.ANCHORS["scalar1AddressHex"]
PUBLIC_ADDRESS_2 = proof.ANCHORS["scalar2AddressHex"]


class Refusal(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def utc():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def binding(path):
    data = Path(path).read_bytes()
    return {"path": str(Path(path).resolve()), "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest()}


def write_exclusive(path, data):
    path = Path(path).resolve()
    assert path.parent.is_dir() and not path.exists()
    with path.open("xb") as stream:
        stream.write(data)


def write_json(path, value):
    write_exclusive(path, (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode())


def initial():
    accounts = [plan.account(PUBLIC_ADDRESS_1, 1, 1000, 7, 2),
                plan.account(PUBLIC_ADDRESS_2, 1, 1000, 9, 4)]
    return {"scope": {"networkIDHex": "11" * 32, "chainIDLEHex": "22" * 32,
                      "genesisHashHex": "33" * 32, "rulesDigestHex": "44" * 32,
                      "height": "100"},
            "parameters": {"minimumBalanceLEHex": plan.le256(100), "maxValidSpan": "20",
                           "maxTxUnits": "50", "transferUnits": "3", "closeUnits": "5",
                           "unitPriceLEHex": plan.le256(2)},
            "accounts": sorted(accounts, key=lambda a: a["addressHex"]),
            "feeTotalLEHex": plan.le256(0), "revision": "0"}


def given_plan(raw, state):
    intent = plan.decode(raw)
    accounts = {a["addressHex"]: a for a in state["accounts"]}
    return plan.plan({"rawHex": raw.hex(), "scope": state["scope"],
                      "parameters": state["parameters"],
                      "sender": accounts.get(intent["senderHex"], plan.account(intent["senderHex"], 0, 0)),
                      "recipient": accounts.get(intent["recipientHex"], plan.account(intent["recipientHex"], 0, 0))})


def fields(scalar, nonce, generation, kind=0, amount=200):
    scope = initial()["scope"]
    return {"version": 1, "kind": kind, **{key: scope[key] for key in SCOPE_FIELDS},
            "senderHex": PUBLIC_ADDRESS_1 if scalar == 1 else PUBLIC_ADDRESS_2,
            "generation": str(generation), "nonce": str(nonce),
            "validFromHeight": "90", "validThroughHeight": "110",
            "maxFeeLEHex": plan.le256(6 if kind == 0 else 10),
            "resourceLimit": "20", "maxUnitFeeLEHex": plan.le256(5),
            "recipientHex": PUBLIC_ADDRESS_2 if scalar == 1 else PUBLIC_ADDRESS_1,
            "amountLEHex": plan.le256(amount if kind == 0 else 0)}


def signed_fixture(cid, scalar, declaration, secp):
    assert scalar in (1, 2), "PUBLIC_TEST_SCALAR_ONLY"
    raw = proof.encode_intent(declaration)
    v, r, s = secp.ecdsa_raw_sign(proof.signing_digest(raw), scalar.to_bytes(32, "big"))
    assert v in (27, 28) and 0 < r < proof.N and 0 < s <= proof.N // 2
    signature = r.to_bytes(32, "big") + s.to_bytes(32, "big") + bytes([v - 27])
    envelope = proof.make_envelope(raw, signature)
    match = proof.verify_envelope(envelope, 398, secp)
    assert match["fields"] == declaration
    return {"id": cid, "publicTestDataOnly": True, "publicTestScalar": str(scalar),
            "envelopeHex": envelope.hex(), **match}


def publish_projection(state, projection):
    total = plan.amount(state["feeTotalLEHex"]) + plan.amount(projection["feeDebitLEHex"])
    if total > plan.U256:
        raise Refusal("LEDGER_FEE_TOTAL_OVERFLOW")
    if int(state["revision"]) == plan.U64:
        raise Refusal("LEDGER_REVISION_EXHAUSTED")
    before_sum = sum(plan.amount(a["balanceLEHex"]) for a in state["accounts"])
    updated = {a["addressHex"]: deepcopy(a) for a in state["accounts"]}
    for key in ("senderAfter", "recipientAfter"):
        updated[projection[key]["addressHex"]] = deepcopy(projection[key])
    accounts = [updated[key] for key in sorted(updated)]
    after_sum = sum(plan.amount(a["balanceLEHex"]) for a in accounts)
    assert before_sum == after_sum + plan.amount(projection["feeDebitLEHex"])
    # The whole replacement is built before this test-model publication.
    next_state = {"scope": deepcopy(state["scope"]), "parameters": deepcopy(state["parameters"]),
                  "accounts": accounts, "feeTotalLEHex": plan.le256(total),
                  "revision": str(int(state["revision"]) + 1)}
    state.clear()
    state.update(next_state)


def public_snapshot(handle):
    m = handle["match"]
    return {"envelopeHex": handle["envelopeHex"], "rawHex": m["rawHex"],
            "candidateTxIDHex": m["candidateTxIDHex"], "publicKeyHex": m["publicKeyHex"],
            "signingDigestHex": m["signingDigestHex"], "projection": deepcopy(handle["projection"]),
            "cryptographicMatch": True}


def public_receipt(handle, state, projection):
    m = handle["match"]
    return {"envelopeHex": handle["envelopeHex"], "rawHex": m["rawHex"],
            "candidateTxIDHex": m["candidateTxIDHex"], "publicKeyHex": m["publicKeyHex"],
            "signingDigestHex": m["signingDigestHex"],
            "scope": deepcopy(projection["scope"]), "parameters": deepcopy(projection["parameters"]),
            "senderAfter": deepcopy(projection["senderAfter"]),
            "recipientAfter": deepcopy(projection["recipientAfter"]),
            "feeDebitLEHex": projection["feeDebitLEHex"], "feeTotalLEHex": state["feeTotalLEHex"],
            "revision": state["revision"], "cryptographicMatch": True, "localCommitted": True,
            "trust": "unverified_development_state", "durable": False, "finalized": False,
            "productionAccepted": False, "fundsAuthorized": False}


def apply(state, handles, action, secp):
    snapshot, receipt = None, None
    kind = action["action"]
    if kind == "prepare":
        try:
            match = proof.verify_envelope(bytes.fromhex(action["envelopeHex"]),
                                          action.get("maxEnvelopeBytes", 398), secp)
        except proof.Refusal as exc:
            raise Refusal("PROOF_" + exc.code) from None
        try:
            projection = given_plan(bytes.fromhex(match["rawHex"]), state)
        except plan.Refusal as exc:
            raise Refusal("LEDGER_PLAN_" + exc.code) from None
        assert action["handle"] not in handles
        handles[action["handle"]] = {"match": match, "envelopeHex": action["envelopeHex"],
                                      "projection": projection, "revision": state["revision"], "used": False}
    elif kind in ("inspect", "commit"):
        handle = handles.get(action["handle"])
        if handle is None:
            raise Refusal("HANDLE")
        if handle["used"]:
            raise Refusal("ALREADY_USED")
        if kind == "commit":
            exact = bytes.fromhex(action["envelopeHex"])
            if len(exact) > 398:
                raise Refusal("ENVELOPE_LIMIT")
            if action["envelopeHex"] != handle["envelopeHex"]:
                raise Refusal("ENVELOPE_MISMATCH")
        if handle["revision"] != state["revision"]:
            raise Refusal("LEDGER_STALE")
        if kind == "inspect":
            snapshot = public_snapshot(handle)
        else:
            try:
                projection = given_plan(bytes.fromhex(handle["match"]["rawHex"]), state)
            except plan.Refusal as exc:
                raise Refusal("LEDGER_PLAN_" + exc.code) from None
            assert projection == handle["projection"]
            publish_projection(state, projection)
            handle["used"] = True
            receipt = public_receipt(handle, state, projection)
    elif kind == "context":
        assert all(action["scope"][key] == state["scope"][key] for key in SCOPE_FIELDS[:3])
        assert int(action["scope"]["height"]) >= int(state["scope"]["height"])
        assert int(state["revision"]) < plan.U64
        state.update(scope=deepcopy(action["scope"]), parameters=deepcopy(action["parameters"]),
                     revision=str(int(state["revision"]) + 1))
    else:
        raise AssertionError("UNKNOWN_REFERENCE_ACTION")
    return snapshot, receipt


def build_scenarios(fixtures, secp):
    output = []
    fs = {f["id"]: f for f in fixtures}

    def scenario(cid, init, build):
        state, handles, ops = deepcopy(init), {}, []

        def step(kind, handle=None, fixture="transfer-first", code="OK", **extra):
            op = {"action": kind}
            if handle is not None:
                op["handle"] = handle
            if kind in ("prepare", "commit"):
                op.update(fixtureID=fixture, envelopeHex=fs[fixture]["envelopeHex"])
            op.update(extra)
            before, prior_handles = deepcopy(state), deepcopy(handles)
            try:
                snapshot, receipt = apply(state, handles, op, secp)
                actual_code = "OK"
            except Refusal as exc:
                actual_code, snapshot, receipt = exc.code, None, None
                assert state == before and handles == prior_handles, cid + ":FAILED_MUTATION"
            assert actual_code == code, cid + ":" + kind + ":" + actual_code + "!=" + code
            op["expected"] = {"ok": actual_code == "OK", "errorCode": None if actual_code == "OK" else actual_code,
                              "state": deepcopy(state), "snapshot": snapshot, "receipt": receipt}
            ops.append(op)
        build(state, step)
        output.append({"id": cid, "publicTestDataOnly": True, "initial": deepcopy(init), "operations": ops})

    def transfer(s, step):
        step("prepare", "first"); step("inspect", "first"); step("commit", "first")
        step("inspect", "first", code="ALREADY_USED")
        step("commit", "first", code="ALREADY_USED")
        step("prepare", "replay", code="LEDGER_PLAN_SCOPE_MISMATCH")
        step("prepare", "next", fixture="transfer-next")
        step("commit", "next", fixture="transfer-next")
    scenario("signed-transfer-repeat-next-nonce", initial(), transfer)

    def close(s, step):
        step("prepare", "close", fixture="close-first"); step("inspect", "close")
        step("commit", "close", fixture="close-first")
        step("prepare", "old", code="LEDGER_PLAN_SCOPE_MISMATCH")
    scenario("signed-close-full-receipt", initial(), close)

    def reopen(s, step):
        step("prepare", "old"); step("prepare", "close", fixture="close-first")
        step("commit", "close", fixture="close-first")
        step("commit", "old", code="LEDGER_STALE")
        step("prepare", "return", fixture="reopen-return")
        step("commit", "return", fixture="reopen-return")
        step("prepare", "old-generation", code="LEDGER_PLAN_SCOPE_MISMATCH")
        step("prepare", "new-generation", fixture="transfer-postreopen")
        step("commit", "new-generation", fixture="transfer-postreopen")
    scenario("close-reopen-permanent-nonce-generation", initial(), reopen)

    def competition(s, step):
        step("prepare", "a"); step("prepare", "b", fixture="transfer-alternate")
        step("commit", "a"); step("inspect", "b", code="LEDGER_STALE")
        step("commit", "b", fixture="transfer-alternate", code="LEDGER_STALE")
    scenario("signed-same-nonce-different-candidate-competition", initial(), competition)

    def replacement(s, step):
        step("prepare", "a")
        step("commit", "a", fixture="transfer-alternate", code="ENVELOPE_MISMATCH")
        raw = bytearray(bytes.fromhex(fs["transfer-first"]["envelopeHex"])); raw[-1] ^= 1
        step("commit", "a", code="ENVELOPE_MISMATCH", envelopeHex=raw.hex())
        step("commit", "a", code="ENVELOPE_LIMIT", envelopeHex=fs["transfer-first"]["envelopeHex"] + "00")
        step("inspect", "a"); step("commit", "a")
    scenario("full-envelope-replacement-never-consumes", initial(), replacement)
    scenario("zero-handles", initial(), lambda s, step: (
        step("inspect", "zero", code="HANDLE"), step("commit", "zero", code="HANDLE")))

    for field, value in (("networkIDHex", "12" * 32), ("chainIDLEHex", "23" * 32),
                         ("genesisHashHex", "34" * 32), ("rulesDigestHex", "45" * 32)):
        state = initial(); state["scope"][field] = value
        scenario("given-scope-" + field, state, lambda s, step: step("prepare", "a", code="LEDGER_PLAN_SCOPE_MISMATCH"))
    for field, value in (("nextNonce", "8"), ("generation", "3")):
        state = initial()
        next(a for a in state["accounts"] if a["addressHex"] == PUBLIC_ADDRESS_1)[field] = value
        scenario("given-sequence-" + field, state, lambda s, step: step("prepare", "a", code="LEDGER_PLAN_SCOPE_MISMATCH"))
    for height in ("89", "111"):
        state = initial(); state["scope"]["height"] = height
        scenario("given-height-" + height, state, lambda s, step: step("prepare", "a", code="LEDGER_PLAN_VALIDITY"))
    for cid, key, value, code in (
        ("minimum-retained-dust", "minimumBalanceLEHex", plan.le256(995), "SENDER_MINIMUM"),
        ("minimum-sender-insufficient", "minimumBalanceLEHex", plan.le256(1001), "SENDER_INSUFFICIENT"),
        ("unit-price", "unitPriceLEHex", plan.le256(6), "UNIT_PRICE"),
        ("fee-budget", "unitPriceLEHex", plan.le256(3), "MAX_FEE"),
        ("resource-work", "transferUnits", "21", "RESOURCE_LIMIT"),
        ("validity-span", "maxValidSpan", "19", "VALIDITY")):
        state = initial(); state["parameters"][key] = value
        scenario("given-" + cid, state, lambda s, step, code=code: step("prepare", "a", code="LEDGER_PLAN_" + code))
    for cid, address, balance, code in (
        ("sender-balance", PUBLIC_ADDRESS_1, 200, "INSUFFICIENT_BALANCE"),
        ("recipient-overflow", PUBLIC_ADDRESS_2, plan.U256, "RECIPIENT_OVERFLOW")):
        state = initial()
        next(a for a in state["accounts"] if a["addressHex"] == address)["balanceLEHex"] = plan.le256(balance)
        scenario("given-" + cid, state, lambda s, step, code=code: step("prepare", "a", code="LEDGER_PLAN_" + code))

    for presence in (0, 2):
        state = initial()
        state["accounts"] = [a for a in state["accounts"] if a["addressHex"] != PUBLIC_ADDRESS_2]
        if presence == 2:
            state["accounts"].append(plan.account(PUBLIC_ADDRESS_2, 2, 0, 9, 4))
            state["accounts"].sort(key=lambda a: a["addressHex"])
        scenario("recipient-" + ("new-public-address" if presence == 0 else "tombstone-preserves-sequence"), state,
                 lambda s, step: (step("prepare", "a"), step("commit", "a")))

    for mode in ("rules", "height", "parameters"):
        def context(s, step, mode=mode):
            step("prepare", "a")
            scope, params = deepcopy(s["scope"]), deepcopy(s["parameters"])
            if mode == "rules": scope["rulesDigestHex"] = "55" * 32
            if mode == "height": scope["height"] = "111"
            if mode == "parameters": params["minimumBalanceLEHex"] = plan.le256(900)
            step("context", scope=scope, parameters=params)
            step("commit", "a", code="LEDGER_STALE")
            code = {"rules": "SCOPE_MISMATCH", "height": "VALIDITY", "parameters": "SENDER_MINIMUM"}[mode]
            step("prepare", "fresh", code="LEDGER_PLAN_" + code)
        scenario("prepared-context-" + mode, initial(), context)

    base = bytes.fromhex(fs["transfer-first"]["envelopeHex"])
    invalid_state = initial()
    next(a for a in invalid_state["accounts"] if a["addressHex"] == PUBLIC_ADDRESS_1)["nextNonce"] = "8"
    malformed_r = base[:-65] + bytes(32) + base[-33:]
    scenario("proof-scalar-before-invalid-state", invalid_state,
             lambda s, step: step("prepare", "bad", code="PROOF_R_RANGE", envelopeHex=malformed_r.hex()))
    v, r, ss = secp.ecdsa_raw_sign(bytes.fromhex(fs["transfer-first"]["signingDigestHex"]), (2).to_bytes(32, "big"))
    foreign = base[:-65] + r.to_bytes(32, "big") + ss.to_bytes(32, "big") + bytes([v - 27])
    scenario("proof-foreign-subject-before-invalid-state", invalid_state,
             lambda s, step: step("prepare", "bad", code="PROOF_SIGNER_MISMATCH", envelopeHex=foreign.hex()))
    scenario("proof-budget-before-state", invalid_state,
             lambda s, step: step("prepare", "bad", code="PROOF_LIMIT_INPUT", maxEnvelopeBytes=397))
    scenario("proof-zero-budget-before-empty-input", initial(),
             lambda s, step: step("prepare", "bad", code="PROOF_LIMIT_CONFIG", envelopeHex="", maxEnvelopeBytes=0))
    return output


def literal_assertions(corpus):
    scenarios = {c["id"]: c for c in corpus["cases"]}
    transfer = scenarios["signed-transfer-repeat-next-nonce"]["operations"][2]["expected"]["receipt"]
    assert transfer["feeDebitLEHex"] == "06" + "00" * 31
    assert transfer["senderAfter"]["balanceLEHex"] == "1a03" + "00" * 30
    assert transfer["recipientAfter"]["balanceLEHex"] == "b004" + "00" * 30
    assert transfer["senderAfter"]["nextNonce"] == "8" and transfer["senderAfter"]["generation"] == "2"
    close = scenarios["signed-close-full-receipt"]["operations"][2]["expected"]["receipt"]
    assert close["feeDebitLEHex"] == "0a" + "00" * 31
    assert close["senderAfter"]["balanceLEHex"] == "00" * 32
    assert close["senderAfter"]["presence"] == 2 and close["senderAfter"]["generation"] == "3"
    assert close["recipientAfter"]["balanceLEHex"] == "c607" + "00" * 30
    end = scenarios["close-reopen-permanent-nonce-generation"]["operations"][-1]["expected"]["receipt"]
    assert end["senderAfter"]["balanceLEHex"] == "c2" + "00" * 31
    assert end["senderAfter"]["nextNonce"] == "9" and end["senderAfter"]["generation"] == "3"
    assert end["feeTotalLEHex"] == "16" + "00" * 31
    assert len({f["candidateTxIDHex"] for f in corpus["fixtures"]}) == 6
    return 12


def build(secp):
    proof.anchor_check(secp)  # six public literal math anchors, no old suite.
    fixtures = [signed_fixture(cid, scalar, fields(scalar, nonce, generation, kind, amount), secp)
                for cid, scalar, nonce, generation, kind, amount in (
                    ("transfer-first", 1, 7, 2, 0, 200), ("transfer-next", 1, 8, 2, 0, 200),
                    ("transfer-alternate", 1, 7, 2, 0, 201), ("close-first", 1, 7, 2, 1, 0),
                    ("reopen-return", 2, 9, 4, 0, 300), ("transfer-postreopen", 1, 8, 3, 0, 100))]
    cases = build_scenarios(fixtures, secp)
    first_after = deepcopy(cases[0]["operations"][2]["expected"]["state"])
    reopened = deepcopy(cases[2]["operations"][5]["expected"]["state"])
    given_states = [{"id": "initial-public-test", **initial()},
                    {"id": "after-first-transfer", **first_after},
                    {"id": "after-close-and-reopen", **reopened}]
    state_for = {"transfer-next": given_states[1], "transfer-postreopen": given_states[2]}
    for fixture in fixtures:
        given = state_for.get(fixture["id"], given_states[0])
        fixture["semanticallyLegalUnderGivenStateID"] = given["id"]
        fixture["candidateProjection"] = given_plan(bytes.fromhex(fixture["rawHex"]), given)
    return {"format": FORMAT, "version": "0.1.0", "publicTestDataOnly": True,
            "meaning": "public signed development execution facts; initial state is unverified",
            "productionSigner": False, "fundsAuthorized": False, "durable": False, "finalized": False,
            "fixtures": fixtures, "givenStates": given_states, "cases": cases}


def verify_fixed(corpus, secp):
    assert corpus["format"] == FORMAT and corpus["publicTestDataOnly"] is True
    proof.anchor_check(secp)
    given = {s["id"]: s for s in corpus["givenStates"]}
    for fixture in corpus["fixtures"]:
        match = proof.verify_envelope(bytes.fromhex(fixture["envelopeHex"]), 398, secp)
        assert match == {key: fixture[key] for key in match}
        assert given_plan(bytes.fromhex(fixture["rawHex"]), given[fixture["semanticallyLegalUnderGivenStateID"]]) == fixture["candidateProjection"]
    outcomes, ids = [], []
    for case in corpus["cases"]:
        ids.append(case["id"])
        state, handles = deepcopy(case["initial"]), {}
        for index, op in enumerate(case["operations"]):
            before, prior_handles = deepcopy(state), deepcopy(handles)
            try:
                snapshot, receipt = apply(state, handles, op, secp)
                code = None
            except Refusal as exc:
                code, snapshot, receipt = exc.code, None, None
                assert state == before and handles == prior_handles
            actual = {"ok": code is None, "errorCode": code, "state": deepcopy(state), "snapshot": snapshot, "receipt": receipt}
            assert actual == op["expected"], case["id"] + ":" + str(index)
            outcomes.append({"caseID": case["id"], "operation": index, "action": op["action"],
                             "status": "passed", "errorCode": code})
    assert len(ids) == len(set(ids))
    return outcomes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--library-root", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    library, output = args.library_root.resolve(), args.output.resolve()
    assert library.is_dir() and output.parent.is_dir() and not output.exists()
    assert not args.generate or not CORPUS.exists()
    sys.path.insert(0, str(library))
    import py_ecc
    import py_ecc.secp256k1 as secp
    started, clock = utc(), time.perf_counter_ns()
    sources = [Path(__file__), *CONTRACTS, Path(proof.__file__), Path(plan.__file__)]
    before_bindings = [binding(p) for p in sources]
    if args.generate:
        write_exclusive(output.with_name(output.stem + "-source.py.snapshot"), Path(__file__).read_bytes())
        corpus = build(secp)
        corpus.update(generatedAtUtc=utc(), sourceInputs=before_bindings)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
        assert corpus["sourceInputs"] == before_bindings
    outcomes = verify_fixed(corpus, secp)
    literal_count = literal_assertions(corpus)
    if args.generate:
        write_json(CORPUS, corpus)
        write_exclusive(output.with_name(output.stem + "-corpus.json.snapshot"), CORPUS.read_bytes())
    assert before_bindings == [binding(p) for p in sources]
    positives = sum(item["errorCode"] is None for item in outcomes)
    receipts = [op["expected"]["receipt"] for c in corpus["cases"] for op in c["operations"] if op["expected"]["receipt"] is not None]
    report = {"format": "superfast.f3.signed-account-execution-reference-result.v1", "version": "0.1.0",
              "result": "passed", "mode": "generate-once-and-verify" if args.generate else "new-fixed-facts-verify",
              "startedAtUtc": started, "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
              "counts": {"signedFixtures": len(corpus["fixtures"]), "semanticGivenStates": len(corpus["givenStates"]),
                         "scenarios": len(corpus["cases"]), "operations": len(outcomes), "positiveOperations": positives,
                         "refusedOperations": len(outcomes) - positives, "commitReceipts": len(receipts),
                         "literalAssertions": literal_count, "publicMathAnchors": 6},
              "sourceStable": True, "sourceBindings": [*before_bindings, binding(CORPUS)],
              "runtime": {"provider": "py-ecc==" + py_ecc.__version__, **proof.runtime_capture(library)},
              "independence": {"readNewGoSource": False, "readGoOutput": False, "ranOldSuites": False,
                               "publicTestScalarsOnly": [1, 2], "oldFixturesClaimedExecutable": False},
              "scope": {"initialStateTrust": "unverified_development_state", "productionSigning": False,
                        "fundsAuthorized": False, "durable": False, "finalized": False, "realNodeReceipt": False,
                        "nativeDevice": False, "professionalReview": False}, "operations": outcomes}
    write_json(output, report)
    print(json.dumps({"result": "passed", "mode": report["mode"], "counts": report["counts"],
                      "sourceStable": True, "corpusBinding": binding(CORPUS), "report": str(output)}))


if __name__ == "__main__":
    main()
