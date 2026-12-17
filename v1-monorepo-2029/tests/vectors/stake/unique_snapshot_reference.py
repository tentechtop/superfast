"""Independent standard-library reference for the untrusted stake-view candidate.

No Go code, keys, network, or native asset format is imported. Generation writes
new files exclusively; replay checks fixed byte strings and hashes without edits.
"""

import argparse
import hashlib
import json
from pathlib import Path


FORMAT = "superfast.f2.unique-stake-snapshot-vectors.v1"
VERSION = "0.1.0"


def identity(n):
    return n.to_bytes(32, "big").hex()


def fixed(value):
    raw = bytes.fromhex(value)
    assert len(raw) == 32 and raw.hex() == value
    return raw


def anchor_bytes(anchor):
    return b"".join([
        fixed(anchor["networkID"]), fixed(anchor["chainIDLE"]),
        fixed(anchor["genesisHash"]), int(anchor["height"]).to_bytes(8, "little"),
        fixed(anchor["rulesDigest"]), fixed(anchor["parentHash"]),
    ])


def evaluate(vector):
    positions = vector["positions"]
    assert positions and len({p["id"] for p in positions}) == len(positions)
    consensus = {}
    governance = {}
    ledger_total = 0
    ledger = b"SFSTLED1" + (1).to_bytes(2, "little") + anchor_bytes(vector["anchor"])
    ledger += len(positions).to_bytes(4, "little")
    for position in sorted(positions, key=lambda row: fixed(row["id"])):
        amount = int(position["amount"])
        assert position["amount"] == str(amount) and 0 < amount < 2**256
        c, g = position["consensusEligible"], position["governanceEligible"]
        assert type(c) is bool and type(g) is bool and (c or g)
        ledger += fixed(position["id"]) + fixed(position["ownerID"]) + fixed(position["validatorID"])
        ledger += amount.to_bytes(32, "little") + bytes([int(c) + 2 * int(g)])
        ledger_total += amount
        if c:
            validator = position["validatorID"]
            consensus[validator] = consensus.get(validator, 0) + amount
        if g:
            owner = position["ownerID"]
            governance[owner] = governance.get(owner, 0) + amount
    keys = vector["validatorKeys"]
    assert len({row["validatorID"] for row in keys}) == len(keys)
    assert len({row["keyID"] for row in keys}) == len(keys)
    key_map = {row["validatorID"]: row["keyID"] for row in keys}
    assert set(key_map) == set(consensus)
    ordered = sorted(consensus, key=fixed)
    ledger += len(ordered).to_bytes(4, "little")
    for validator in ordered:
        ledger += fixed(validator) + fixed(key_map[validator])
    ledger_digest = hashlib.sha256(ledger).digest()
    set_bytes = b"SFSTSET1" + (1).to_bytes(2, "little") + ledger_digest
    set_bytes += len(ordered).to_bytes(4, "little")
    members = []
    for validator in ordered:
        weight = consensus[validator]
        raw_weight = weight.to_bytes((weight.bit_length() + 7) // 8, "little")
        set_bytes += fixed(validator) + fixed(key_map[validator])
        set_bytes += len(raw_weight).to_bytes(4, "little") + raw_weight
        members.append({"id": validator, "keyID": key_map[validator], "weight": str(weight)})
    return {
        "ledgerHex": ledger.hex(), "setHex": set_bytes.hex(),
        "ledgerDigest": ledger_digest.hex(), "setDigest": hashlib.sha256(set_bytes).hexdigest(),
        "ledgerTotal": str(ledger_total), "consensusTotal": str(sum(consensus.values())),
        "governanceTotal": str(sum(governance.values())), "consensusMembers": members,
        "governanceOwners": [
            {"ownerID": owner, "weight": str(governance[owner])}
            for owner in sorted(governance, key=fixed)
        ],
    }


def generate():
    # Opaque synthetic IDs, not accounts, BLS keys, or authenticated keyIDs.
    anchor = {
        "networkID": "11" * 32, "chainIDLE": ((1 << 255) + 345).to_bytes(32, "little").hex(),
        "genesisHash": "22" * 32, "height": str(0x0807060504030201),
        "rulesDigest": "33" * 32, "parentHash": "44" * 32,
    }
    a, b, c, d = [identity(n) for n in range(11, 15)]
    owners = [identity(n) for n in range(21, 25)]
    positions = [
        {"id": identity(1), "ownerID": owners[0], "validatorID": a, "amount": "40", "consensusEligible": True, "governanceEligible": True},
        {"id": identity(2), "ownerID": owners[1], "validatorID": a, "amount": "30", "consensusEligible": True, "governanceEligible": True},
        {"id": identity(3), "ownerID": owners[2], "validatorID": b, "amount": "20", "consensusEligible": True, "governanceEligible": True},
        {"id": identity(4), "ownerID": owners[0], "validatorID": c, "amount": "10", "consensusEligible": True, "governanceEligible": False},
        {"id": identity(5), "ownerID": owners[3], "validatorID": d, "amount": "25", "consensusEligible": False, "governanceEligible": True},
    ]
    keys = [{"validatorID": validator, "keyID": identity(101 + i)} for i, validator in enumerate([a, b, c])]
    base = {"id": "mixed-independent-eligibility", "anchor": anchor, "positions": positions, "validatorKeys": keys}
    vectors = [base]
    reversed_order = json.loads(json.dumps(base))
    reversed_order["id"] = "same-input-reversed"
    reversed_order["positions"].reverse()
    reversed_order["validatorKeys"].reverse()
    vectors.append(reversed_order)
    split = json.loads(json.dumps(base))
    split["id"] = "same-principal-different-validator"
    split["positions"][1]["validatorID"] = b
    vectors.append(split)
    governance_only = json.loads(json.dumps(base))
    governance_only["id"] = "governance-does-not-require-consensus"
    governance_only["positions"] = [governance_only["positions"][4]]
    governance_only["validatorKeys"] = []
    vectors.append(governance_only)
    large = json.loads(json.dumps(base))
    large["id"] = "aggregate-exceeds-u256-exactly"
    large["positions"] = large["positions"][:2]
    for position in large["positions"]:
        position["amount"] = str(2**256 - 1)
    large["validatorKeys"] = large["validatorKeys"][:1]
    vectors.append(large)
    new_validator = json.loads(json.dumps(base))
    new_validator["id"] = "governance-position-also-consensus"
    new_validator["positions"][4]["consensusEligible"] = True
    new_validator["validatorKeys"].append({"validatorID": d, "keyID": identity(104)})
    vectors.append(new_validator)
    for vector in vectors:
        vector["expected"] = evaluate(vector)
    # Values here are manually derived separately from the byte/hash builder.
    assert base["expected"]["consensusTotal"] == "100"
    assert base["expected"]["governanceTotal"] == "115"
    assert [m["weight"] for m in base["expected"]["consensusMembers"]] == ["70", "20", "10"]
    assert [m["weight"] for m in base["expected"]["governanceOwners"]] == ["40", "30", "20", "25"]
    assert base["expected"] == reversed_order["expected"]
    assert large["expected"]["consensusTotal"] == str(2**257 - 2)
    assert governance_only["expected"]["governanceTotal"] == "25"
    return {"format": FORMAT, "version": VERSION, "trust": "caller-supplied-unverified-finalized-eligibility", "vectors": vectors}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--vectors", type=Path, default=Path(__file__).with_name("unique-snapshot-v0.1.json"))
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.generate:
        args.vectors.parent.mkdir(parents=True, exist_ok=True)
        with args.vectors.open("x", encoding="utf-8", newline="\n") as stream:
            json.dump(generate(), stream, indent=2)
            stream.write("\n")
    raw = args.vectors.read_bytes()
    document = json.loads(raw)
    assert document["format"] == FORMAT and document["version"] == VERSION
    assert document["trust"] == "caller-supplied-unverified-finalized-eligibility"
    vectors = document["vectors"]
    assert len(vectors) == 6 and len({row["id"] for row in vectors}) == len(vectors)
    for vector in vectors:
        assert evaluate(vector) == vector["expected"], vector["id"]
    assert vectors[0]["expected"] == vectors[1]["expected"]
    report = {
        "format": "superfast.f2.unique-stake-snapshot-python-report.v1", "result": "passed",
        "scope": "six fixed independent synthetic vectors; no eligibility authentication or real funds",
        "vectors": len(vectors), "vectorsSHA256LF": hashlib.sha256(raw.replace(b"\r\n", b"\n").replace(b"\r", b"\n")).hexdigest(),
        "referenceSHA256LF": hashlib.sha256(Path(__file__).read_bytes().replace(b"\r\n", b"\n").replace(b"\r", b"\n")).hexdigest(),
    }
    output = json.dumps(report, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8", newline="\n") as stream:
            stream.write(output)
    print(output, end="")


if __name__ == "__main__":
    main()
