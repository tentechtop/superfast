"""Independent draft identity byte/signature oracle; only public RFC TEST keys.

Normal execution reads immutable fixture facts; --generate is one-time creation.
No Go execution/import, real key, account address, or network is involved.
"""

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

VERSION = 1
MAGIC = b"SFKEYI01"
P = 2**255 - 19
L = 2**252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, -1, P) % P
I = pow(2, (P - 1) // 4, P)
IDENTITY = (0, 1)
RFC_TEST_SEED = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"
RFC_TEST_PUBLIC = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"
RFC_TEST_EMPTY_SIGNATURE = (
    "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555f"
    "b8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
)
BLS_TEST_PUBLIC = (
    "97f1d3a73197d7942695638c4fa9ac0fc3688c4f9774b905a14e3a3f171bac586"
    "c55e83ff97a1aeffb3af00adb22c6bb"
)


def add(a, b):
    x1, y1 = a
    x2, y2 = b
    product = D * x1 * x2 * y1 * y2 % P
    return (
        (x1 * y2 + x2 * y1) * pow(1 + product, -1, P) % P,
        (y1 * y2 + x1 * x2) * pow(1 - product, -1, P) % P,
    )


def multiply(point, scalar):
    result = IDENTITY
    while scalar:
        if scalar & 1:
            result = add(result, point)
        point = add(point, point)
        scalar >>= 1
    return result


def decode_point(encoded):
    if len(encoded) != 32:
        raise ValueError("length")
    raw = int.from_bytes(encoded, "little")
    sign, y = raw >> 255, raw & (2**255 - 1)
    if y >= P:
        raise ValueError("canonical y")
    x2 = (y * y - 1) * pow(D * y * y + 1, -1, P) % P
    x = pow(x2, (P + 3) // 8, P)
    if x * x % P != x2:
        x = x * I % P
    if x * x % P != x2:
        raise ValueError("curve")
    if not x and sign:
        raise ValueError("negative zero")
    if x & 1 != sign:
        x = P - x
    return x, y


def encode_point(point):
    x, y = point
    return (y | ((x & 1) << 255)).to_bytes(32, "little")


def strict_point(encoded, allow_identity=False):
    try:
        point = decode_point(encoded)
        return (
            (allow_identity or point != IDENTITY)
            and multiply(point, L) == IDENTITY
        )
    except ValueError:
        return False


def fixed(value, width):
    raw = bytes.fromhex(value)
    if len(raw) != width:
        raise ValueError("fixed carrier width")
    return raw


def unsigned(value, width):
    # Decimal strings keep all 64 bits in JSON without float interpretation.
    if not isinstance(value, str) or not value.isascii() or not value.isdecimal():
        raise ValueError("unsigned decimal string")
    n = int(value)
    if not 0 <= n < 2 ** (8 * width):
        raise ValueError("unsigned range")
    return n.to_bytes(width, "little")


def network_bytes(fields):
    return b"".join(fixed(fields[k], 32) for k in (
        "networkIDHex", "chainIDLEHex", "genesisHashHex"
    ))


def header(purpose, suite):
    return MAGIC + VERSION.to_bytes(2, "little") + bytes([purpose]) + suite.to_bytes(2, "little")


def encode_node(fields):
    return header(1, 1) + network_bytes(fields) + fixed(fields["publicKeyHex"], 32)


def encode_bls(fields):
    return header(2, 2) + network_bytes(fields) + fixed(fields["publicKeyHex"], 48)


def encode_declaration(fields):
    return (
        header(3, 3) + network_bytes(fields)
        + fixed(fields["validatorIDHex"], 32)
        + fixed(fields["declarerPublicKeyHex"], 32)
        + fixed(fields["blsPublicKeyHex"], 48)
        + unsigned(fields["nonce"], 8)
        + unsigned(fields["activationHeight"], 8)
    )


def sign_test_declaration(message, seed_hex=RFC_TEST_SEED):
    """Only an explicit public TEST seed; never used by production modules."""
    return Ed25519PrivateKey.from_private_bytes(fixed(seed_hex, 32)).sign(message)


def verify_statement(fields, signature):
    public = fixed(fields["declarerPublicKeyHex"], 32)
    if len(signature) != 64 or not strict_point(public) or not strict_point(signature[:32], True):
        return False
    if int.from_bytes(signature[32:], "little") >= L:
        return False
    try:
        Ed25519PublicKey.from_public_bytes(public).verify(signature, encode_declaration(fields))
        return True
    except Exception as exc:
        # VerificationInvalidSignature is the only normal provider rejection;
        # unexpected provider/runtime failures must not become fixture success.
        from cryptography.exceptions import InvalidSignature
        if isinstance(exc, InvalidSignature):
            return False
        raise


def make_fixture():
    key = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(RFC_TEST_SEED))
    assert key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw).hex() == RFC_TEST_PUBLIC
    assert key.sign(b"").hex() == RFC_TEST_EMPTY_SIGNATURE
    network = {
        "networkIDHex": bytes(range(32)).hex(),
        "chainIDLEHex": (2**255 + 257).to_bytes(32, "little").hex(),
        "genesisHashHex": bytes(range(32, 64)).hex(),
    }
    zero = {name: "00" * 32 for name in network}
    vectors = []
    for name, fields, fn in [
        ("node-rfc-public", dict(network, publicKeyHex=RFC_TEST_PUBLIC), encode_node),
        ("node-zero-carrier", dict(zero, publicKeyHex="00" * 32), encode_node),
        ("bls-public-generator", dict(network, publicKeyHex=BLS_TEST_PUBLIC), encode_bls),
        ("bls-zero-carrier", dict(zero, publicKeyHex="00" * 48), encode_bls),
    ]:
        wire = fn(fields)
        vectors.append({"name": name, "kind": "node" if name.startswith("node") else "bls", "fields": fields, "wireHex": wire.hex(), "sha256Hex": hashlib.sha256(wire).hexdigest()})
    fields = dict(network, validatorIDHex="ab" * 32, declarerPublicKeyHex=RFC_TEST_PUBLIC, blsPublicKeyHex=BLS_TEST_PUBLIC, nonce="513", activationHeight="18446744073709551615")
    signed_fields = [
        ("declaration-distinct", fields),
        ("declaration-zero-numeric", dict(fields, nonce="0", activationHeight="0")),
        ("declaration-high-numeric", dict(fields, nonce=str(2**64 - 1), activationHeight=str(2**63))),
        ("declaration-invalid-bls-not-authority", dict(fields, blsPublicKeyHex="00" * 48, validatorIDHex="00" * 32)),
    ]
    for name, f in signed_fields:
        wire = encode_declaration(f)
        signature = sign_test_declaration(wire)
        vectors.append({"name": name, "kind": "declaration", "fields": f, "wireHex": wire.hex(), "signatureHex": signature.hex(), "signedWireHex": (wire + signature).hex(), "signatureValid": True})
    base_sig = sign_test_declaration(encode_declaration(fields))
    bad_sig = bytearray(base_sig)
    bad_sig[63] ^= 1
    noncanonical_s = base_sig[:32] + (int.from_bytes(base_sig[32:], "little") + L).to_bytes(32, "little")
    identity_sig = b"\x01" + bytes(63)
    negatives = [
        ("different-chain", dict(fields, chainIDLEHex="00" * 32), base_sig),
        ("different-nonce", dict(fields, nonce="514"), base_sig),
        ("signature-bit", fields, bytes(bad_sig)),
        ("signature-noncanonical-s", fields, noncanonical_s),
        ("identity-forgery", dict(fields, declarerPublicKeyHex="01" + "00" * 31), identity_sig),
        ("negative-zero-R", fields, b"\x01" + bytes(30) + b"\x80" + base_sig[32:]),
        ("signature-prehash-sha256", fields, sign_test_declaration(hashlib.sha256(encode_declaration(fields)).digest())),
    ]
    for name, f, sig in negatives:
        wire = encode_declaration(f)
        vectors.append({"name": name, "kind": "declaration", "fields": f, "wireHex": wire.hex(), "signatureHex": sig.hex(), "signedWireHex": (wire + sig).hex(), "signatureValid": False})
    prime = decode_point(bytes.fromhex(RFC_TEST_PUBLIC))
    mixed = encode_point(add(prime, (0, P - 1)))
    noncurve = next(n.to_bytes(32, "little") for n in range(2, 100) if _not_curve(n))
    points = [
        {"name": name, "encodedHex": encoded.hex(), "allowIdentity": allow, "valid": valid}
        for name, encoded, allow, valid in [
            ("rfc-public-prime", bytes.fromhex(RFC_TEST_PUBLIC), False, True),
            ("base-prime", bytes.fromhex("58" + "66" * 31), False, True),
            ("identity-public", b"\x01" + bytes(31), False, False),
            ("identity-R-allowed", b"\x01" + bytes(31), True, True),
            ("negative-zero-identity", b"\x01" + bytes(30) + b"\x80", True, False),
            ("y-is-p", P.to_bytes(32, "little"), False, False),
            ("order-four", bytes(32), False, False),
            ("order-two", (P - 1).to_bytes(32, "little"), False, False),
            ("mixed-prime-plus-order-two", mixed, False, False),
            ("not-on-curve", noncurve, False, False),
        ]
    ]
    return {"candidate": "keyidentity-0.1.0", "status": "draft", "sources": {"rfcTest": "https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1", "rfcPointMath": "https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1.3"}, "testOnly": "RFC 8032 publicly disclosed TEST seed; BLS generator carrier. No real keys or stake/history assumptions are authenticated.", "vectors": vectors, "pointVectors": points}


def _not_curve(n):
    try:
        decode_point(n.to_bytes(32, "little"))
        return False
    except ValueError:
        return True


def verify_fixture(fixture):
    count = 0
    for vector in fixture["vectors"]:
        kind, fields = vector["kind"], vector["fields"]
        wire = {"node": encode_node, "bls": encode_bls, "declaration": encode_declaration}[kind](fields)
        assert wire.hex() == vector["wireHex"], vector["name"]
        assert len(wire) == {"node": 141, "bls": 157, "declaration": 237}[kind]
        if kind == "declaration":
            sig = bytes.fromhex(vector["signatureHex"])
            assert len(sig) == 64
            assert (wire + sig).hex() == vector["signedWireHex"]
            assert verify_statement(fields, sig) is vector["signatureValid"], vector["name"]
        else:
            assert hashlib.sha256(wire).hexdigest() == vector["sha256Hex"]
        count += 1
    for vector in fixture["pointVectors"]:
        assert strict_point(bytes.fromhex(vector["encodedHex"]), vector["allowIdentity"]) is vector["valid"], vector["name"]
    return count, len(fixture["pointVectors"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    version = importlib.metadata.version("cryptography")
    assert version == "50.0.2", version
    fixture_path = Path(__file__).with_name("key-identity-v0.1.json")
    if args.generate:
        fixture = make_fixture()
        verify_fixture(fixture)
        with fixture_path.open("x", encoding="utf-8", newline="\n") as handle:
            handle.write(json.dumps(fixture, indent=2) + "\n")
    fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
    count, points = verify_fixture(fixture)
    import cryptography
    from cryptography.hazmat.bindings import _rust
    def binding(path):
        p = Path(path)
        return {"path": str(p), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
    report = {"result": "passed", "scope": "Independent draft fixed bytes/hash, strict public point profile and Ed25519 statement signature only; no PoP/history/stake/finality authority", "vectorCount": count, "pointCount": points, "provider": {"cryptographyVersion": version, "files": [binding(cryptography.__file__), binding(_rust.__file__)]}, "sources": [binding(__file__), binding(fixture_path)]}
    output = json.dumps(report, indent=2) + "\n"
    if args.output:
        with args.output.open("x", encoding="utf-8", newline="\n") as handle:
            handle.write(output)
    print(output, end="")


if __name__ == "__main__":
    main()
