"""Independent public secp256k1/account-envelope mathematical test facts.

Only the written contract and old unsigned fixtures are inputs. The scalars 1
and 2 are explicit PUBLIC TEST constants, never real secrets. This program is
not a wallet, signer service, production provider or source of funds authority.
Generation is exclusive and one-time; normal mode only verifies fixed facts.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import json
from pathlib import Path
import sys
import time


ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("account-proof-v0.1.json")
OLD_CORPUS = Path(__file__).with_name("account-wire-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/account-proof-candidate.md"
FORMAT = "superfast.f2f3.account-proof-vectors.v1"
VERSION = "0.1.0"
N = int("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141", 16)
P = 2**256 - 2**32 - 977
MASK64 = 2**64 - 1
SIG_DOMAIN = b"SFTXSIG1"
ENVELOPE_DOMAIN = b"SFTXSEN1"
ID_DOMAIN = b"SFTXID01"
FIELD_LAYOUT = (
    ("version", 8, 2, "u16"), ("kind", 12, 1, "u8"),
    ("networkIDHex", 13, 32, "bytes"), ("chainIDLEHex", 45, 32, "bytes"),
    ("genesisHashHex", 77, 32, "bytes"), ("rulesDigestHex", 109, 32, "bytes"),
    ("senderHex", 141, 20, "bytes"), ("generation", 161, 8, "u64"),
    ("nonce", 169, 8, "u64"), ("validFromHeight", 177, 8, "u64"),
    ("validThroughHeight", 185, 8, "u64"), ("maxFeeLEHex", 193, 32, "bytes"),
    ("resourceLimit", 225, 8, "u64"), ("maxUnitFeeLEHex", 233, 32, "bytes"),
    ("recipientHex", 265, 20, "bytes"), ("amountLEHex", 285, 32, "bytes"),
)
ERROR_ORDER = [
    "LIMIT_CONFIG", "LIMIT_INPUT", "HEADER_TRUNCATED", "DOMAIN", "VERSION",
    "SUITE", "RAW_LENGTH", "BODY_TRUNCATED", "TRAILING", "INTENT_ERROR",
    "R_RANGE", "S_RANGE", "HIGH_S", "RECOVERY_ID", "RECOVERY", "SIGNER_MISMATCH",
]
ANCHORS = {
    "keccakEmptyHex": "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470",
    "keccakAbcHex": "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45",
    "scalar1PublicKeyHex": "0479be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8",
    "scalar1AddressHex": "7e5f4552091a69125d5dfcb7b8c2659029395bdf",
    "scalar2PublicKeyHex": "04c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee51ae168fea63dc339a3c58419466ceaeef7f632653266d0e1236431a950cfe52a",
    "scalar2AddressHex": "2b5ad5c4795c026514f8317c7a215e218dccd6cf",
}
ROUND_CONSTANTS = (
    0x0000000000000001, 0x0000000000008082, 0x800000000000808A,
    0x8000000080008000, 0x000000000000808B, 0x0000000080000001,
    0x8000000080008081, 0x8000000000008009, 0x000000000000008A,
    0x0000000000000088, 0x0000000080008009, 0x000000008000000A,
    0x000000008000808B, 0x800000000000008B, 0x8000000000008089,
    0x8000000000008003, 0x8000000000008002, 0x8000000000000080,
    0x000000000000800A, 0x800000008000000A, 0x8000000080008081,
    0x8000000000008080, 0x0000000080000001, 0x8000000080008008,
)
ROTATIONS = (
    (0, 36, 3, 41, 18), (1, 44, 10, 45, 2), (62, 6, 43, 15, 61),
    (28, 55, 25, 21, 56), (27, 20, 39, 8, 14),
)


class Refusal(Exception):
    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


def keccak256(data: bytes) -> bytes:
    """Independent test-only Keccak-f[1600], rate 1088, suffix 0x01.

    This is deliberately legacy Keccak-256, not hashlib.sha3_256 (suffix 0x06).
    Every use is checked against fixed public Keccak and address anchors.
    """
    rate = 136
    padding = bytearray(rate - len(data) % rate)
    padding[0] = 1
    padding[-1] |= 0x80
    padded = data + padding
    state = [0] * 25

    def rotate(value: int, shift: int) -> int:
        return ((value << shift) | (value >> ((64 - shift) % 64))) & MASK64

    for start in range(0, len(padded), rate):
        for lane in range(rate // 8):
            state[lane] ^= int.from_bytes(padded[start + lane * 8:start + lane * 8 + 8], "little")
        for constant in ROUND_CONSTANTS:
            column = [state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20] for x in range(5)]
            delta = [column[(x - 1) % 5] ^ rotate(column[(x + 1) % 5], 1) for x in range(5)]
            mixed = [state[x + 5 * y] ^ delta[x] for y in range(5) for x in range(5)]
            permuted = [0] * 25
            for x in range(5):
                for y in range(5):
                    permuted[y + 5 * ((2 * x + 3 * y) % 5)] = rotate(mixed[x + 5 * y], ROTATIONS[x][y])
            state = [permuted[x + 5 * y] ^ ((~permuted[(x + 1) % 5 + 5 * y]) & permuted[(x + 2) % 5 + 5 * y]) for y in range(5) for x in range(5)]
            state[0] ^= constant
    return b"".join(lane.to_bytes(8, "little") for lane in state)[:32]


def decode_intent(raw: bytes) -> dict:
    if len(raw) > 317:
        raise Refusal("INTENT_LIMIT_INPUT")
    if len(raw) < 13:
        raise Refusal("INTENT_TRUNCATED")
    if raw[:8] != b"SFTXPRE1":
        raise Refusal("INTENT_DOMAIN")
    if int.from_bytes(raw[8:10], "little") != 1:
        raise Refusal("INTENT_VERSION")
    if raw[10] != 1:
        raise Refusal("INTENT_PURPOSE")
    if raw[11] != 1:
        raise Refusal("INTENT_ENTRY")
    if raw[12] not in (0, 1):
        raise Refusal("INTENT_KIND")
    size = 317 if raw[12] == 0 else 285
    if len(raw) < size:
        raise Refusal("INTENT_TRUNCATED")
    if len(raw) > size:
        raise Refusal("INTENT_TRAILING")
    fields = {}
    for name, offset, width, kind in FIELD_LAYOUT:
        value = raw[offset:offset + width]
        if name == "amountLEHex" and raw[12] == 1:
            value = bytes(32)
        fields[name] = value.hex() if kind == "bytes" else int.from_bytes(value, "little")
        if kind == "u64":
            fields[name] = str(fields[name])
    return fields


def encode_intent(fields: dict) -> bytes:
    raw = bytearray(b"SFTXPRE1" + bytes(309 if fields["kind"] == 0 else 277))
    raw[10:12] = b"\x01\x01"
    for name, offset, width, kind in FIELD_LAYOUT:
        if name == "amountLEHex" and fields["kind"] == 1:
            assert fields[name] == "00" * 32
            continue
        value = bytes.fromhex(fields[name]) if kind == "bytes" else int(fields[name]).to_bytes(width, "little")
        assert len(value) == width
        raw[offset:offset + width] = value
    assert decode_intent(bytes(raw)) == fields
    return bytes(raw)


def signing_digest(raw: bytes) -> bytes:
    decode_intent(raw)
    return keccak256(SIG_DOMAIN + b"\x01\x00\x01\x00" + len(raw).to_bytes(4, "little") + raw)


def public_key(point: tuple) -> bytes:
    x, y = point
    if not (0 <= x < P and 0 <= y < P) or point == (0, 0) or (y * y - x * x * x - 7) % P:
        raise Refusal("RECOVERY")
    return b"\x04" + x.to_bytes(32, "big") + y.to_bytes(32, "big")


def make_envelope(raw: bytes, signature: bytes) -> bytes:
    assert len(signature) == 65
    return ENVELOPE_DOMAIN + b"\x01\x00\x01\x00" + len(raw).to_bytes(4, "little") + raw + signature


def verify_envelope(envelope: bytes, limit: int, secp) -> dict:
    if type(limit) is not int or not (0 < limit <= 398):
        raise Refusal("LIMIT_CONFIG")
    if len(envelope) > limit:
        raise Refusal("LIMIT_INPUT")
    if len(envelope) < 16:
        raise Refusal("TRUNCATED")
    if envelope[:8] != ENVELOPE_DOMAIN:
        raise Refusal("DOMAIN")
    if int.from_bytes(envelope[8:10], "little") != 1:
        raise Refusal("VERSION")
    if int.from_bytes(envelope[10:12], "little") != 1:
        raise Refusal("SUITE")
    length = int.from_bytes(envelope[12:16], "little")
    if length not in (285, 317):
        raise Refusal("RAW_LENGTH")
    expected = 16 + length + 65
    if len(envelope) < expected:
        raise Refusal("TRUNCATED")
    if len(envelope) > expected:
        raise Refusal("TRAILING")
    raw = envelope[16:16 + length]
    fields = decode_intent(raw)
    signature = envelope[-65:]
    r, s = int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:64], "big")
    if not 0 < r < N:
        raise Refusal("R_RANGE")
    if not 0 < s < N:
        raise Refusal("S_RANGE")
    if s > N // 2:
        raise Refusal("HIGH_S")
    parity = signature[64]
    if parity not in (0, 1):
        raise Refusal("RECOVERY_ID")
    digest = signing_digest(raw)
    try:
        pub = public_key(secp.ecdsa_raw_recover(digest, (27 + parity, r, s)))
    except (ValueError, Refusal):
        raise Refusal("RECOVERY") from None
    address = keccak256(pub[1:])[-20:]
    if address.hex() != fields["senderHex"]:
        raise Refusal("SIGNER_MISMATCH")
    return {
        "fields": fields, "rawHex": raw.hex(), "publicKeyHex": pub.hex(),
        "addressHex": address.hex(), "signatureHex": signature.hex(),
        "signingDigestHex": digest.hex(), "candidateTxIDHex": keccak256(ID_DOMAIN + envelope).hex(),
    }


def anchor_check(secp) -> None:
    assert N == secp.N and P == secp.P
    assert keccak256(b"").hex() == ANCHORS["keccakEmptyHex"]
    assert keccak256(b"abc").hex() == ANCHORS["keccakAbcHex"]
    for scalar in (1, 2):
        pub = public_key(secp.privtopub(scalar.to_bytes(32, "big")))
        assert pub.hex() == ANCHORS[f"scalar{scalar}PublicKeyHex"]
        assert keccak256(pub[1:])[-20:].hex() == ANCHORS[f"scalar{scalar}AddressHex"]


def generate(secp) -> dict:
    old = json.loads(OLD_CORPUS.read_text(encoding="utf-8"))
    fixtures = []
    for index, item in enumerate(old["statements"]):
        scalar = 1 if index < 2 else 2
        fields = deepcopy(item["fields"])
        fields["senderHex"] = ANCHORS[f"scalar{scalar}AddressHex"]
        raw = encode_intent(fields)
        v, r, s = secp.ecdsa_raw_sign(signing_digest(raw), scalar.to_bytes(32, "big"))
        assert v in (27, 28) and 0 < r < N and 0 < s <= N // 2
        signature = r.to_bytes(32, "big") + s.to_bytes(32, "big") + bytes([v - 27])
        envelope = make_envelope(raw, signature)
        fixtures.append({"id": item["id"], "publicTestScalar": str(scalar), "envelopeHex": envelope.hex(), **verify_envelope(envelope, 398, secp)})
    cases = []

    def add(name: str, envelope: bytes, code: str, limit: int = 398, tampered: str | None = None):
        case = {"id": name, "maxEnvelopeBytes": limit, "envelopeHex": envelope.hex(), "expectedCode": code, "expected": None}
        if code == "OK":
            case["expected"] = verify_envelope(envelope, limit, secp)
        if tampered is not None:
            case["tamperedField"] = tampered
        cases.append(case)

    for fixture in fixtures:
        add("valid-" + fixture["id"], bytes.fromhex(fixture["envelopeHex"]), "OK")
    base = bytes.fromhex(fixtures[1]["envelopeHex"])
    close = bytes.fromhex(fixtures[2]["envelopeHex"])

    def patch(source: bytes, offset: int, value: bytes) -> bytes:
        result = bytearray(source)
        result[offset:offset + len(value)] = value
        return bytes(result)

    for name, offset, _width, _kind in FIELD_LAYOUT:
        changed = patch(base, 16 + offset, bytes([base[16 + offset] ^ 1]))
        if name == "version":
            code = "INTENT_VERSION"
        elif name == "kind":
            changed = patch(base, 16 + offset, b"\xff")
            code = "INTENT_KIND"
        else:
            code = "SIGNER_MISMATCH"
        add("tamper-" + name, changed, code, tampered=name)
    sig_start = len(base) - 65
    r = int.from_bytes(base[sig_start:sig_start + 32], "big")
    s = int.from_bytes(base[sig_start + 32:sig_start + 64], "big")
    for name, offset, value, code in (
        ("r-zero", sig_start, 0, "R_RANGE"), ("r-order", sig_start, N, "R_RANGE"),
        ("s-zero", sig_start + 32, 0, "S_RANGE"), ("s-order", sig_start + 32, N, "S_RANGE"),
        ("s-malleable-high", sig_start + 32, N - s, "HIGH_S"),
        ("s-above-half", sig_start + 32, N // 2 + 1, "HIGH_S"),
    ):
        add(name, patch(base, offset, value.to_bytes(32, "big")), code)
    for parity in (27, 28, 2, 255):
        add("parity-" + str(parity), base[:-1] + bytes([parity]), "RECOVERY_ID")
    add("parity-flipped", base[:-1] + bytes([base[-1] ^ 1]), "SIGNER_MISMATCH")
    add("outer-domain", patch(base, 0, b"X"), "DOMAIN")
    add("outer-version", patch(base, 8, b"\x02\x00"), "VERSION")
    add("outer-suite", patch(base, 10, b"\x02\x00"), "SUITE")
    add("raw-length-284", patch(base, 12, (284).to_bytes(4, "little")), "RAW_LENGTH")
    add("header-15", base[:15], "TRUNCATED")
    add("body-one-short", base[:-1], "TRUNCATED")
    add("close-trailing", close + b"\x00", "TRAILING")
    for name, offset, value, code in (
        ("inner-domain", 0, b"X", "INTENT_DOMAIN"),
        ("inner-purpose", 10, b"\x02", "INTENT_PURPOSE"),
        ("inner-entry", 11, b"\x02", "INTENT_ENTRY"),
        ("inner-kind", 12, b"\xff", "INTENT_KIND"),
    ):
        add(name, patch(base, 16 + offset, value), code)
    for limit in (0, -1, 399):
        add("bad-budget-" + str(limit), b"", "LIMIT_CONFIG", limit)
    add("input-budget", base, "LIMIT_INPUT", 1)
    add("input-before-domain", patch(base, 0, b"X"), "LIMIT_INPUT", 397)
    add("domain-before-version", patch(patch(base, 0, b"X"), 8, b"\x02"), "DOMAIN")
    add("version-before-suite", patch(patch(base, 8, b"\x02"), 10, b"\x02"), "VERSION")
    add("raw-length-before-truncation", patch(base[:16], 12, (284).to_bytes(4, "little")), "RAW_LENGTH")
    add("trailing-before-intent", patch(close + b"\x00", 16, b"X"), "TRAILING")
    add("intent-before-r", patch(patch(base, 16, b"X"), sig_start, bytes(32)), "INTENT_DOMAIN")
    add("r-before-s", patch(patch(base, sig_start, bytes(32)), sig_start + 32, bytes(32)), "R_RANGE")
    add("s-before-parity", patch(base[:-1] + b"\xff", sig_start + 32, bytes(32)), "S_RANGE")
    add("high-s-before-parity", patch(base[:-1] + b"\xff", sig_start + 32, (N - s).to_bytes(32, "big")), "HIGH_S")
    non_residue = next(x for x in range(1, 100) if pow((x**3 + 7) % P, (P - 1) // 2, P) == P - 1)
    invalid_point = patch(base, sig_start, non_residue.to_bytes(32, "big"))
    add("parity-before-recovery", invalid_point[:-1] + b"\xff", "RECOVERY_ID")
    add("nonrecoverable-point", invalid_point, "RECOVERY")
    raw = bytes.fromhex(fixtures[1]["rawHex"])
    v2, r2, s2 = secp.ecdsa_raw_sign(signing_digest(raw), (2).to_bytes(32, "big"))
    foreign_sig = r2.to_bytes(32, "big") + s2.to_bytes(32, "big") + bytes([v2 - 27])
    add("foreign-key-same-raw", make_envelope(raw, foreign_sig), "SIGNER_MISMATCH")
    add("valid-tight-close-budget", close, "OK", 366)
    add("over-hard-input-before-trailing", base + b"\x00", "LIMIT_INPUT")
    digests = []

    def digest_case(name: str, raw_bytes: bytes, code: str):
        digests.append({"id": name, "rawHex": raw_bytes.hex(), "expectedCode": code, "expectedDigestHex": signing_digest(raw_bytes).hex() if code == "OK" else None})

    digest_case("digest-transfer", raw, "OK")
    close_raw = bytes.fromhex(fixtures[2]["rawHex"])
    digest_case("digest-close", close_raw, "OK")
    digest_case("digest-empty", b"", "INTENT_TRUNCATED")
    digest_case("digest-over-hard-input", raw + b"\x00", "INTENT_LIMIT_INPUT")
    for name, offset, value, code in (
        ("digest-domain-before-version", 0, b"X", "INTENT_DOMAIN"),
        ("digest-version", 8, b"\x02", "INTENT_VERSION"),
        ("digest-purpose", 10, b"\x02", "INTENT_PURPOSE"),
        ("digest-entry", 11, b"\x02", "INTENT_ENTRY"),
        ("digest-kind", 12, b"\xff", "INTENT_KIND"),
    ):
        changed = patch(raw, offset, value)
        if offset == 0:
            changed = patch(changed, 8, b"\x02")
        digest_case(name, changed, code)
    digest_case("digest-close-trailing", close_raw + b"\x00", "INTENT_TRAILING")
    return {
        "format": FORMAT, "version": VERSION,
        "contract": {
            "meaning": "isolated public signature/control proof only; no funds, acceptance, signing authority, state or finality",
            "signingDomain": SIG_DOMAIN.decode(), "envelopeDomain": ENVELOPE_DOMAIN.decode(), "idDomain": ID_DOMAIN.decode(),
            "version": 1, "suite": 1, "hash": "legacy-keccak-256", "headerBytes": 16,
            "signatureBytes": 65, "rawLengths": [285, 317], "envelopeLengths": [366, 398],
            "maxEnvelopeBytes": 398, "scalarByteOrder": "big", "headerIntegerByteOrder": "little",
            "acceptedParity": [0, 1], "rejectHighS": True, "recoveryXIsR": True,
            "publicKeyBytes": 65, "addressBytes": 20, "curveOrderHex": f"{N:064x}",
            "errorOrder": ERROR_ORDER,
        },
        "fieldLayout": [{"name": name, "rawOffset": offset, "bytes": width, "kind": kind} for name, offset, width, kind in FIELD_LAYOUT],
        "anchors": ANCHORS, "fixtures": fixtures, "verifyCases": cases, "digestCases": digests,
    }


def replay(corpus: dict, secp) -> dict:
    anchor_check(secp)
    assert corpus["format"] == FORMAT and corpus["version"] == VERSION
    assert corpus["anchors"] == ANCHORS
    assert len(corpus["fixtures"]) == 4
    assert {case["tamperedField"] for case in corpus["verifyCases"] if "tamperedField" in case} == {field[0] for field in FIELD_LAYOUT}
    for fixture in corpus["fixtures"]:
        actual = verify_envelope(bytes.fromhex(fixture["envelopeHex"]), 398, secp)
        assert actual == {name: fixture[name] for name in actual}
    counts = {"verify": len(corpus["verifyCases"]), "digest": len(corpus["digestCases"]), "positive": 0, "refused": 0, "anchors": len(ANCHORS)}
    for case in corpus["verifyCases"]:
        try:
            actual = verify_envelope(bytes.fromhex(case["envelopeHex"]), case["maxEnvelopeBytes"], secp)
            assert case["expectedCode"] == "OK", case["id"]
            assert actual == case["expected"], case["id"]
            counts["positive"] += 1
        except Refusal as error:
            assert error.code == case["expectedCode"] and case["expected"] is None, case["id"]
            counts["refused"] += 1
    for case in corpus["digestCases"]:
        try:
            actual = signing_digest(bytes.fromhex(case["rawHex"])).hex()
            assert case["expectedCode"] == "OK" and actual == case["expectedDigestHex"], case["id"]
            counts["positive"] += 1
        except Refusal as error:
            assert error.code == case["expectedCode"] and case["expectedDigestHex"] is None, case["id"]
            counts["refused"] += 1
    return counts


def binding(path: Path) -> dict:
    value = path.read_bytes()
    return {"path": str(path.resolve()), "bytes": len(value), "rawSha256": hashlib.sha256(value).hexdigest(), "sha256LF": hashlib.sha256(value.replace(b"\r\n", b"\n")).hexdigest()}


def runtime_capture(library_root: Path) -> dict:
    modules = []
    for name, module in sorted(sys.modules.items()):
        raw = getattr(module, "__file__", None)
        if raw is not None and Path(raw).is_file():
            modules.append({"module": name, **binding(Path(raw))})
    top_names = {name.partition(".")[0] for name in sys.modules}
    distributions = []
    for dist in importlib.metadata.distributions(path=[str(library_root)]):
        tops = (dist.read_text("top_level.txt") or "").split()
        if any(top in top_names for top in tops) or dist.metadata["Name"].lower().replace("_", "-") == "py-ecc":
            distributions.append({"name": dist.metadata["Name"], "version": dist.version, "metadataPath": str(dist._path)})
    return {
        "pythonVersion": sys.version, "executable": binding(Path(sys.executable)),
        "libraryRoot": str(library_root.resolve()), "actualLoadedFiles": modules,
        "providerVersions": sorted(distributions, key=lambda item: item["name"]),
        "keccakProvider": "new independent Python stdlib implementation in this source; no installed Crypto backend",
    }


def write_json_exclusive(path: Path, value: dict):
    with path.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library-root", required=True)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    library = Path(args.library_root).resolve()
    output = Path(args.output).resolve()
    assert library.is_dir() and output.parent.is_dir() and not output.exists()
    if args.generate:
        assert not CORPUS.exists()
        snapshot = output.parent / "generation-source.py.snapshot"
        with snapshot.open("xb") as stream:
            stream.write(Path(__file__).read_bytes())
    sys.path.insert(0, str(library))
    import py_ecc
    import py_ecc.secp256k1 as secp
    started = time.time()
    anchor_check(secp)
    corpus = generate(secp) if args.generate else json.loads(CORPUS.read_text(encoding="utf-8"))
    counts = replay(corpus, secp)
    if args.generate:
        write_json_exclusive(CORPUS, corpus)
        with (output.parent / "generation-corpus.json.snapshot").open("xb") as stream:
            stream.write(CORPUS.read_bytes())
    report = {
        "format": "superfast.f2f3.account-proof-reference-result.v1", "version": VERSION,
        "result": "passed", "actualExitCode": 0, "mode": "generate-and-replay" if args.generate else "fixed-corpus-replay",
        "atUtc": datetime.now(timezone.utc).isoformat(), "elapsedSeconds": round(time.time() - started, 3),
        "command": sys.argv, "provider": "py-ecc==" + py_ecc.__version__, "counts": counts,
        "sourceBindings": [binding(Path(__file__)), binding(CONTRACT), binding(OLD_CORPUS), binding(CORPUS)],
        "runtime": runtime_capture(library),
        "meaning": "independent public mathematical test facts; no production signer, real secret, network or funds authorization",
    }
    write_json_exclusive(output, report)
    print(json.dumps({key: report[key] for key in ("format", "result", "mode", "counts", "elapsedSeconds")}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
