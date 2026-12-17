"""Independent fixed candidate integration, never authenticated historical state.

Uses RFC 8032 TEST seed and explicit public BLS TEST scalars only. This script
does not import, execute or derive expected values from Go implementation code.
"""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[4]
CORPUS = ROOT / "tests/vectors/cryptography/bls/identity-stake-v0.1.json"


def commitments_for_integration(anchor, positions, registrations):
    sys.path.insert(0, str(ROOT / "tests/vectors/stake"))
    from unique_snapshot_reference import evaluate
    result = evaluate({"anchor": anchor,
                       "positions": [{"id": p["positionID"], **{k: v for k, v in p.items() if k != "positionID"}} for p in positions],
                       "validatorKeys": [{"validatorID": r["validatorID"], "keyID": r["keyID"]} for r in registrations]})
    assert result["ledgerTotal"] == "125" and result["consensusTotal"] == "100" and result["governanceTotal"] == "125"
    return bytes.fromhex(result["ledgerDigest"]), bytes.fromhex(result["setDigest"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--library-root", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--generate", action="store_true")
    args = parser.parse_args()
    lib = Path(args.library_root).resolve()
    sys.path.insert(0, str(lib))
    import py_ecc
    from py_ecc.bls import G2ProofOfPossession as bls
    import cryptography
    import cryptography.hazmat.bindings._rust as cryptography_rust
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
    assert importlib.metadata.version("py-ecc") == "8.0.0"
    assert Path(py_ecc.__file__).resolve().is_relative_to(lib)
    assert cryptography.__version__ == "50.0.2"
    assert Path(cryptography.__file__).resolve().is_relative_to(Path(sys.prefix).resolve())
    assert Path(cryptography_rust.__file__).resolve().is_relative_to(Path(sys.prefix).resolve())
    assert bls.DST == b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    assert bls.POP_TAG == b"BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"

    if args.generate:
        # PUBLIC RFC 8032 section 7.1 TEST 1; never a user/production key.
        owner = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(
            "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"))
        public = owner.public_key().public_bytes_raw()
        assert public.hex() == "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
        anchor = {"networkID": "11" * 32, "chainIDLE": "2200" + "00" * 30,
                  "genesisHash": "33" * 32, "height": "77", "rulesDigest": "44" * 32,
                  "parentHash": "55" * 32}
        network = b"".join(bytes.fromhex(anchor[k]) for k in ("networkID", "chainIDLE", "genesisHash"))
        registrations = []
        for i, scalar in enumerate((1, 2, 3, 42), start=1):
            pk = bytes(bls.SkToPk(scalar))
            validator = bytes([i]) + bytes(31)
            key_id = hashlib.sha256(b"SFKEYI01" + struct.pack("<HBH", 1, 2, 2) + network + pk).digest()
            statement = (b"SFKEYI01" + struct.pack("<HBH", 1, 3, 3) + network +
                         validator + public + pk + struct.pack("<QQ", i, 77))
            assert len(statement) == 237
            registrations.append({"validatorID": validator.hex(), "keyID": key_id.hex(),
                                  "publicKeyHex": pk.hex(), "popHex": bytes(bls.PopProve(scalar)).hex(),
                                  "signedDeclarationHex": (statement + owner.sign(statement)).hex()})
        positions = []
        for i, amount in enumerate((40, 30, 20, 10, 25), start=1):
            positions.append({"positionID": (bytes([i + 16]) + bytes(31)).hex(),
                              "ownerID": (bytes([i + 32]) + bytes(31)).hex(),
                              "validatorID": registrations[(i - 1) % 4]["validatorID"],
                              "amount": str(amount), "consensusEligible": i <= 4,
                              "governanceEligible": True})
        # The independent stake-layout reference supplies only candidate byte
        # construction; it never trusts a position's caller-supplied eligibility.
        ledger, set_digest = commitments_for_integration(anchor, positions, registrations)
        context = (network + struct.pack("<Q", int(anchor["height"])) +
                   bytes.fromhex(anchor["rulesDigest"]) + set_digest + bytes.fromhex(anchor["parentHash"]))
        p = b"SFCPRE01" + struct.pack("<HB", 1, 1) + context + struct.pack("<Q", 5) + bytes.fromhex("66" * 32)
        c = p[:10] + b"\x02" + p[11:] + hashlib.sha256(p).digest()
        x = p[:10] + b"\x03" + p[11:219]
        assert (len(p), len(c), len(x)) == (251, 283, 219)
        scalars = (1, 2, 3, 42)
        def header(kind): return b"SFCCER01" + struct.pack("<HBH", 1, kind, 1)
        def bitmap(indices): return struct.pack("<I", 1) + bytes([sum(1 << i for i in indices)])
        def sig(indices, msg): return bytes(bls.Aggregate([bls.Sign(scalars[i], msg) for i in indices]))
        q1 = header(1) + p + bitmap([0, 1]) + sig([0, 1], p)
        q2 = header(2) + c + bitmap([0, 1, 2]) + sig([0, 1, 2], c) + q1
        tc = header(3) + x + bitmap([0, 1, 2]) + sig([0, 1, 2], x)
        cases = [
            {"id": "qc1", "kind": "qc1", "hex": q1.hex(), "checksPassed": True},
            {"id": "qc2", "kind": "qc2", "hex": q2.hex(), "checksPassed": True},
            {"id": "tc", "kind": "tc", "hex": tc.hex(), "checksPassed": True},
            {"id": "qc1-prehash", "kind": "qc1", "hex": (q1[:-96] + sig([0, 1], hashlib.sha256(p).digest())).hex(), "checksPassed": False},
            {"id": "qc2-bad-first", "kind": "qc2", "hex": (q2[:397] + q1[:-96] + sig([0, 1], c)).hex(), "checksPassed": False},
            {"id": "qc2-bad-second", "kind": "qc2", "hex": (q2[:301] + sig([0, 1, 2], p) + q1).hex(), "checksPassed": False},
            {"id": "tc-wrong-purpose", "kind": "tc", "hex": (tc[:-96] + sig([0, 1, 2], p)).hex(), "checksPassed": False},
            {"id": "qc1-sparse", "kind": "qc1", "hex": (header(1) + p + bitmap([0]) + sig([0], p)).hex(), "checksPassed": False},
            {"id": "qc2-trailing", "kind": "qc2", "hex": (q2 + b"\x00").hex(), "checksPassed": False},
        ]
        doc = {"format": "superfast.identity-stake-interop.v1", "version": "0.1.0",
               "scope": "Caller-supplied test eligibility only; not authenticated history/finality.",
               "anchor": anchor, "registrations": registrations, "positions": positions,
               "ledgerDigest": ledger.hex(), "setDigest": set_digest.hex(),
               "prepareHex": p.hex(), "commitHex": c.hex(), "exitHex": x.hex(), "cases": cases}
        with CORPUS.open("x", encoding="utf-8", newline="\n") as out:
            json.dump(doc, out, indent=2); out.write("\n")

    doc = json.loads(CORPUS.read_text())
    assert doc["format"] == "superfast.identity-stake-interop.v1" and doc["version"] == "0.1.0"
    assert len(doc["registrations"]) == 4 and len(doc["positions"]) == 5 and len(doc["cases"]) == 9
    ledger, set_digest = commitments_for_integration(doc["anchor"], doc["positions"], doc["registrations"])
    assert ledger.hex() == doc["ledgerDigest"] and set_digest.hex() == doc["setDigest"]
    p, c, x = (bytes.fromhex(doc[k]) for k in ("prepareHex", "commitHex", "exitHex"))
    network = b"".join(bytes.fromhex(doc["anchor"][k]) for k in ("networkID", "chainIDLE", "genesisHash"))
    for i, r in enumerate(doc["registrations"], 1):
        signed = bytes.fromhex(r["signedDeclarationHex"])
        pk = bytes.fromhex(r["publicKeyHex"])
        assert signed[:13] == b"SFKEYI01" + struct.pack("<HBH", 1, 3, 3)
        assert signed[13:109] == network and signed[109:141].hex() == r["validatorID"]
        assert signed[173:221] == pk and signed[221:237] == struct.pack("<QQ", i, 77)
        assert len(signed) == 301
        Ed25519PublicKey.from_public_bytes(signed[141:173]).verify(signed[237:], signed[:237])
        key_id = hashlib.sha256(b"SFKEYI01" + struct.pack("<HBH", 1, 2, 2) + network + pk).hexdigest()
        assert key_id == r["keyID"] and bls.PopVerify(pk, bytes.fromhex(r["popHex"]))
    expected_context = (network + struct.pack("<Q", int(doc["anchor"]["height"])) +
                        bytes.fromhex(doc["anchor"]["rulesDigest"]) + set_digest + bytes.fromhex(doc["anchor"]["parentHash"]))
    assert p[11:211] == expected_context and c[11:251] == p[11:251]
    assert c[251:] == hashlib.sha256(p).digest() and x[11:] == p[11:219]
    weights = [40, 30, 20, 10]
    def stage(msg, bits, signature):
        assert len(bits) == 5 and bits[:4] == struct.pack("<I", 1) and bits[4] & 0xf0 == 0
        selected = [i for i in range(4) if bits[4] & 1 << i]
        if 3 * sum(weights[i] for i in selected) <= 2 * sum(weights): return False
        return bls.FastAggregateVerify([bytes.fromhex(doc["registrations"][i]["publicKeyHex"]) for i in selected], msg, signature)
    def check(kind, raw):
        if kind == "qc2":
            assert len(raw) == 762 and raw[:13] == b"SFCCER01" + struct.pack("<HBH", 1, 2, 1)
            assert raw[13:296] == c
            return check("qc1", raw[397:]) and stage(c, raw[296:301], raw[301:397])
        msg, tag = (p, 1) if kind == "qc1" else (x, 3)
        assert len(raw) == 13 + len(msg) + 5 + 96
        assert raw[:13] == b"SFCCER01" + struct.pack("<HBH", 1, tag, 1)
        assert raw[13:13+len(msg)] == msg
        return stage(msg, raw[13+len(msg):18+len(msg)], raw[18+len(msg):])
    rows = []
    for case in doc["cases"]:
        try: actual = check(case["kind"], bytes.fromhex(case["hex"]))
        except (AssertionError, ValueError): actual = False
        assert actual == case["checksPassed"], case["id"]
        rows.append({"id": case["id"], "result": "passed", "checksPassed": actual, "historicalAuthorization": "not_established"})
    refs = [Path(__file__), CORPUS, ROOT / "tests/vectors/stake/unique_snapshot_reference.py"]
    providers = [Path(py_ecc.__file__), Path(cryptography.__file__),
                 Path(cryptography_rust.__file__),
                 Path(sys.modules["cryptography.hazmat.primitives.asymmetric.ed25519"].__file__),
                 Path(sys.modules["py_ecc.bls.ciphersuites"].__file__)]
    report = {"result": "passed", "actualExitCode": 0, "command": sys.argv, "executable": sys.executable,
              "runtime": sys.version, "providers": ["py-ecc==8.0.0", "cryptography==50.0.2"], "rows": rows,
              "sources": [{"path": str(p.relative_to(ROOT)).replace("\\", "/"), "mode": "sha256-utf8-LF",
                           "sha256": hashlib.sha256(p.read_text().replace("\r\n", "\n").encode()).hexdigest()} for p in refs],
              "providerFiles": [{"path": str(p), "rawSha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in providers],
              "scope": "Fixed independent declarer-signature/PoP/keyID/unique supplied rights/certificate checks only. cryptography comes from the existing bundled Python runtime, py_ecc from the explicit isolated library root. No trusted history, protocol QC/finality, signing device or runtime funds authorization."}
    target = Path(args.output)
    if not target.is_absolute(): target = ROOT / target
    with target.open("x", encoding="utf-8", newline="\n") as out:
        json.dump(report, out, indent=2); out.write("\n")
    print(json.dumps({"result": "passed", "cases": len(rows), "registrations": 4}))


if __name__ == "__main__":
    main()
