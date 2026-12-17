"""Independent fixed py_ecc 8.0.0 oracle; public TEST scalars, no KeyGen.

Install dependencies into an ignored task directory, then pass --library-root.
Normal mode verifies the immutable corpus. --generate creates it once (x mode).
No production keys, network, signer or protocol approval are provided.
"""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[4]
CORPUS = ROOT / "tests/vectors/cryptography/bls/verify-v0.1.json"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--library-root", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--generate", action="store_true")
    args = parser.parse_args()
    lib = Path(args.library_root).resolve()
    sys.path.insert(0, str(lib))
    import py_ecc
    from py_ecc.bls import G2Basic, G2ProofOfPossession as bls
    from py_ecc.optimized_bls12_381 import curve_order

    assert importlib.metadata.version("py-ecc") == "8.0.0"
    assert Path(py_ecc.__file__).resolve().is_relative_to(lib)
    assert bls.DST == b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    assert bls.POP_TAG == b"BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    started = time.time()
    if args.generate:
        # Explicit publicly known scalars are mathematical test inputs only.
        scalars = {"one": 1, "two": 2, "three": 3, "forty-two": 42, "minus-one": curve_order - 1}
        keys = [{"id": k, "publicKeyHex": bytes(bls.SkToPk(s)).hex(), "popHex": bytes(bls.PopProve(s)).hex()} for k, s in scalars.items()]
        by_id = {k["id"]: k for k in keys}
        contexts = json.loads((ROOT / "tests/vectors/encoding/context-v0.1.json").read_text())
        preimages = {v["purpose"]: bytes.fromhex(v["hex"]) for v in contexts["vectors"] if v["id"] in ("prepare-distinct", "commit-distinct", "exit-distinct")}
        identity = "c0" + "00" * 95
        def sign(ids, msg):
            return bytes(bls.Aggregate([bls.Sign(scalars[k], msg) for k in ids])).hex()
        pop_cases = [{"id": f"valid-{k['id']}", "keyId": k["id"], "accepted": True} for k in keys]
        pop_cases += [
            {"id": "wrong-key-proof", "keyId": "one", "proofHex": by_id["two"]["popHex"], "accepted": False},
            {"id": "composite-key-wrong-proof", "keyId": "two", "proofHex": by_id["three"]["popHex"], "accepted": False},
            {"id": "sig-domain-not-pop", "keyId": "one", "proofHex": bytes(bls.Sign(1, bytes.fromhex(by_id["one"]["publicKeyHex"]))).hex(), "accepted": False},
            {"id": "identity-proof", "keyId": "one", "proofHex": identity, "accepted": False},
            {"id": "short-proof", "keyId": "one", "proofHex": by_id["one"]["popHex"][:-2], "accepted": False},
        ]
        aggregates = []
        for name, msg in [("empty", b""), ("ordinary", b"Superfast public test bytes"), *preimages.items()]:
            for ids in [["one"], ["one", "two", "forty-two"]]:
                aggregates.append({"id": f"valid-{name}-{len(ids)}", "keyIds": ids, "messageHex": msg.hex(), "signatureHex": sign(ids, msg), "accepted": True})
        msg = preimages["prepare"]
        good = sign(["one", "two"], msg)
        changed = bytearray(msg); changed[11] ^= 1
        aggregates += [
            {"id": "altered-context", "keyIds": ["one", "two"], "messageHex": bytes(changed).hex(), "signatureHex": good, "accepted": False},
            {"id": "wrong-stage-message", "keyIds": ["one", "two"], "messageHex": preimages["commit"].hex(), "signatureHex": good, "accepted": False},
            {"id": "prehash-signature-substitution", "keyIds": ["one", "two"], "messageHex": msg.hex(), "signatureHex": sign(["one", "two"], hashlib.sha256(msg).digest()), "accepted": False},
            {"id": "basic-domain-signature", "keyIds": ["one"], "messageHex": msg.hex(), "signatureHex": bytes(G2Basic.Sign(1, msg)).hex(), "accepted": False},
            {"id": "pop-not-message-signature", "keyIds": ["one"], "messageHex": by_id["one"]["publicKeyHex"], "signatureHex": by_id["one"]["popHex"], "accepted": False},
            {"id": "mixed-message-aggregate", "keyIds": ["one", "two"], "messageHex": msg.hex(), "signatureHex": bytes(bls.Aggregate([bls.Sign(1, msg), bls.Sign(2, preimages["exit"])])).hex(), "accepted": False},
            {"id": "wrong-signer-subset", "keyIds": ["one", "forty-two"], "messageHex": msg.hex(), "signatureHex": good, "accepted": False},
            {"id": "duplicate-key-policy", "keyIds": ["one", "one"], "messageHex": msg.hex(), "signatureHex": sign(["one", "one"], msg), "accepted": False},
            {"id": "empty-signers", "keyIds": [], "messageHex": msg.hex(), "signatureHex": good, "accepted": False},
            {"id": "identity-aggregate-public-key", "keyIds": ["one", "minus-one"], "messageHex": msg.hex(), "signatureHex": good, "accepted": False},
            {"id": "identity-signature", "keyIds": ["one"], "messageHex": msg.hex(), "signatureHex": identity, "accepted": False},
            {"id": "short-signature", "keyIds": ["one", "two"], "messageHex": msg.hex(), "signatureHex": good[:-2], "accepted": False},
        ]
        doc = {"format": "superfast.f2.bls-verify-vectors.v1", "version": "0.1.0", "keys": keys, "popCases": pop_cases, "aggregateCases": aggregates}
        with CORPUS.open("x", encoding="utf-8", newline="\n") as out:
            json.dump(doc, out, indent=2); out.write("\n")
    doc = json.loads(CORPUS.read_text())
    assert doc["format"] == "superfast.f2.bls-verify-vectors.v1" and doc["version"] == "0.1.0"
    by_id = {k["id"]: k for k in doc["keys"]}
    assert len(by_id) == len(doc["keys"])
    # Known standard G1 generator binds scalar=1 to an external literal.
    assert by_id["one"]["publicKeyHex"] == "97f1d3a73197d7942695638c4fa9ac0fc3688c4f9774b905a14e3a3f171bac586c55e83ff97a1aeffb3af00adb22c6bb"
    rows = []
    valid_pops = {}
    for key in doc["keys"]:
        valid_pops[key["id"]] = bls.PopVerify(bytes.fromhex(key["publicKeyHex"]), bytes.fromhex(key["popHex"]))
        assert valid_pops[key["id"]]
    for case in doc["popCases"]:
        key = by_id[case["keyId"]]
        actual = bls.PopVerify(bytes.fromhex(key["publicKeyHex"]), bytes.fromhex(case.get("proofHex", key["popHex"])))
        assert actual == case["accepted"], case["id"]
        rows.append({"id": case["id"], "accepted": actual})
    for case in doc["aggregateCases"]:
        ids = case["keyIds"]
        # Distinct canonical keys are Superfast candidate policy, additional to
        # the standard BLS algorithm; all keys here have independently valid PoP.
        pks = [bytes.fromhex(by_id[k]["publicKeyHex"]) for k in ids]
        actual = len(pks) > 0 and len(set(pks)) == len(pks) and bls.FastAggregateVerify(pks, bytes.fromhex(case["messageHex"]), bytes.fromhex(case["signatureHex"]))
        assert actual == case["accepted"], case["id"]
        rows.append({"id": case["id"], "accepted": actual})
    files = ["bls/ciphersuites.py", "bls/hash_to_curve.py", "bls/point_compression.py", "bls/g2_primitives.py"]
    provider = [{"path": str(lib / "py_ecc" / p), "sha256": digest(lib / "py_ecc" / p)} for p in files]
    refs = [Path(__file__), CORPUS, ROOT / "tests/vectors/encoding/context-v0.1.json"]
    report = {"result": "passed", "actualExitCode": 0, "runtime": sys.version, "executable": sys.executable, "command": sys.argv, "provider": "py-ecc==8.0.0", "providerFiles": provider, "sources": [{"path": str(p.relative_to(ROOT)).replace("\\", "/"), "mode": "sha256-utf8-LF", "sha256": hashlib.sha256(p.read_text().replace("\r\n", "\n").encode()).hexdigest()} for p in refs], "keyPoPs": len(valid_pops), "rows": rows, "seconds": time.time() - started, "scope": "Independent fixed library oracle + project duplicate-key policy; public TEST scalars only, no KeyGen, gnark input, trusted history, stake or professional approval."}
    target = Path(args.output)
    if not target.is_absolute(): target = ROOT / target
    with target.open("x", encoding="utf-8", newline="\n") as out:
        json.dump(report, out, indent=2); out.write("\n")
    print(json.dumps({"result": "passed", "keyPoPs": len(valid_pops), "cases": len(rows)}))


if __name__ == "__main__":
    main()
