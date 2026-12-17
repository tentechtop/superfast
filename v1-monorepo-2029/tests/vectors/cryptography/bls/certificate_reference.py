"""Independent Python byte construction + py_ecc signatures for test snapshots.

These are not authenticated historical sets or ValidQC/finality proofs. Explicit
public TEST scalars generate only corpus bytes; no KeyGen or production signer.
"""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[4]
CORPUS = ROOT / "tests/vectors/cryptography/bls/certificate-v0.1.json"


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
    assert importlib.metadata.version("py-ecc") == "8.0.0"
    assert Path(py_ecc.__file__).resolve().is_relative_to(lib)
    assert bls.DST == b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    assert bls.POP_TAG == b"BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
    crypto_path = ROOT / "tests/vectors/cryptography/bls/verify-v0.1.json"
    crypto = json.loads(crypto_path.read_text())
    if args.generate:
        old = json.loads((ROOT / "tests/vectors/encoding/context-v0.1.json").read_text())
        prepare = bytes.fromhex(next(x["hex"] for x in old["vectors"] if x["id"] == "prepare-distinct"))
        commit = prepare[:10] + b"\x02" + prepare[11:] + hashlib.sha256(prepare).digest()
        exit_message = prepare[:10] + b"\x03" + prepare[11:219]
        assert (len(prepare), len(commit), len(exit_message)) == (251, 283, 219)
        scalars = {"one": 1, "two": 2, "forty-two": 42, "three": 3}
        order = list(scalars)
        members = [{"idHex": bytes([i + 1]).hex() + "00" * 31, "keyIDHex": bytes([i + 17]).hex() + "00" * 31, "keyId": k, "weight": str(w)} for i, (k, w) in enumerate(zip(order, [40, 30, 20, 10]))]
        def header(kind): return b"SFCCER01" + struct.pack("<HBH", 1, kind, 1)
        def bitmap(ids): return struct.pack("<I", 1) + bytes([sum(1 << order.index(k) for k in ids)])
        def signature(ids, msg): return bytes(bls.Aggregate([bls.Sign(scalars[k], msg) for k in ids]))
        ids1, ids2 = ["one", "two"], ["one", "two", "forty-two"]
        q1 = header(1) + prepare + bitmap(ids1) + signature(ids1, prepare)
        q2 = header(2) + commit + bitmap(ids2) + signature(ids2, commit) + q1
        tc = header(3) + exit_message + bitmap(ids2) + signature(ids2, exit_message)
        assert (len(q1), len(q2), len(tc)) == (365, 762, 333)
        def changed(raw, offset):
            out = bytearray(raw); out[offset] ^= 1; return bytes(out)
        cases = []
        def add(id, kind, raw, accepted, failure, **fields):
            cases.append({"id": id, "kind": kind, "hex": raw.hex(), "accepted": accepted, "expectedFailure": failure, **fields})
        add("valid-qc1", "qc1", q1, True, "none")
        add("valid-qc2", "qc2", q2, True, "none")
        add("valid-tc", "tc", tc, True, "none")
        wrong_q1 = q1[:-96] + signature(ids1, hashlib.sha256(prepare).digest())
        wrong_q2 = q2[:301] + signature(ids2, prepare) + q1  # outer QC2 prefix is 397 bytes
        assert len(wrong_q2) == len(q2)
        add("qc1-prehash-signature", "qc1", wrong_q1, False, "crypto")
        add("qc2-first-stage-invalid", "qc2", q2[:-len(q1)] + wrong_q1, False, "crypto")
        add("qc2-second-stage-invalid", "qc2", wrong_q2, False, "crypto")
        add("tc-wrong-message", "tc", tc[:-96] + signature(ids2, prepare), False, "crypto")
        add("qc1-empty-signers", "qc1", q1[:268] + b"\x00" + q1[269:], False, "weight")
        padding = bytearray(q1); padding[268] |= 0x80
        add("qc1-padding-bit", "qc1", bytes(padding), False, "syntax")
        unknown_suite = bytearray(q1); unknown_suite[11] = 2
        add("qc1-unknown-suite", "qc1", bytes(unknown_suite), False, "syntax")
        add("qc2-link-mismatch", "qc2", changed(q2, 13 + 251), False, "syntax")
        add("qc1-exact-two-thirds", "qc1", q1, False, "weight", weightProfile="exactTwoThirds")
        sparse = header(1) + prepare + bitmap(["one"]) + signature(["one"], prepare)
        add("qc1-sparse-full-denominator", "qc1", sparse, False, "weight")
        add("qc2-trailing-byte", "qc2", q2 + b"\x00", False, "syntax")
        add("qc2-inline-unknown-suite", "qc2", changed(q2, 397 + 11), False, "syntax")
        doc = {"format": "superfast.f2.certificate-interop-vectors.v1", "version": "0.1.0", "prepareHex": prepare.hex(), "commitHex": commit.hex(), "exitHex": exit_message.hex(), "members": members, "keys": crypto["keys"], "cases": cases}
        with CORPUS.open("x", encoding="utf-8", newline="\n") as out:
            json.dump(doc, out, indent=2); out.write("\n")
    doc = json.loads(CORPUS.read_text())
    assert doc["format"] == "superfast.f2.certificate-interop-vectors.v1" and doc["version"] == "0.1.0"
    prepare, commit, exit_message = (bytes.fromhex(doc[k]) for k in ("prepareHex", "commitHex", "exitHex"))
    assert commit[11:251] == prepare[11:251] and commit[251:] == hashlib.sha256(prepare).digest()
    assert len(doc["members"]) == 4
    ids = [bytes.fromhex(m["idHex"]) for m in doc["members"]]
    assert ids == sorted(ids) and len(set(ids)) == 4
    keys = {k["id"]: k for k in doc["keys"]}
    def check_stage(message, wire_bitmap, sig, weights):
        assert wire_bitmap[:4] == struct.pack("<I", 1) and len(wire_bitmap) == 5
        bits = wire_bitmap[4]
        assert bits & 0xf0 == 0
        chosen = [i for i in range(4) if bits & (1 << i)]
        if 3 * sum(weights[i] for i in chosen) <= 2 * sum(weights): return "weight"
        pks = []
        for i in chosen:
            k = keys[doc["members"][i]["keyId"]]
            pk = bytes.fromhex(k["publicKeyHex"])
            if not bls.PopVerify(pk, bytes.fromhex(k["popHex"])): return "crypto"
            pks.append(pk)
        return "none" if bls.FastAggregateVerify(pks, message, sig) else "crypto"
    def check(kind, raw, weights):
        if kind == "qc2":
            assert len(raw) == 762 and raw[:13] == b"SFCCER01\x01\x00\x02\x01\x00"
            message = raw[13:296]
            assert message == commit
            first = check("qc1", raw[397:], weights)
            return first if first != "none" else check_stage(message, raw[296:301], raw[301:397], weights)
        width, expected, tag = (251, prepare, 1) if kind == "qc1" else (219, exit_message, 3)
        assert len(raw) == 13 + width + 5 + 96
        assert raw[:13] == b"SFCCER01" + struct.pack("<HBH", 1, tag, 1)
        assert raw[13:13+width] == expected
        return check_stage(expected, raw[13+width:18+width], raw[18+width:], weights)
    rows = []
    for c in doc["cases"]:
        weights = [30, 30, 20, 10] if c.get("weightProfile") == "exactTwoThirds" else [int(m["weight"]) for m in doc["members"]]
        try: failure = check(c["kind"], bytes.fromhex(c["hex"]), weights)
        except (AssertionError, ValueError): failure = "syntax"
        assert failure == c["expectedFailure"] and (failure == "none") == c["accepted"], (c["id"], failure)
        rows.append({"id": c["id"], "result": "passed", "failure": failure})
    refs = [Path(__file__), CORPUS, crypto_path, ROOT / "tests/vectors/encoding/context-v0.1.json"]
    report = {"result": "passed", "actualExitCode": 0, "command": sys.argv, "executable": sys.executable, "runtime": sys.version, "provider": "py-ecc==8.0.0", "rows": rows, "sources": [{"path": str(p.relative_to(ROOT)).replace("\\", "/"), "mode": "sha256-utf8-LF", "sha256": hashlib.sha256(p.read_text().replace("\r\n", "\n").encode()).hexdigest()} for p in refs], "scope": "Independent byte construction, hashlib linkage, fixed py_ecc signatures/PoPs and full supplied test weights; no Go expected output, authenticated history, runtime chain or finality."}
    target = Path(args.output)
    if not target.is_absolute(): target = ROOT / target
    with target.open("x", encoding="utf-8", newline="\n") as out:
        json.dump(report, out, indent=2); out.write("\n")
    print(json.dumps({"result": "passed", "cases": len(rows)}))


if __name__ == "__main__":
    main()
