"""Independent stdlib ledger-state facts; reuses the existing Python Plan oracle.

Only new store/version/handle/publication behavior is modeled. No new Go source
is read, no node is started, no signing or real balance authority is supplied.
Generation is exclusive; normal mode verifies the fixed saved state facts.
"""
from copy import deepcopy
from pathlib import Path
import hashlib
import json
import sys

sys.dont_write_bytecode = True
import account_plan_reference as ref

CORPUS = Path(__file__).with_name("account-ledger-v0.1.json")


def initial():
    base = ref.build_cases()[0]
    return {"scope": deepcopy(base["scope"]), "parameters": deepcopy(base["parameters"]),
            "accounts": [deepcopy(base["sender"]), ref.account("bb" * 20, 1, 1000, 9, 4)],
            "feeTotalLEHex": ref.le256(0), "revision": "0"}


def statement(state, sender="aa" * 20, recipient="bb" * 20, kind=0, amount=200):
    accounts = {a["addressHex"]: a for a in state["accounts"]}
    a = accounts.get(sender, ref.account(sender, 0, 0))
    i = {k: state["scope"][k] for k in ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex")}
    i.update(kind=kind, senderHex=sender, recipientHex=recipient, generation=a["generation"], nonce=a["nextNonce"],
             validFromHeight="90", validThroughHeight="110", maxFeeLEHex=ref.le256(30),
             resourceLimit="20", maxUnitFeeLEHex=ref.le256(5), amountLEHex=ref.le256(amount))
    return ref.encode(i).hex()


def apply(state, handles, action):
    if action["action"] == "prepare":
        raw = bytes.fromhex(action["rawHex"])
        if len(raw) > 317:
            raise ref.Refusal("RAW_LIMIT")
        try:
            intent = ref.decode(raw)
        except ref.Refusal:
            raise ref.Refusal("RAW_INVALID")
        accounts = {a["addressHex"]: a for a in state["accounts"]}
        sender = accounts.get(intent["senderHex"], ref.account(intent["senderHex"], 0, 0))
        recipient = accounts.get(intent["recipientHex"], ref.account(intent["recipientHex"], 0, 0))
        try:
            projection = ref.plan({"scope": state["scope"], "parameters": state["parameters"],
                                   "sender": sender, "recipient": recipient, "rawHex": action["rawHex"]})
        except ref.Refusal as err:
            raise ref.Refusal("PLAN_" + err.code)
        handles[action["handle"]] = {"rawHex": action["rawHex"], "revision": state["revision"],
                                     "used": False, "projection": projection}
    elif action["action"] == "commit":
        handle = handles.get(action["handle"])
        if handle is None:
            raise ref.Refusal("HANDLE")
        if handle["used"]:
            raise ref.Refusal("ALREADY_USED")
        if handle["revision"] != state["revision"]:
            raise ref.Refusal("STALE")
        if handle["rawHex"] != action["rawHex"]:
            raise ref.Refusal("RAW_MISMATCH")
        p = handle["projection"]
        total = ref.amount(state["feeTotalLEHex"]) + ref.amount(p["feeDebitLEHex"])
        if total > ref.U256:
            raise ref.Refusal("FEE_TOTAL_OVERFLOW")
        if int(state["revision"]) == ref.U64:
            raise ref.Refusal("REVISION_EXHAUSTED")
        updated = {a["addressHex"]: deepcopy(a) for a in state["accounts"]}
        for key in ("senderAfter", "recipientAfter"):
            updated[p[key]["addressHex"]] = deepcopy(p[key])
        state["accounts"] = [updated[k] for k in sorted(updated)]
        state["feeTotalLEHex"] = ref.le256(total)
        state["revision"] = str(int(state["revision"]) + 1)
        handle["used"] = True
    elif action["action"] == "context":
        state["scope"] = deepcopy(action["scope"])
        state["parameters"] = deepcopy(action["parameters"])
        state["revision"] = str(int(state["revision"]) + 1)
    else:
        raise AssertionError("unknown reference operation")


def cases():
    output = []

    def scenario(name, init, builder):
        state, handles, operations = deepcopy(init), {}, []
        def step(action):
            before = deepcopy(state)
            try:
                apply(state, handles, action)
                expected = {"ok": True, "errorCode": None, "state": deepcopy(state)}
            except ref.Refusal as failure:
                assert state == before
                expected = {"ok": False, "errorCode": failure.code, "state": deepcopy(state)}
            operations.append({**action, "expected": expected})
        builder(state, step)
        output.append({"id": name, "initial": init, "operations": operations})

    def success(s, step):
        r = statement(s); step({"action": "prepare", "handle": "a", "rawHex": r})
        step({"action": "commit", "handle": "a", "rawHex": r})
        step({"action": "commit", "handle": "a", "rawHex": r})
        r = statement(s); step({"action": "prepare", "handle": "next", "rawHex": r})
        step({"action": "commit", "handle": "next", "rawHex": r})
    scenario("success-repeat-next-sequence", initial(), success)

    def competition(s, step):
        r = statement(s)
        for h in ("a", "b"): step({"action": "prepare", "handle": h, "rawHex": r})
        for h in ("a", "b"): step({"action": "commit", "handle": h, "rawHex": r})
    scenario("same-nonce-competition", initial(), competition)

    def replacement(s, step):
        r = statement(s); step({"action": "prepare", "handle": "a", "rawHex": r})
        step({"action": "commit", "handle": "a", "rawHex": statement(s, amount=201)})
        step({"action": "commit", "handle": "a", "rawHex": r})
    scenario("raw-replacement-does-not-consume", initial(), replacement)

    def close_reopen(s, step):
        old = statement(s); step({"action": "prepare", "handle": "old", "rawHex": old})
        closing = statement(s, kind=1, amount=0)
        step({"action": "prepare", "handle": "close", "rawHex": closing})
        step({"action": "commit", "handle": "close", "rawHex": closing})
        step({"action": "commit", "handle": "old", "rawHex": old})
        reopen = statement(s, sender="bb" * 20, recipient="aa" * 20)
        step({"action": "prepare", "handle": "reopen", "rawHex": reopen})
        step({"action": "commit", "handle": "reopen", "rawHex": reopen})
        step({"action": "prepare", "handle": "obsolete", "rawHex": old})
    scenario("close-reopen-retains-generation-and-nonce", initial(), close_reopen)

    for mode in ("rules", "height", "parameters"):
        def context(s, step, mode=mode):
            r = statement(s); step({"action": "prepare", "handle": "a", "rawHex": r})
            scope, params = deepcopy(s["scope"]), deepcopy(s["parameters"])
            if mode == "rules": scope["rulesDigestHex"] = "55" * 32
            if mode == "height": scope["height"] = "111"
            if mode == "parameters": params["minimumBalanceLEHex"] = ref.le256(900)
            step({"action": "context", "scope": scope, "parameters": params})
            step({"action": "commit", "handle": "a", "rawHex": r})
            step({"action": "prepare", "handle": "expired", "rawHex": r})
        scenario("stale-" + mode, initial(), context)

    fee = initial(); fee["feeTotalLEHex"] = ref.le256(ref.U256)
    def fee_overflow(s, step):
        r = statement(s); step({"action": "prepare", "handle": "a", "rawHex": r})
        step({"action": "commit", "handle": "a", "rawHex": r})
        step({"action": "commit", "handle": "a", "rawHex": r})
    scenario("fee-overflow-no-consumption", fee, fee_overflow)
    recipient = initial(); recipient["accounts"][1]["balanceLEHex"] = ref.le256(ref.U256)
    scenario("recipient-balance-overflow", recipient, lambda s, step: step({"action": "prepare", "handle": "a", "rawHex": statement(s)}))
    exhausted = initial(); exhausted["accounts"][0]["nextNonce"] = str(ref.U64)
    scenario("nonce-exhaustion", exhausted, lambda s, step: step({"action": "prepare", "handle": "a", "rawHex": statement(s)}))
    tombstone = initial(); tombstone["accounts"][1] = ref.account("bb" * 20, 2, 0, 9, 4)
    scenario("recipient-tombstone-reopens-with-own-sequence", tombstone, lambda s, step: success(s, step))
    scenario("unsupported-self-transfer", initial(), lambda s, step: step({"action": "prepare", "handle": "a", "rawHex": statement(s, recipient="aa" * 20)}))
    scenario("unsupported-zero-transfer", initial(), lambda s, step: step({"action": "prepare", "handle": "a", "rawHex": statement(s, amount=0)}))
    return output


def main():
    generated = {"format": "superfast.f3.account-ledger-vectors.v1", "version": "0.1.0", "cases": cases()}
    if "--generate" in sys.argv:
        with CORPUS.open("x", encoding="utf-8", newline="\n") as target:
            json.dump(generated, target, ensure_ascii=False, indent=2); target.write("\n")
    fixed = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert fixed == generated
    assert fixed["cases"][0]["operations"][1]["expected"]["state"]["accounts"][0]["balanceLEHex"] == ref.le256(794)
    assert fixed["cases"][3]["operations"][2]["expected"]["state"]["accounts"][0]["nextNonce"] == "8"
    assert fixed["cases"][3]["operations"][2]["expected"]["state"]["accounts"][0]["generation"] == "3"
    facts = sum(len(c["operations"]) for c in fixed["cases"])
    print(json.dumps({"result": "passed", "scenarios": len(fixed["cases"]), "stateFacts": facts,
                      "corpusSha256": hashlib.sha256(CORPUS.read_bytes()).hexdigest(), "goSourceRead": False,
                      "scope": "new store state transitions only; old Python Plan reused, no real ledger or signing"}))


if __name__ == "__main__":
    main()
