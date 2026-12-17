"""Independent RFC6979/public secp256k1 facts for an isolated native provider.

Only explicit PUBLIC_TEST scalars 1/2 and six already public unsigned account
messages are accepted. No C/Go output, genuine secrets, random generation,
old fixture generators, wallet device, network or production signing is used.
Nonce generation below is new stdlib HMAC-SHA256 code; cached py_ecc provides
only established integer curve multiplication/recovery, never its signer.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import hmac
import importlib.util
import json
from pathlib import Path
import sys
import time

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("native-signature-provider-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/native-signature-provider-candidate.md"
PUBLIC_SOURCE = ROOT / "tests/vectors/transactions/signed-account-execution-v0.1.json"
PROOF_SOURCE = ROOT / "tests/vectors/transactions/account_proof_reference.py"
FORMAT = "superfast.f8.native-signature-provider-vectors.v1"
N = int("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141", 16)
PUBLIC_TEST_SCALARS = (1, 2)
PUBLIC_FIXTURE_IDS = ("transfer-first", "transfer-next", "transfer-alternate",
                      "close-first", "reopen-return", "transfer-postreopen")
spec = importlib.util.spec_from_file_location("public_account_signature_math", PROOF_SOURCE)
assert spec is not None and spec.loader is not None
proof = importlib.util.module_from_spec(spec)
spec.loader.exec_module(proof)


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


def hmac256(key, message):
    return hmac.new(key, message, hashlib.sha256).digest()


def bits2octets(digest):
    assert type(digest) is bytes and len(digest) == 32
    # qlen=256: bits2int consumes the whole digest; int2octets is 32 BE bytes.
    # Digest is <=2^256-1<2N, so mod N equals RFC6979's one subtraction.
    return (int.from_bytes(digest, "big") % N).to_bytes(32, "big")


def rfc6979_candidates(public_test_scalar, digest):
    assert public_test_scalar in PUBLIC_TEST_SCALARS
    secret = public_test_scalar.to_bytes(32, "big")
    seed = secret + bits2octets(digest)
    k, v = bytes(32), b"\x01" * 32
    k = hmac256(k, v + b"\x00" + seed)
    v = hmac256(k, v)
    k = hmac256(k, v + b"\x01" + seed)
    v = hmac256(k, v)
    while True:
        v = hmac256(k, v)
        candidate = int.from_bytes(v, "big")
        if 0 < candidate < N:
            yield candidate
        k = hmac256(k, v + b"\x00")
        v = hmac256(k, v)


def signature(public_test_scalar, digest, secp):
    assert public_test_scalar in PUBLIC_TEST_SCALARS and len(digest) == 32
    z = int.from_bytes(digest, "big") % N
    for nonce in rfc6979_candidates(public_test_scalar, digest):
        x, y = secp.privtopub(nonce.to_bytes(32, "big"))
        r = x % N
        if r == 0:
            continue
        s = pow(nonce, -1, N) * (z + r * public_test_scalar) % N
        if s == 0:
            continue
        # Recovery ID 2/3 is outside this candidate's parity-only envelope.
        assert x < N, "PUBLIC_TEST_RECOVERY_X_OVERFLOW"
        parity = y & 1
        if s > N // 2:
            s = N - s
            parity ^= 1
        assert 0 < r < N and 0 < s <= N // 2 and parity in (0, 1)
        return r.to_bytes(32, "big") + s.to_bytes(32, "big") + bytes([parity])
    raise AssertionError("RFC6979_CANDIDATE_MISSING")


def check_recovery(public_test_scalar, digest, signature_bytes, secp):
    r, s = int.from_bytes(signature_bytes[:32], "big"), int.from_bytes(signature_bytes[32:64], "big")
    parity = signature_bytes[-1]
    public = proof.public_key(secp.privtopub(public_test_scalar.to_bytes(32, "big")))
    recovered = proof.public_key(secp.ecdsa_raw_recover(digest, (27 + parity, r, s)))
    assert recovered == public
    assert public.hex() == proof.ANCHORS[f"scalar{public_test_scalar}PublicKeyHex"]
    address = proof.keccak256(public[1:])[-20:]
    assert address.hex() == proof.ANCHORS[f"scalar{public_test_scalar}AddressHex"]
    return public, address


def public_inputs():
    source = json.loads(PUBLIC_SOURCE.read_text(encoding="utf-8"))
    assert source["format"] == "superfast.f3.signed-account-execution-vectors.v1"
    assert source["publicTestDataOnly"] is True and source["productionSigner"] is False
    assert tuple(item["id"] for item in source["fixtures"]) == PUBLIC_FIXTURE_IDS
    # Only six fixture public scalars/raw/digest/envelope bytes are consumed.
    # Their state scenarios, saved signatures and expected results are not run.
    inputs = []
    for fixture in source["fixtures"]:
        scalar = int(fixture["publicTestScalar"])
        assert scalar in PUBLIC_TEST_SCALARS and fixture["publicTestDataOnly"] is True
        raw = bytes.fromhex(fixture["rawHex"])
        digest = bytes.fromhex(fixture["signingDigestHex"])
        envelope = bytes.fromhex(fixture["envelopeHex"])
        assert len(raw) in (285, 317) and len(digest) == 32
        assert len(envelope) == 16 + len(raw) + 65 and envelope[16:-65] == raw
        assert proof.signing_digest(raw) == digest
        inputs.append((fixture["id"], scalar, digest, raw, envelope))
    return inputs


def build(secp):
    cases = []
    assert secp.N == N and secp.P == proof.P
    assert proof.keccak256(b"").hex() == proof.ANCHORS["keccakEmptyHex"]
    assert proof.keccak256(b"abc").hex() == proof.ANCHORS["keccakAbcHex"]
    for cid, scalar, digest, raw, old_envelope in public_inputs():
        sig = signature(scalar, digest, secp)
        pub, address = check_recovery(scalar, digest, sig, secp)
        envelope = old_envelope[:-65] + sig
        assert envelope == proof.make_envelope(raw, sig)
        match = proof.verify_envelope(envelope, 398, secp)
        assert match["publicKeyHex"] == pub.hex() and match["signatureHex"] == sig.hex()
        assert match["signingDigestHex"] == digest.hex() and match["rawHex"] == raw.hex()
        cases.append({"id": "protocol-" + cid, "sourceFixtureID": cid, "publicTestDataOnly": True,
                      "secretScalarHex": scalar.to_bytes(32, "big").hex(), "digestHex": digest.hex(),
                      "publicKeyHex": pub.hex(), "signatureHex": sig.hex(), "addressHex": address.hex(),
                      "rawHex": raw.hex(), "envelopeHex": envelope.hex(),
                      "candidateTxIDHex": proof.keccak256(proof.ID_DOMAIN + envelope).hex()})
    for cid, value in (("public-digest-zero", 0), ("public-digest-order", N),
                       ("public-digest-order-plus-one", N + 1)):
        digest = value.to_bytes(32, "big")
        sig = signature(1, digest, secp)
        pub, address = check_recovery(1, digest, sig, secp)
        cases.append({"id": cid, "publicTestDataOnly": True,
                      "secretScalarHex": (1).to_bytes(32, "big").hex(), "digestHex": digest.hex(),
                      "publicKeyHex": pub.hex(), "signatureHex": sig.hex(), "addressHex": address.hex()})
    return {"format": FORMAT, "version": "0.1.0", "publicTestDataOnly": True,
            "productionAccepted": False, "fundsAuthorized": False,
            "meaning": "public-test deterministic signature math only; no production signing authority",
            "nonce": {"algorithm": "RFC6979-HMAC-SHA256", "bits2octets": "digest-integer-mod-N-32-byte-BE",
                      "additionalData": None, "lowS": True, "recoveryID": [0, 1]}, "cases": cases}


def verify_new_facts(corpus, secp):
    assert corpus["format"] == FORMAT and corpus["publicTestDataOnly"] is True
    assert corpus["productionAccepted"] is False and corpus["fundsAuthorized"] is False
    assert len(corpus["cases"]) == 9
    inputs = {cid: (scalar, digest, raw, envelope) for cid, scalar, digest, raw, envelope in public_inputs()}
    ids, outcomes = [], []
    for case in corpus["cases"]:
        ids.append(case["id"])
        scalar = int(case["secretScalarHex"], 16)
        assert scalar in PUBLIC_TEST_SCALARS and len(case["secretScalarHex"]) == 64
        digest, sig = bytes.fromhex(case["digestHex"]), bytes.fromhex(case["signatureHex"])
        assert len(digest) == 32 and len(sig) == 65
        assert signature(scalar, digest, secp) == sig
        pub, address = check_recovery(scalar, digest, sig, secp)
        assert case["publicKeyHex"] == pub.hex() and case["addressHex"] == address.hex()
        if "sourceFixtureID" in case:
            expected_scalar, expected_digest, raw, old_envelope = inputs[case["sourceFixtureID"]]
            assert (scalar, digest) == (expected_scalar, expected_digest)
            assert case["rawHex"] == raw.hex() and case["envelopeHex"] == (old_envelope[:-65] + sig).hex()
            match = proof.verify_envelope(bytes.fromhex(case["envelopeHex"]), 398, secp)
            assert match["candidateTxIDHex"] == case["candidateTxIDHex"]
            assert match["publicKeyHex"] == case["publicKeyHex"] and match["addressHex"] == case["addressHex"]
        else:
            assert not {"rawHex", "envelopeHex", "candidateTxIDHex"}.intersection(case)
        outcomes.append({"id": case["id"], "status": "passed"})
    assert len(ids) == len(set(ids))
    by_id = {case["id"]: case for case in corpus["cases"]}
    assert bits2octets(bytes(32)) == bytes(32)
    assert bits2octets(N.to_bytes(32, "big")) == bytes(32)
    assert bits2octets((N + 1).to_bytes(32, "big")) == (1).to_bytes(32, "big")
    assert by_id["public-digest-zero"]["signatureHex"] == by_id["public-digest-order"]["signatureHex"]
    assert by_id["public-digest-order-plus-one"]["signatureHex"] != by_id["public-digest-order"]["signatureHex"]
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
    sources = [Path(__file__), CONTRACT, PUBLIC_SOURCE, PROOF_SOURCE]
    before = [binding(p) for p in sources]
    if args.generate:
        write_exclusive(output.with_name(output.stem + "-source.py.snapshot"), Path(__file__).read_bytes())
        corpus = build(secp)
        corpus.update(generatedAtUtc=utc(), sourceInputs=before)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
        assert corpus["sourceInputs"] == before
    outcomes = verify_new_facts(corpus, secp)
    if args.generate:
        write_json(CORPUS, corpus)
        write_exclusive(output.with_name(output.stem + "-corpus.json.snapshot"), CORPUS.read_bytes())
    assert before == [binding(p) for p in sources]
    report = {"format": "superfast.f8.native-signature-provider-reference-result.v1", "version": "0.1.0",
              "result": "passed", "mode": "generate-once-and-self-check" if args.generate else "new-fixed-facts-verify",
              "startedAtUtc": started, "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
              "counts": {"freshSignatureFacts": 9, "protocolEnvelopes": 6, "genericDigestBoundaries": 3,
                         "fullPublicKeys": 9, "fullRecoverableSignatures": 9, "recoveryChecks": 9,
                         "determinismChecks": 9, "candidateTxIDs": 6, "bits2octetsLiteralChecks": 3,
                         "reductionSignatureRelations": 2, "publicKeyAddressAnchors": 4, "keccakAnchors": 2},
              "sourceStable": True, "sourceBindings": [*before, binding(CORPUS)],
              "runtime": {"curveProvider": "py-ecc==" + py_ecc.__version__,
                          "nonceProvider": "new stdlib hashlib/hmac RFC6979 in this source",
                          **proof.runtime_capture(library)},
              "independence": {"readCGoSourceOrOutput": False, "usedOldSignerOrNonce": False,
                               "ranOldMainGeneratorsOrSuites": False, "publicTestScalarsOnly": [1, 2]},
              "scope": {"productionAccepted": False, "fundsAuthorized": False, "nativeDeviceRun": False,
                        "professionalReview": False, "realSecrets": False}, "cases": outcomes}
    write_json(output, report)
    print(json.dumps({"result": "passed", "mode": report["mode"], "counts": report["counts"],
                      "sourceStable": True, "sourceBinding": binding(Path(__file__)),
                      "corpusBinding": binding(CORPUS), "report": str(output)}))


if __name__ == "__main__":
    main()
