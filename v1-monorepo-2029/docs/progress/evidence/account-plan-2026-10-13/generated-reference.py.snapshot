"""Independent stdlib facts for the isolated given-state account-plan candidate.

Inputs are the written candidate contract and manually specified public states.
This program does not load the Go plan, invoke a node, obtain a signature, apply
an account change or authorize funds. Generation is exclusive and one-time;
normal execution only checks the saved facts using Python arbitrary integers.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import platform
import struct
import sys
import time


ROOT = Path(__file__).resolve().parents[3]
CONTRACT = ROOT / "docs/protocol-freeze/account-plan-candidate.md"
WIRE_CONTRACT = ROOT / "docs/protocol-freeze/account-wire-candidate.md"
CORPUS = Path(__file__).with_name("account-plan-v0.1.json")
VERSION = "0.1.0"
U64 = 2**64 - 1
U256 = 2**256 - 1
LAYOUT = (
    ("networkIDHex", 13, 32), ("chainIDLEHex", 45, 32),
    ("genesisHashHex", 77, 32), ("rulesDigestHex", 109, 32),
    ("senderHex", 141, 20), ("generation", 161, 8),
    ("nonce", 169, 8), ("validFromHeight", 177, 8),
    ("validThroughHeight", 185, 8), ("maxFeeLEHex", 193, 32),
    ("resourceLimit", 225, 8), ("maxUnitFeeLEHex", 233, 32),
    ("recipientHex", 265, 20), ("amountLEHex", 285, 32),
)
U64_FIELDS = {"generation", "nonce", "validFromHeight", "validThroughHeight", "resourceLimit"}


class Refusal(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def le256(n: int) -> str:
    assert 0 <= n <= U256
    return n.to_bytes(32, "little").hex()


def amount(h: str) -> int:
    assert len(h) == 64 and h == h.lower()
    return int.from_bytes(bytes.fromhex(h), "little")


def account(address: str, presence: int, balance: int, nonce: int = 0,
            generation: int = 0, category: int = 0) -> dict:
    return {"addressHex": address, "category": category, "presence": presence,
            "balanceLEHex": le256(balance), "nextNonce": str(nonce),
            "generation": str(generation)}


def validate_account(a: dict) -> None:
    b, n, g = amount(a["balanceLEHex"]), int(a["nextNonce"]), int(a["generation"])
    assert len(bytes.fromhex(a["addressHex"])) == 20 and 0 <= n <= U64 and 0 <= g <= U64
    if a["category"] != 0 or a["presence"] not in (0, 1, 2):
        raise Refusal("GIVEN_ACCOUNT")
    if a["presence"] == 0 and (b != 0 or n != 0 or g != 0):
        raise Refusal("GIVEN_ACCOUNT")
    if a["presence"] == 1 and b == 0:
        raise Refusal("GIVEN_ACCOUNT")
    if a["presence"] == 2 and (b != 0 or n == 0 or g == 0):
        raise Refusal("GIVEN_ACCOUNT")


def classify(a: dict, minimum: int) -> str:
    if minimum == 0:
        raise Refusal("PARAMETERS")
    validate_account(a)
    if a["presence"] == 0:
        return "nonexistent"
    if a["presence"] == 2:
        return "closed"
    return "active" if amount(a["balanceLEHex"]) >= minimum else "insufficient"


def decode(raw: bytes) -> dict:
    # Direct contract offsets, independently of Go/Borsh code or JSON carriers.
    if len(raw) > 317:
        raise Refusal("RAW_LIMIT_INPUT")
    if len(raw) < 13:
        raise Refusal("RAW_TRUNCATED")
    if raw[:8] != b"SFTXPRE1":
        raise Refusal("RAW_DOMAIN")
    if int.from_bytes(raw[8:10], "little") != 1:
        raise Refusal("RAW_VERSION")
    if raw[10] != 1:
        raise Refusal("RAW_PURPOSE")
    if raw[11] != 1:
        raise Refusal("RAW_ENTRY")
    if raw[12] not in (0, 1):
        raise Refusal("RAW_KIND")
    size = 317 if raw[12] == 0 else 285
    if len(raw) < size:
        raise Refusal("RAW_TRUNCATED")
    if len(raw) > size:
        raise Refusal("RAW_TRAILING")
    out = {"kind": raw[12]}
    for key, offset, width in LAYOUT:
        if key == "amountLEHex" and raw[12] == 1:
            out[key] = le256(0)
            continue
        value = raw[offset:offset + width]
        out[key] = str(int.from_bytes(value, "little")) if key in U64_FIELDS else value.hex()
    return out


def encode(i: dict) -> bytes:
    # The old written unsigned layout alone is the carrier source.
    out = bytearray(b"SFTXPRE1" + struct.pack("<HBBB", 1, 1, 1, i["kind"]))
    for key, offset, width in LAYOUT:
        assert len(out) == offset
        if key == "amountLEHex" and i["kind"] == 1:
            break
        value = int(i[key]).to_bytes(width, "little") if key in U64_FIELDS else bytes.fromhex(i[key])
        assert len(value) == width
        out.extend(value)
    assert len(out) == (317 if i["kind"] == 0 else 285)
    return bytes(out)


def plan(case: dict) -> dict:
    p, scope = case["parameters"], case["scope"]
    minimum = amount(p["minimumBalanceLEHex"])
    max_span, max_units, transfer_units, close_units = (
        int(p[k]) for k in ("maxValidSpan", "maxTxUnits", "transferUnits", "closeUnits"))
    if (not minimum or not max_span or not max_units or not transfer_units or not close_units
            or transfer_units > max_units or close_units > max_units):
        raise Refusal("PARAMETERS")
    raw = bytes.fromhex(case["rawHex"])
    i = decode(raw)
    sender, recipient = deepcopy(case["sender"]), deepcopy(case["recipient"])
    validate_account(sender)
    validate_account(recipient)
    expected_scope = (scope["networkIDHex"], scope["chainIDLEHex"], scope["genesisHashHex"],
                      scope["rulesDigestHex"], sender["addressHex"],
                      sender["generation"], sender["nextNonce"], recipient["addressHex"])
    actual_scope = tuple(i[k] for k in ("networkIDHex", "chainIDLEHex", "genesisHashHex",
                                      "rulesDigestHex", "senderHex", "generation", "nonce", "recipientHex"))
    if expected_scope != actual_scope:
        raise Refusal("SCOPE_MISMATCH")
    start, end, height = int(i["validFromHeight"]), int(i["validThroughHeight"]), int(scope["height"])
    if start > end or height < start or height > end or end - start > max_span:
        raise Refusal("VALIDITY")
    if sender["addressHex"] == recipient["addressHex"]:
        raise Refusal("SELF_CLOSE" if i["kind"] == 1 else "UNSUPPORTED_SELF_TRANSFER")
    transfer = amount(i["amountLEHex"])
    if i["kind"] == 0 and transfer == 0:
        raise Refusal("UNSUPPORTED_ZERO_TRANSFER")
    if sender["presence"] != 1:
        raise Refusal("SENDER_NOT_OPEN")
    sender_balance = amount(sender["balanceLEHex"])
    if i["kind"] == 0 and sender_balance < minimum:
        raise Refusal("SENDER_INSUFFICIENT")
    if int(sender["nextNonce"]) == U64:
        raise Refusal("NONCE_EXHAUSTED")
    if i["kind"] == 1 and int(sender["generation"]) == U64:
        raise Refusal("GENERATION_EXHAUSTED")
    units, resource = transfer_units if i["kind"] == 0 else close_units, int(i["resourceLimit"])
    if resource == 0 or resource > max_units or units > resource:
        raise Refusal("RESOURCE_LIMIT")
    price = amount(p["unitPriceLEHex"])
    if price > amount(i["maxUnitFeeLEHex"]):
        raise Refusal("UNIT_PRICE")
    fee = units * price
    if fee > U256:
        raise Refusal("FEE_OVERFLOW")
    if fee > amount(i["maxFeeLEHex"]):
        raise Refusal("MAX_FEE")
    debit = fee + transfer if i["kind"] == 0 else fee
    if debit > sender_balance:
        raise Refusal("INSUFFICIENT_BALANCE")
    sender_after = sender_balance - debit
    if i["kind"] == 0 and sender_after == 0:
        raise Refusal("REQUIRES_CLOSE_PATH")
    if i["kind"] == 0 and sender_after < minimum:
        raise Refusal("SENDER_MINIMUM")
    credit = transfer if i["kind"] == 0 else sender_after
    recipient_after = amount(recipient["balanceLEHex"]) + credit
    if recipient_after > U256:
        raise Refusal("RECIPIENT_OVERFLOW")
    if credit > 0 and recipient["presence"] in (0, 2) and recipient_after < minimum:
        raise Refusal("RECIPIENT_MINIMUM")
    if i["kind"] == 1 and credit == 0 and recipient["presence"] != 1:
        raise Refusal("UNSUPPORTED_ZERO_CLOSE_CREDIT")
    before_sender, before_recipient = deepcopy(sender), deepcopy(recipient)
    sender["nextNonce"] = str(int(sender["nextNonce"]) + 1)
    if i["kind"] == 1:
        sender_after = 0
        sender["presence"] = 2
        sender["generation"] = str(int(sender["generation"]) + 1)
    sender["balanceLEHex"] = le256(sender_after)
    recipient["balanceLEHex"] = le256(recipient_after)
    if credit > 0:
        recipient["presence"] = 1
    if sender_balance + amount(before_recipient["balanceLEHex"]) != sender_after + recipient_after + fee:
        raise Refusal("INTERNAL_CONSERVATION")
    return {"rawHex": raw.hex(), "scope": deepcopy(scope), "parameters": deepcopy(p),
            "senderBefore": before_sender, "senderAfter": sender,
            "recipientBefore": before_recipient, "recipientAfter": recipient,
            "senderClassBefore": classify(before_sender, minimum), "senderClassAfter": classify(sender, minimum),
            "recipientClassBefore": classify(before_recipient, minimum), "recipientClassAfter": classify(recipient, minimum),
            "unitsCharged": str(units), "feeDebitLEHex": le256(fee), "transferredLEHex": le256(credit),
            "meaning": "candidate_plan", "trust": "unverified_given_state",
            "applied": False, "signatureVerified": False}


def outcome(case: dict) -> dict:
    try:
        return {"ok": True, "errorCode": None, "projection": plan(case)}
    except Refusal as exc:
        return {"ok": False, "errorCode": exc.code, "projection": None}


def classify_outcome(case: dict) -> dict:
    try:
        return {"ok": True, "errorCode": None, "class": classify(case["account"], amount(case["minimumBalanceLEHex"]))}
    except Refusal as exc:
        return {"ok": False, "errorCode": exc.code, "class": None}


def build_cases() -> list[dict]:
    scope = {"networkIDHex": "11" * 32, "chainIDLEHex": "22" * 32,
             "genesisHashHex": "33" * 32, "rulesDigestHex": "44" * 32, "height": "100"}
    sender, recipient = account("aa" * 20, 1, 1000, 7, 2), account("bb" * 20, 0, 0)
    params = {"minimumBalanceLEHex": le256(100), "maxValidSpan": "20", "maxTxUnits": "50",
              "transferUnits": "3", "closeUnits": "5", "unitPriceLEHex": le256(2)}
    intent = {"kind": 0, **{k: scope[k] for k in ("networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex")},
              "senderHex": sender["addressHex"], "generation": "2", "nonce": "7",
              "validFromHeight": "90", "validThroughHeight": "110", "maxFeeLEHex": le256(30),
              "resourceLimit": "20", "maxUnitFeeLEHex": le256(5), "recipientHex": recipient["addressHex"],
              "amountLEHex": le256(200)}
    cases = []

    def add(cid: str, *, raw_updates=None, sender_updates=None, recipient_updates=None,
            param_updates=None, scope_updates=None, raw_override=None):
        i, s, r, p, c = deepcopy(intent), deepcopy(sender), deepcopy(recipient), deepcopy(params), deepcopy(scope)
        for target, changes in ((i, raw_updates), (s, sender_updates), (r, recipient_updates),
                                (p, param_updates), (c, scope_updates)):
            if changes:
                target.update(changes)
        raw = encode(i) if raw_override is None else raw_override
        case = {"id": cid, "rawHex": raw.hex(), "scope": c, "sender": s, "recipient": r, "parameters": p}
        case["expected"] = outcome(case)
        cases.append(case)

    add("transfer-new-recipient")
    add("close-active-to-new", raw_updates={"kind": 1})
    add("transfer-existing-insufficient-recipient", raw_updates={"amountLEHex": le256(1)},
        recipient_updates={"presence": 1, "balanceLEHex": le256(50)})
    add("transfer-resumes-tombstone", recipient_updates={"presence": 2, "nextNonce": "9", "generation": "4"})
    add("sender-retains-exact-minimum", raw_updates={"amountLEHex": le256(894)})
    add("recipient-activates-at-exact-minimum", raw_updates={"amountLEHex": le256(100)})
    add("explicit-zero-unit-price", raw_updates={"maxFeeLEHex": le256(0), "maxUnitFeeLEHex": le256(0)},
        param_updates={"unitPriceLEHex": le256(0)})
    add("height-at-inclusive-from", scope_updates={"height": "90"})
    add("height-at-inclusive-through", scope_updates={"height": "110"})
    add("close-insufficient-account-to-open", raw_updates={"kind": 1}, sender_updates={"balanceLEHex": le256(50)},
        recipient_updates={"presence": 1, "balanceLEHex": le256(30), "nextNonce": "8", "generation": "3"})
    add("close-resumes-tombstone", raw_updates={"kind": 1},
        recipient_updates={"presence": 2, "nextNonce": "9", "generation": "4"})
    add("close-fee-exhausts-balance-to-open", raw_updates={"kind": 1}, sender_updates={"balanceLEHex": le256(10)},
        recipient_updates={"presence": 1, "balanceLEHex": le256(50), "nextNonce": "8", "generation": "3"})
    add("nonce-last-successful-increment", raw_updates={"nonce": str(U64 - 1)}, sender_updates={"nextNonce": str(U64 - 1)})
    add("close-generation-last-successful-increment", raw_updates={"kind": 1, "generation": str(U64 - 1)},
        sender_updates={"generation": str(U64 - 1)})
    add("full-u64-work-multiplies-exactly", raw_updates={"resourceLimit": str(U64), "maxUnitFeeLEHex": le256(1),
        "maxFeeLEHex": le256(U64), "amountLEHex": le256(100)},
        sender_updates={"balanceLEHex": le256(U64 + 200)},
        param_updates={"maxTxUnits": str(U64), "transferUnits": str(U64), "unitPriceLEHex": le256(1)})
    add("pair-total-exceeds-u256-individual-values-bounded", raw_updates={"amountLEHex": le256(100)},
        sender_updates={"balanceLEHex": le256(U256 - 1000)},
        recipient_updates={"presence": 1, "balanceLEHex": le256(U256 - 1000)})
    for cid, key, value in (("minimum-zero", "minimumBalanceLEHex", le256(0)),
                            ("span-zero", "maxValidSpan", "0"), ("max-units-zero", "maxTxUnits", "0"),
                            ("transfer-units-zero", "transferUnits", "0"), ("close-units-zero", "closeUnits", "0"),
                            ("transfer-units-above-cap", "transferUnits", "51"), ("close-units-above-cap", "closeUnits", "51")):
        add("parameters-" + cid, param_updates={key: value})
    add("raw-short-header", raw_override=b"SFTXPRE1" + b"\x01\0\x01\x01")
    add("raw-wrong-domain", raw_override=b"X" + encode(intent)[1:])
    add("raw-close-trailing", raw_override=encode({**intent, "kind": 1}) + b"\0")
    add("given-sender-unsupported-category", sender_updates={"category": 1})
    add("given-recipient-unsupported-category", recipient_updates={"category": 1})
    add("given-unknown-presence", sender_updates={"presence": 9})
    add("given-never-nonce-retained-invalid", recipient_updates={"nextNonce": "1"})
    add("given-tombstone-generation-zero", recipient_updates={"presence": 2, "nextNonce": "9"})
    add("given-open-zero-balance", sender_updates={"balanceLEHex": le256(0)})
    for key, value in (("networkIDHex", "12" * 32), ("chainIDLEHex", "23" * 32),
                       ("genesisHashHex", "34" * 32), ("rulesDigestHex", "45" * 32),
                       ("senderHex", "ab" * 20), ("generation", "3"), ("nonce", "8"),
                       ("recipientHex", "bc" * 20)):
        add("binding-" + key, raw_updates={key: value})
    add("validity-reversed", raw_updates={"validFromHeight": "110", "validThroughHeight": "90"})
    add("validity-height-before", scope_updates={"height": "89"})
    add("validity-height-after", scope_updates={"height": "111"})
    add("validity-width-wide-no-wrap", raw_updates={"validFromHeight": "0", "validThroughHeight": str(U64)},
        scope_updates={"height": str(U64)})
    add("unsupported-self-transfer", raw_updates={"recipientHex": sender["addressHex"]}, recipient_updates=sender)
    add("self-close", raw_updates={"kind": 1, "recipientHex": sender["addressHex"]}, recipient_updates=sender)
    add("unsupported-zero-transfer", raw_updates={"amountLEHex": le256(0)})
    add("sender-never-opened", raw_updates={"generation": "0", "nonce": "0"},
        sender_updates={"presence": 0, "balanceLEHex": le256(0), "generation": "0", "nextNonce": "0"})
    add("sender-tombstone", sender_updates={"presence": 2, "balanceLEHex": le256(0)})
    add("sender-insufficient-upgraded-minimum", sender_updates={"balanceLEHex": le256(99)})
    add("nonce-exhausted", raw_updates={"nonce": str(U64)}, sender_updates={"nextNonce": str(U64)})
    add("close-generation-exhausted", raw_updates={"kind": 1, "generation": str(U64)}, sender_updates={"generation": str(U64)})
    add("resource-limit-zero", raw_updates={"resourceLimit": "0"})
    add("resource-limit-above-cap", raw_updates={"resourceLimit": "51"})
    add("resource-limit-below-work", raw_updates={"resourceLimit": "2"})
    add("unit-price-exceeds-declaration", param_updates={"unitPriceLEHex": le256(6)})
    add("fee-exact-product-overflows-u256", raw_updates={"maxFeeLEHex": le256(U256), "maxUnitFeeLEHex": le256(U256)},
        param_updates={"unitPriceLEHex": le256(U256)})
    add("fee-exceeds-total-budget", raw_updates={"maxFeeLEHex": le256(5)})
    add("transfer-debit-exceeds-balance", raw_updates={"amountLEHex": le256(1000)})
    add("close-fee-exceeds-balance", raw_updates={"kind": 1}, sender_updates={"balanceLEHex": le256(9)})
    add("transfer-empty-requires-close", raw_updates={"amountLEHex": le256(994)})
    add("transfer-leaves-dust", raw_updates={"amountLEHex": le256(895)})
    add("recipient-individual-u256-overflow", recipient_updates={"presence": 1, "balanceLEHex": le256(U256 - 100)})
    add("new-recipient-credit-below-minimum", raw_updates={"amountLEHex": le256(99)})
    add("tombstone-recipient-credit-below-minimum", raw_updates={"amountLEHex": le256(99)},
        recipient_updates={"presence": 2, "nextNonce": "9", "generation": "4"})
    add("zero-close-credit-never-recipient", raw_updates={"kind": 1}, sender_updates={"balanceLEHex": le256(10)})
    add("zero-close-credit-tombstone-recipient", raw_updates={"kind": 1}, sender_updates={"balanceLEHex": le256(10)},
        recipient_updates={"presence": 2, "nextNonce": "9", "generation": "4"})
    # Independent multi-invalid facts pin the new consumer's prescribed order.
    add("order-parameters-before-raw", param_updates={"maxValidSpan": "0"}, raw_override=b"bad")
    add("order-raw-before-given-account", sender_updates={"category": 1}, raw_override=b"bad")
    add("order-given-account-before-scope", sender_updates={"category": 1}, raw_updates={"nonce": "8"})
    add("order-scope-before-height", raw_updates={"nonce": "8", "validFromHeight": "110", "validThroughHeight": "90"})
    add("order-self-before-not-open", raw_updates={"recipientHex": sender["addressHex"]},
        sender_updates={"presence": 2, "balanceLEHex": le256(0)},
        recipient_updates={"addressHex": sender["addressHex"], "presence": 2, "nextNonce": "7", "generation": "2"})
    add("order-nonce-before-resource", raw_updates={"nonce": str(U64), "resourceLimit": "0"},
        sender_updates={"nextNonce": str(U64)})
    add("order-unit-price-before-max-fee", raw_updates={"maxFeeLEHex": le256(0)},
        param_updates={"unitPriceLEHex": le256(6)})
    add("order-insufficient-before-recipient-overflow", raw_updates={"amountLEHex": le256(U256)},
        recipient_updates={"presence": 1, "balanceLEHex": le256(U256)})
    return cases


def build_classifications() -> list[dict]:
    addr = "cc" * 20
    data = [
        ("never", account(addr, 0, 0), 100),
        ("active-exact-minimum", account(addr, 1, 100), 100),
        ("active-above-minimum", account(addr, 1, 101), 100),
        ("insufficient-retained", account(addr, 1, 99, 4, 3), 100),
        ("closed-retained-sequences", account(addr, 2, 0, 4, 3), 100),
        ("closed-max-sequences", account(addr, 2, 0, U64, U64), 100),
        ("minimum-zero-before-account-validation", account(addr, 9, 0), 0),
        ("unsupported-category", account(addr, 1, 100, category=1), 100),
        ("unknown-presence", account(addr, 9, 100), 100),
        ("never-nonzero-balance", account(addr, 0, 1), 100),
        ("never-nonzero-nonce", account(addr, 0, 0, 1), 100),
        ("never-nonzero-generation", account(addr, 0, 0, 0, 1), 100),
        ("closed-nonzero-balance", account(addr, 2, 1, 4, 3), 100),
        ("closed-zero-nonce", account(addr, 2, 0, 0, 3), 100),
        ("closed-zero-generation", account(addr, 2, 0, 4, 0), 100),
        ("open-zero-balance", account(addr, 1, 0, 4, 3), 100),
    ]
    results = []
    for cid, a, minimum in data:
        case = {"id": cid, "account": a, "minimumBalanceLEHex": le256(minimum)}
        case["expected"] = classify_outcome(case)
        results.append(case)
    return results


def literal_anchors(cases: list[dict]) -> None:
    by_id = {case["id"]: case["expected"] for case in cases}
    base = by_id["transfer-new-recipient"]["projection"]
    assert base["feeDebitLEHex"] == "06" + "00" * 31
    assert base["senderAfter"]["balanceLEHex"] == "1a03" + "00" * 30  # 1000 - 200 - 6 = 794.
    assert base["recipientAfter"]["balanceLEHex"] == "c8" + "00" * 31
    assert base["senderAfter"]["nextNonce"] == "8" and base["senderAfter"]["generation"] == "2"
    close = by_id["close-active-to-new"]["projection"]
    assert close["transferredLEHex"] == "de03" + "00" * 30  # 1000 - 10 = 990.
    assert close["senderAfter"]["balanceLEHex"] == "00" * 32 and close["senderAfter"]["generation"] == "3"
    assert by_id["fee-exact-product-overflows-u256"]["errorCode"] == "FEE_OVERFLOW"
    assert by_id["pair-total-exceeds-u256-individual-values-bounded"]["ok"] is True
    assert by_id["zero-close-credit-never-recipient"]["errorCode"] == "UNSUPPORTED_ZERO_CLOSE_CREDIT"


def binding(path: Path) -> dict:
    data = path.read_bytes()
    return {"path": str(path), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def utc() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def runtime_modules() -> list[dict]:
    # Bind the files actually loaded by this interpreter; never inspect Go.
    loaded = {}
    for name, module in tuple(sys.modules.items()):
        location = getattr(module, "__file__", None)
        if not location:
            continue
        path = Path(location).resolve()
        if path.is_file():
            loaded.setdefault(path, []).append(name)
    return [{**binding(path), "modules": sorted(names)} for path, names in sorted(loaded.items(), key=lambda pair: str(pair[0]))]


def write_exclusive(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    started, started_ns = utc(), time.perf_counter_ns()
    if args.generate:
        corpus = {"version": VERSION, "contract": "account-plan-candidate/0.1.0",
                  "generatedAtUtc": utc(), "candidateOnly": True,
                  "sourceInputs": [binding(CONTRACT), binding(WIRE_CONTRACT)],
                  "cases": build_cases(), "classifications": build_classifications()}
        literal_anchors(corpus["cases"])
        write_exclusive(CORPUS, corpus)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
        assert corpus["version"] == VERSION and corpus["contract"] == "account-plan-candidate/0.1.0"
        assert corpus["candidateOnly"] is True
        for recorded in corpus["sourceInputs"]:
            assert binding(Path(recorded["path"])) == recorded
    case_results, classification_results = [], []
    all_ids = [c["id"] for c in corpus["cases"]]
    assert len(all_ids) == len(set(all_ids))
    for case in corpus["cases"]:
        prior = deepcopy(case)
        actual = outcome(case)
        assert actual == case["expected"], case["id"]
        assert case == prior, case["id"] + " modified input"
        case_results.append({"id": case["id"], "status": "passed", "ok": actual["ok"], "errorCode": actual["errorCode"]})
    for case in corpus["classifications"]:
        prior = deepcopy(case)
        actual = classify_outcome(case)
        assert actual == case["expected"], case["id"]
        assert case == prior
        classification_results.append({"id": case["id"], "status": "passed", **actual})
    literal_anchors(corpus["cases"])
    positives = sum(c["expected"]["ok"] for c in corpus["cases"])
    report = {"format": "superfast.f3.account-plan-reference-report.v1", "version": VERSION,
              "mode": "generate-once-and-check" if args.generate else "fixed-replay",
              "startedAtUtc": started, "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - started_ns),
              "status": "passed", "independence": {"stdlibOnly": True, "loadedNewGoSource": False,
              "loadedNewGoExpectedResults": False, "generatedAfterGoComparison": False},
              "runtime": {"python": sys.version, "executable": sys.executable, "platform": platform.platform(),
                          "executableBinding": binding(Path(sys.executable)), "loadedModuleBindings": runtime_modules()},
              "bindings": [binding(Path(__file__)), binding(CORPUS), binding(CONTRACT), binding(WIRE_CONTRACT)],
              "counts": {"plans": len(corpus["cases"]), "positivePlans": positives,
                         "refusedPlans": len(corpus["cases"]) - positives,
                         "classifications": len(corpus["classifications"]), "literalAssertions": 9,
                         "inputImmutabilityChecks": len(corpus["cases"]) + len(corpus["classifications"])},
              "cases": case_results, "classifications": classification_results,
              "scope": {"meaning": "candidate_plan", "trust": "unverified_given_state", "applied": False,
                        "signatureVerified": False, "productionNodeRun": False, "professionalReview": False}}
    write_exclusive(args.output.resolve(), report)
    print(json.dumps({"status": report["status"], "mode": report["mode"], "counts": report["counts"],
                      "output": str(args.output.resolve()), "corpusSha256": binding(CORPUS)["sha256"]}))


if __name__ == "__main__":
    main()
