"""Independent recovery facts over explicitly PUBLIC_TEST material only.

This program is not a wallet, secret host, signer, random generator, or funds
interface. It never accepts a mnemonic/key on the command line. Official test
seeds stay in the public corpus; derived private keys and chain codes do not.
Only the written profile, official public vectors, and English words are input.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import hmac
import importlib.util
import json
from pathlib import Path
import re
import sys
import time
import unicodedata

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("wallet-recovery-v0.1.json")
OFFICIAL = Path(__file__).with_name("official-bip39-english-v0.1.json")
WORDS_PATH = ROOT / "tests/protocol/wallet-recovery-candidate/english.txt"
CONTRACT = ROOT / "docs/protocol-freeze/wallet-recovery-profile-candidate.md"
KECCAK_SOURCE = ROOT / "tests/vectors/transactions/account_proof_reference.py"
FORMAT = "superfast.f8.wallet-recovery-vectors.v1"
PROFILE = "superfast.bip39-bip32-evm-address.candidate"
VERSION = 1
N = int("fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141", 16)
P = (1 << 256) - (1 << 32) - 977
G = (int("79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798", 16),
     int("483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8", 16))
PUBLIC_TEST_ENTROPIES = tuple(bytes(range(length)) for length in (16, 20, 24, 28, 32))
PUBLIC_TEST_EMPTY = ""
PUBLIC_TEST_TREZOR = "TREZOR"
PUBLIC_TEST_UNICODE_COMPOSED = "PUBLIC_TEST_caf\u00e9"
PUBLIC_TEST_UNICODE_DECOMPOSED = "PUBLIC_TEST_cafe\u0301"
PUBLIC_TEST_COMPATIBILITY = "PUBLIC_TEST_\u334d\u30ac\u30d0\u30f4\u30a1"
PUBLIC_TEST_UNICODE_15 = "PUBLIC_TEST_\U0001e030"
WORDS = WORDS_PATH.read_text(encoding="utf-8").splitlines()
if len(WORDS) != 2048 or len(set(WORDS)) != 2048 or WORDS[0] != "abandon" or WORDS[-1] != "zoo":
    raise RuntimeError("OFFICIAL_WORDLIST_CONTRACT")
WORD_INDEX = {word: index for index, word in enumerate(WORDS)}
spec = importlib.util.spec_from_file_location("public_test_keccak_reference", KECCAK_SOURCE)
if spec is None or spec.loader is None:
    raise RuntimeError("KECCAK_REFERENCE_LOAD")
keccak_reference = importlib.util.module_from_spec(spec)
spec.loader.exec_module(keccak_reference)
keccak256 = keccak_reference.keccak256


class Refusal(Exception):
    def __init__(self, code: str, details: dict | None = None):
        self.code = code
        self.details = details
        super().__init__(code)


def double(point: tuple[int, int, int]) -> tuple[int, int, int]:
    x, y, z = point
    if z == 0 or y == 0:
        return (0, 1, 0)
    yy = y * y % P
    s = 4 * x * yy % P
    m = 3 * x * x % P
    nx = (m * m - 2 * s) % P
    return nx, (m * (s - nx) - 8 * yy * yy) % P, 2 * y * z % P


def add_affine(point: tuple[int, int, int], q: tuple[int, int]) -> tuple[int, int, int]:
    x, y, z = point
    if z == 0:
        return q[0], q[1], 1
    zz = z * z % P
    h = (q[0] * zz - x) % P
    r = (q[1] * z * zz - y) % P
    if h == 0:
        return double(point) if r == 0 else (0, 1, 0)
    hh = h * h % P
    hhh = h * hh % P
    v = x * hh % P
    nx = (r * r - hhh - 2 * v) % P
    return nx, (r * (v - nx) - y * hhh) % P, z * h % P


def public_point(scalar: int) -> tuple[int, int]:
    if not 0 < scalar < N:
        raise Refusal("DERIVATION_INVALID")
    result = (0, 1, 0)
    for bit in bin(scalar)[2:]:
        result = double(result)
        if bit == "1":
            result = add_affine(result, G)
    x, y, z = result
    inverse = pow(z, -1, P)
    return x * inverse * inverse % P, y * inverse * inverse * inverse % P


def public_bytes(scalar: int) -> bytes:
    x, y = public_point(scalar)
    return b"\x04" + x.to_bytes(32, "big") + y.to_bytes(32, "big")


def compressed_public(scalar: int) -> bytes:
    x, y = public_point(scalar)
    return bytes([2 + (y & 1)]) + x.to_bytes(32, "big")


def mnemonic_from_entropy(entropy: bytes) -> str:
    if len(entropy) not in (16, 20, 24, 28, 32):
        raise Refusal("REFERENCE_ENTROPY")
    checksum_bits = len(entropy) // 4
    checksum = hashlib.sha256(entropy).digest()[0] >> (8 - checksum_bits)
    bits = int.from_bytes(entropy, "big") << checksum_bits | checksum
    count = (len(entropy) * 8 + checksum_bits) // 11
    return " ".join(WORDS[(bits >> (11 * (count - i - 1))) & 2047] for i in range(count))


def validate(raw_mnemonic: bytes, raw_passphrase: bytes, index: int, mnemonic_limit: int, passphrase_limit: int) -> tuple[str, str, bytes]:
    if not 1 <= mnemonic_limit <= 1024 or not 1 <= passphrase_limit <= 1024:
        raise Refusal("LIMIT_CONFIG")
    if len(raw_mnemonic) > mnemonic_limit or len(raw_passphrase) > passphrase_limit:
        raise Refusal("LIMIT_INPUT")
    try:
        mnemonic = raw_mnemonic.decode("utf-8", errors="strict")
        passphrase = raw_passphrase.decode("utf-8", errors="strict")
    except UnicodeDecodeError:
        raise Refusal("TEXT_ENCODING") from None
    if "\0" in mnemonic or "\0" in passphrase:
        raise Refusal("TEXT_ENCODING")
    mnemonic = unicodedata.normalize("NFKD", mnemonic)
    passphrase = unicodedata.normalize("NFKD", passphrase)
    if len(mnemonic.encode("utf-8")) > mnemonic_limit or len(passphrase.encode("utf-8")) > passphrase_limit:
        raise Refusal("LIMIT_NORMALIZED")
    if re.fullmatch(r"[a-z]+(?: [a-z]+)*", mnemonic) is None:
        raise Refusal("MNEMONIC_FORMAT")
    words = mnemonic.split(" ")
    if len(words) not in (12, 15, 18, 21, 24):
        raise Refusal("MNEMONIC_COUNT")
    if any(word not in WORD_INDEX for word in words):
        raise Refusal("MNEMONIC_WORD")
    total = 0
    for word in words:
        total = total << 11 | WORD_INDEX[word]
    entropy_bits = len(words) * 11 * 32 // 33
    checksum_bits = entropy_bits // 32
    entropy = (total >> checksum_bits).to_bytes(entropy_bits // 8, "big")
    checksum = hashlib.sha256(entropy).digest()[0] >> (8 - checksum_bits)
    if total & ((1 << checksum_bits) - 1) != checksum:
        raise Refusal("MNEMONIC_CHECKSUM")
    if not 0 <= index < (1 << 31):
        raise Refusal("INDEX")
    return mnemonic, passphrase, entropy


def seed(mnemonic: str, passphrase: str) -> bytes:
    return hashlib.pbkdf2_hmac("sha512", mnemonic.encode("utf-8"), b"mnemonic" + passphrase.encode("utf-8"), 2048, 64)


def master(value: bytes) -> tuple[int, bytes]:
    hashed = hmac.digest(b"Bitcoin seed", value, "sha512")
    scalar = int.from_bytes(hashed[:32], "big")
    if not 0 < scalar < N:
        raise Refusal("DERIVATION_INVALID")
    return scalar, hashed[32:]


def child(scalar: int, chain_code: bytes, index: int) -> tuple[int, bytes]:
    data = b"\0" + scalar.to_bytes(32, "big") if index >= (1 << 31) else compressed_public(scalar)
    hashed = hmac.digest(chain_code, data + index.to_bytes(4, "big"), "sha512")
    tweak = int.from_bytes(hashed[:32], "big")
    result = (tweak + scalar) % N
    if tweak >= N or result == 0:
        raise Refusal("DERIVATION_INVALID")
    return result, hashed[32:]


def branch(value: bytes) -> tuple[int, bytes]:
    scalar, chain_code = master(value)
    for index in (44 | (1 << 31), 60 | (1 << 31), 1 << 31, 0):
        scalar, chain_code = child(scalar, chain_code, index)
    return scalar, chain_code


def derive(raw_mnemonic: bytes, raw_passphrase: bytes, index: int, mnemonic_limit: int = 1024, passphrase_limit: int = 1024) -> dict:
    mnemonic, passphrase, _ = validate(raw_mnemonic, raw_passphrase, index, mnemonic_limit, passphrase_limit)
    scalar, chain_code = branch(seed(mnemonic, passphrase))
    scalar, _ = child(scalar, chain_code, index)
    public = public_bytes(scalar)
    return {"profile": PROFILE, "version": VERSION, "path": f"m/44'/60'/0'/0/{index}", "publicKeyHex": public.hex(), "addressHex": keccak256(public[1:])[-20:].hex()}


def binding(path: Path) -> dict:
    value = path.read_bytes()
    return {"path": str(path), "bytes": len(value), "rawSha256": hashlib.sha256(value).hexdigest(), "sha256LF": hashlib.sha256(value.replace(b"\r\n", b"\n").replace(b"\r", b"\n")).hexdigest()}


def anchors() -> list[dict]:
    if keccak256(b"").hex() != "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470" or keccak256(b"abc").hex() != "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45":
        raise Refusal("KECCAK_PUBLIC_ANCHOR")
    if public_bytes(1).hex() != keccak_reference.ANCHORS["scalar1PublicKeyHex"] or public_bytes(2).hex() != keccak_reference.ANCHORS["scalar2PublicKeyHex"]:
        raise Refusal("CURVE_PUBLIC_ANCHOR")
    official = json.loads(OFFICIAL.read_text(encoding="utf-8"))
    if official["publicTestDataOnly"] is not True or len(official["vectors"]) != 24 or official["passphrase"] != PUBLIC_TEST_TREZOR:
        raise Refusal("OFFICIAL_CORPUS_CONTRACT")
    result = []
    for item in official["vectors"]:
        entropy = bytes.fromhex(item["entropyHex"])
        if mnemonic_from_entropy(entropy) != item["mnemonic"]:
            raise Refusal("OFFICIAL_MNEMONIC_ANCHOR")
        mnemonic, passphrase, decoded_entropy = validate(item["mnemonic"].encode(), PUBLIC_TEST_TREZOR.encode(), 0, 1024, 1024)
        if decoded_entropy != entropy or seed(mnemonic, passphrase).hex() != item["seedHex"]:
            raise Refusal("OFFICIAL_SEED_ANCHOR")
        result.append({"id": item["id"], "publicTestDataOnly": True, "entropyHex": item["entropyHex"], "mnemonic": item["mnemonic"], "passphrase": PUBLIC_TEST_TREZOR, "seedHex": item["seedHex"]})
    return result


def build_cases(official_anchors: list[dict]) -> tuple[list[dict], list[dict]]:
    cases = []
    def add(case_id: str, mnemonic: str | bytes, passphrase: str | bytes = PUBLIC_TEST_EMPTY, index: int = 0, mnemonic_limit: int = 1024, passphrase_limit: int = 1024, expected_code: str = "OK", **metadata) -> None:
        raw_mnemonic = mnemonic.encode("utf-8") if isinstance(mnemonic, str) else mnemonic
        raw_passphrase = passphrase.encode("utf-8") if isinstance(passphrase, str) else passphrase
        expected = None
        try:
            expected = derive(raw_mnemonic, raw_passphrase, index, mnemonic_limit, passphrase_limit)
            actual_code = "OK"
        except Refusal as refusal:
            actual_code = refusal.code
        if actual_code != expected_code:
            raise Refusal("REFERENCE_CASE_ORDER", {"caseID": case_id, "actualCode": actual_code, "expectedCode": expected_code})
        cases.append({"id": case_id, "publicTestDataOnly": True, "mnemonicHex": raw_mnemonic.hex(), "passphraseHex": raw_passphrase.hex(), "index": index, "maxMnemonicBytes": mnemonic_limit, "maxPassphraseBytes": passphrase_limit, "expectedCode": expected_code, "expected": expected, **metadata})
    for item in official_anchors:
        add(item["id"] + "-path-zero", item["mnemonic"], PUBLIC_TEST_TREZOR)
    for entropy in PUBLIC_TEST_ENTROPIES:
        phrase = mnemonic_from_entropy(entropy)
        for pass_id, passphrase in (("empty", PUBLIC_TEST_EMPTY), ("trezor", PUBLIC_TEST_TREZOR)):
            add(f"public-{len(phrase.split())}-words-{pass_id}", phrase, passphrase)
    public_phrase = official_anchors[0]["mnemonic"]
    add("public-empty-pass-index-zero", public_phrase)
    add("public-empty-pass-index-one", public_phrase, index=1)
    add("public-empty-pass-index-boundary", public_phrase, index=(1 << 31) - 1)
    add("public-unicode-pass-composed", public_phrase, PUBLIC_TEST_UNICODE_COMPOSED)
    add("public-unicode-pass-decomposed", public_phrase, PUBLIC_TEST_UNICODE_DECOMPOSED)
    add("public-compatibility-pass", public_phrase, PUBLIC_TEST_COMPATIBILITY)
    add("public-compatibility-pass-normalized", public_phrase, unicodedata.normalize("NFKD", PUBLIC_TEST_COMPATIBILITY))
    add("public-unicode15-pass", public_phrase, PUBLIC_TEST_UNICODE_15)
    add("public-unicode15-pass-normalized", public_phrase, unicodedata.normalize("NFKD", PUBLIC_TEST_UNICODE_15))
    fullwidth = "".join(chr(ord(ch) + 0xFEE0) if "a" <= ch <= "z" else ch for ch in public_phrase)
    add("public-fullwidth-mnemonic-equivalent", fullwidth)
    add("public-nbsp-mnemonic-equivalent", public_phrase.replace(" ", "\u00a0"))
    for case_id, passphrase in (("public-pass-leading-space", " PUBLIC_TEST"), ("public-pass-trailing-space", "PUBLIC_TEST "), ("public-pass-uppercase", "PUBLIC_TEST"), ("public-pass-lowercase", "public_test"), ("public-pass-newline-preserved", "PUBLIC_TEST\n")):
        add(case_id, public_phrase, passphrase)
    add("public-exact-raw-mnemonic-budget", public_phrase, mnemonic_limit=len(public_phrase.encode()))
    add("public-exact-passphrase-budget", public_phrase, PUBLIC_TEST_TREZOR, passphrase_limit=6)
    scalar, chain_code = branch(seed(public_phrase, PUBLIC_TEST_EMPTY))
    found = None
    for index in range(1024):
        value, _ = child(scalar, chain_code, index)
        if value.to_bytes(32, "big")[0] == 0:
            found = index
            break
    if found is None:
        raise Refusal("PUBLIC_TEST_LEADING_ZERO_NOT_FOUND")
    add("public-leading-zero-derived-scalar", public_phrase, index=found, leadingZeroSerializationExercised=True)
    for case_id, phrase in (("format-empty", ""), ("format-leading-space", " " + public_phrase), ("format-trailing-space", public_phrase + " "), ("format-double-space", public_phrase.replace(" ", "  ", 1)), ("format-tab", public_phrase.replace(" ", "\t", 1)), ("format-newline", public_phrase + "\n"), ("format-cr", public_phrase + "\r"), ("format-upper-case", public_phrase.upper()), ("format-uppercase-fullwidth", fullwidth.upper()), ("format-punctuation", public_phrase + ".")):
        add(case_id, phrase, expected_code="MNEMONIC_FORMAT")
    add("count-eleven", " ".join(public_phrase.split()[:-1]), expected_code="MNEMONIC_COUNT")
    add("count-thirteen", public_phrase + " abandon", expected_code="MNEMONIC_COUNT")
    add("word-unknown", "unknownword " + " ".join(public_phrase.split()[1:]), expected_code="MNEMONIC_WORD")
    add("checksum-wrong", " ".join(public_phrase.split()[:-1]) + " abandon", expected_code="MNEMONIC_CHECKSUM")
    for case_id, mnemonic, passphrase in (("utf8-mnemonic-invalid", b"\xff", b""), ("utf8-passphrase-invalid", public_phrase.encode(), b"\xff"), ("utf8-overlong", b"\xc0\xaf", b""), ("utf8-surrogate", public_phrase.encode(), b"\xed\xa0\x80"), ("nul-mnemonic", public_phrase.encode() + b"\0", b""), ("nul-passphrase", public_phrase.encode(), b"PUBLIC\0TEST")):
        add(case_id, mnemonic, passphrase, expected_code="TEXT_ENCODING")
    add("limits-mnemonic-zero", public_phrase, mnemonic_limit=0, expected_code="LIMIT_CONFIG")
    add("limits-passphrase-zero", public_phrase, passphrase_limit=0, expected_code="LIMIT_CONFIG")
    add("limits-mnemonic-over-cap", public_phrase, mnemonic_limit=1025, expected_code="LIMIT_CONFIG")
    add("limits-passphrase-over-cap", public_phrase, passphrase_limit=1025, expected_code="LIMIT_CONFIG")
    add("raw-mnemonic-budget", public_phrase, mnemonic_limit=len(public_phrase.encode()) - 1, expected_code="LIMIT_INPUT")
    add("raw-passphrase-budget", public_phrase, PUBLIC_TEST_TREZOR, passphrase_limit=5, expected_code="LIMIT_INPUT")
    add("raw-budget-before-encoding", b"\xff" * 33, mnemonic_limit=32, expected_code="LIMIT_INPUT")
    add("normalized-passphrase-budget", public_phrase, "\u334d", passphrase_limit=3, expected_code="LIMIT_NORMALIZED")
    add("normalized-mnemonic-before-format", "\u2167", mnemonic_limit=3, expected_code="LIMIT_NORMALIZED")
    add("index-hardening-boundary", public_phrase, index=1 << 31, expected_code="INDEX")
    add("index-max-uint32", public_phrase, index=(1 << 32) - 1, expected_code="INDEX")
    add("order-format-before-index", public_phrase + "\n", index=1 << 31, expected_code="MNEMONIC_FORMAT")
    add("order-count-before-index", "abandon", index=1 << 31, expected_code="MNEMONIC_COUNT")
    add("order-word-before-index", "unknownword " + " ".join(public_phrase.split()[1:]), index=1 << 31, expected_code="MNEMONIC_WORD")
    add("order-checksum-before-index", " ".join(public_phrase.split()[:-1]) + " abandon", index=1 << 31, expected_code="MNEMONIC_CHECKSUM")
    relations = [
        {"relation": "equalIdentity", "ids": ["public-unicode-pass-composed", "public-unicode-pass-decomposed"]},
        {"relation": "equalIdentity", "ids": ["public-compatibility-pass", "public-compatibility-pass-normalized"]},
        {"relation": "equalIdentity", "ids": ["public-unicode15-pass", "public-unicode15-pass-normalized"]},
        {"relation": "equalIdentity", "ids": ["public-empty-pass-index-zero", "public-fullwidth-mnemonic-equivalent", "public-nbsp-mnemonic-equivalent"]},
        {"relation": "differentAddress", "ids": ["public-empty-pass-index-zero", "official-english-00-path-zero", "public-empty-pass-index-one", "public-empty-pass-index-boundary"]},
        {"relation": "differentAddress", "ids": ["public-pass-leading-space", "public-pass-trailing-space", "public-pass-uppercase", "public-pass-lowercase", "public-pass-newline-preserved"]},
    ]
    return cases, relations


def check_relations(cases: list[dict], relations: list[dict]) -> None:
    lookup = {case["id"]: case for case in cases}
    if len(lookup) != len(cases):
        raise Refusal("REFERENCE_DUPLICATE_ID")
    for relation in relations:
        identities = [lookup[case_id]["expected"] for case_id in relation["ids"]]
        if any(identity is None for identity in identities):
            raise Refusal("REFERENCE_RELATION_REFUSAL")
        if relation["relation"] == "equalIdentity":
            if any(identity != identities[0] for identity in identities):
                raise Refusal("REFERENCE_EQUIVALENCE")
        elif len({identity["addressHex"] for identity in identities}) != len(identities):
            raise Refusal("REFERENCE_DIFFERENCE")


def run(generate: bool) -> dict:
    started = time.monotonic()
    if unicodedata.unidata_version != "15.0.0":
        raise Refusal("UNICODE_VERSION")
    official_anchors = anchors()
    sources = [binding(path) for path in (Path(__file__), CONTRACT, OFFICIAL, WORDS_PATH, KECCAK_SOURCE)]
    if generate:
        cases, relations = build_cases(official_anchors)
        check_relations(cases, relations)
        corpus = {"format": FORMAT, "version": "0.1.0", "publicTestDataOnly": True, "generatedAtUtc": datetime.now(timezone.utc).isoformat(), "profile": PROFILE, "identityVersion": VERSION, "unicodeVersion": unicodedata.unidata_version, "wordlistSha256": hashlib.sha256(WORDS_PATH.read_bytes()).hexdigest(), "sourceInputs": sources, "officialAnchors": official_anchors, "cases": cases, "relations": relations, "meaning": "explicit public test recovery identity only; no private key output, wallet host, signature, chain account, or funds authority", "rareDerivationFailures": "Private deterministic provider seams must test rare invalid master/child cases; no mnemonic fixture claims to trigger them."}
        with CORPUS.open("x", encoding="utf-8", newline="\n") as output:
            json.dump(corpus, output, ensure_ascii=True, indent=2)
            output.write("\n")
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
        if corpus["format"] != FORMAT or corpus["publicTestDataOnly"] is not True or corpus["officialAnchors"] != official_anchors:
            raise Refusal("REFERENCE_CORPUS_CONTRACT")
        for case in corpus["cases"]:
            if case["publicTestDataOnly"] is not True:
                raise Refusal("REFERENCE_NONPUBLIC_INPUT")
            try:
                identity = derive(bytes.fromhex(case["mnemonicHex"]), bytes.fromhex(case["passphraseHex"]), case["index"], case["maxMnemonicBytes"], case["maxPassphraseBytes"])
                code = "OK"
            except Refusal as refusal:
                identity, code = None, refusal.code
            if code != case["expectedCode"] or identity != case["expected"]:
                raise Refusal("REFERENCE_FIXED_FACT_MISMATCH")
        check_relations(corpus["cases"], corpus["relations"])
    if sources != [binding(path) for path in (Path(__file__), CONTRACT, OFFICIAL, WORDS_PATH, KECCAK_SOURCE)]:
        raise Refusal("REFERENCE_SOURCE_CHANGED")
    positives = sum(case["expectedCode"] == "OK" for case in corpus["cases"])
    loaded_python_files = sorted({Path(module.__file__) for module in sys.modules.values() if getattr(module, "__file__", None) and Path(module.__file__).is_file()})
    return {"format": "superfast.f8.wallet-recovery-reference-result.v1", "atUtc": datetime.now(timezone.utc).isoformat(), "mode": "generate" if generate else "verify", "result": "passed", "publicTestDataOnly": True, "counts": {"cases": len(corpus["cases"]), "positive": positives, "refused": len(corpus["cases"]) - positives, "officialAnchors": len(official_anchors), "keccakAnchors": 2, "curveAnchors": 2, "relations": len(corpus["relations"])}, "sourceBindings": sources, "corpusBinding": binding(CORPUS), "runtime": {"version": sys.version, "executable": binding(Path(sys.executable)), "unicodeVersion": unicodedata.unidata_version, "loadedPythonFiles": [binding(path) for path in loaded_python_files]}, "elapsedSeconds": time.monotonic() - started}


def extend_normalization() -> dict:
    """Compute only new PUBLIC_TEST NFKD edges, retaining all prior objects.

    This mode does not call anchors(), build_cases(), or replay prior cases.
    The root already preserved the passed source and formatted corpus snapshot.
    """
    started = time.monotonic()
    if unicodedata.unidata_version != "15.0.0":
        raise Refusal("UNICODE_VERSION")
    before_binding = binding(CORPUS)
    corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    if corpus.get("format") != FORMAT or corpus.get("publicTestDataOnly") is not True or "normalizationExtension" in corpus:
        raise Refusal("REFERENCE_EXTENSION_BASE")
    old_cases = corpus["cases"]
    old_relations = corpus["relations"]
    old_anchors = corpus["officialAnchors"]
    if len(old_cases) != 88 or len(old_relations) != 6 or len(old_anchors) != 24:
        raise Refusal("REFERENCE_EXTENSION_COUNTS")
    old_objects_json = json.dumps([old_cases, old_relations, old_anchors], sort_keys=True, separators=(",", ":"))
    mnemonic = old_anchors[0]["mnemonic"]
    prefix = "PUBLIC_TEST_a"
    specs = [
        ("public-pure-nfkd-31-nonstarters", prefix + "\u0301" * 31, prefix + "\u0301" * 31),
        ("public-pure-nfkd-32-nonstarters", prefix + "\u0301" * 32, prefix + "\u0301" * 32),
        ("public-explicit-cgj-31-nonstarters", prefix + "\u0301" * 30 + "\u034f\u0301", prefix + "\u0301" * 30 + "\u034f\u0301"),
        ("public-explicit-cgj-32-nonstarters", prefix + "\u0301" * 30 + "\u034f\u0301\u0301", prefix + "\u0301" * 30 + "\u034f\u0301\u0301"),
        ("public-cross-rune-ccc-unsorted", prefix + "\u0315\u0300", prefix + "\u0300\u0315"),
        ("public-cross-rune-ccc-sorted", prefix + "\u0300\u0315", prefix + "\u0300\u0315"),
        ("public-equal-ccc-acute-grave", prefix + "\u0301\u0300", prefix + "\u0301\u0300"),
        ("public-equal-ccc-grave-acute", prefix + "\u0300\u0301", prefix + "\u0300\u0301"),
        ("public-user-cgj-reorder-barrier-first", prefix + "\u0315\u034f\u0300", prefix + "\u0315\u034f\u0300"),
        ("public-user-cgj-reorder-barrier-second", prefix + "\u0300\u034f\u0315", prefix + "\u0300\u034f\u0315"),
    ]
    additions = []
    for case_id, public_passphrase, expected_normalized in specs:
        normalized = unicodedata.normalize("NFKD", public_passphrase)
        if normalized != expected_normalized or normalized.count("\u034f") != public_passphrase.count("\u034f"):
            raise Refusal("REFERENCE_PURE_NFKD_ASSERTION", {"caseID": case_id})
        raw_mnemonic = mnemonic.encode("utf-8")
        raw_passphrase = public_passphrase.encode("utf-8")
        identity = derive(raw_mnemonic, raw_passphrase, 0)
        additions.append({"id": case_id, "publicTestDataOnly": True, "mnemonicHex": raw_mnemonic.hex(), "passphraseHex": raw_passphrase.hex(), "index": 0, "maxMnemonicBytes": 1024, "maxPassphraseBytes": 1024, "expectedCode": "OK", "expected": identity, "normalizationEdgeOnly": True, "expectedNormalizedPassphraseHex": normalized.encode("utf-8").hex(), "explicitCGJCount": public_passphrase.count("\u034f"), "generatedCGJCount": 0})
    relations = [
        {"relation": "differentAddress", "ids": ["public-pure-nfkd-31-nonstarters", "public-explicit-cgj-31-nonstarters"]},
        {"relation": "differentAddress", "ids": ["public-pure-nfkd-32-nonstarters", "public-explicit-cgj-32-nonstarters"]},
        {"relation": "equalIdentity", "ids": ["public-cross-rune-ccc-unsorted", "public-cross-rune-ccc-sorted"]},
        {"relation": "differentAddress", "ids": ["public-equal-ccc-acute-grave", "public-equal-ccc-grave-acute"]},
        {"relation": "differentAddress", "ids": ["public-user-cgj-reorder-barrier-first", "public-user-cgj-reorder-barrier-second", "public-cross-rune-ccc-sorted"]},
    ]
    check_relations(additions, relations)
    if {case["id"] for case in old_cases} & {case["id"] for case in additions}:
        raise Refusal("REFERENCE_EXTENSION_DUPLICATE")
    sources = [binding(path) for path in (Path(__file__), CONTRACT, OFFICIAL, WORDS_PATH, KECCAK_SOURCE)]
    corpus["cases"] = old_cases + additions
    corpus["relations"] = old_relations + relations
    corpus["sourceInputs"] = sources
    corpus["extendedAtUtc"] = datetime.now(timezone.utc).isoformat()
    corpus["normalizationExtension"] = {"profile": "pure Unicode 15 NFKD; no stream-safe CGJ insertion; retain user CGJ", "baseCorpusBinding": before_binding, "oldCasesPreserved": 88, "oldRelationsPreserved": 6, "oldOfficialAnchorsPreserved": 24, "newCaseIDs": [case["id"] for case in additions], "newRelations": len(relations), "oldCasesRecomputed": 0, "officialAnchorsRecomputed": 0, "sourceBindings": sources}
    retained = json.dumps([corpus["cases"][:88], corpus["relations"][:6], corpus["officialAnchors"]], sort_keys=True, separators=(",", ":"))
    if old_objects_json != retained:
        raise Refusal("REFERENCE_OLD_OBJECTS_CHANGED")
    temporary = CORPUS.with_name("wallet-recovery-v0.1.normalization-new.json")
    with temporary.open("x", encoding="utf-8", newline="\n") as output:
        json.dump(corpus, output, ensure_ascii=True, indent=2)
        output.write("\n")
    # Both resolved paths are fixed files in the same owned vectors directory.
    if temporary.resolve().parent != CORPUS.resolve().parent:
        raise Refusal("REFERENCE_OUTPUT_LOCATION")
    temporary.replace(CORPUS)
    if sources != [binding(path) for path in (Path(__file__), CONTRACT, OFFICIAL, WORDS_PATH, KECCAK_SOURCE)]:
        raise Refusal("REFERENCE_SOURCE_CHANGED")
    return {"format": "superfast.f8.wallet-recovery-normalization-extension-result.v1", "atUtc": datetime.now(timezone.utc).isoformat(), "mode": "extend-normalization", "result": "passed", "publicTestDataOnly": True, "counts": {"newCaseDerivations": len(additions), "pureNormalizationAssertions": len(additions), "newRelations": len(relations), "oldCasesPreserved": 88, "oldRelationsPreserved": 6, "oldOfficialAnchorsPreserved": 24, "oldCasesRecomputed": 0, "officialAnchorsRecomputed": 0, "totalCases": len(corpus["cases"]), "totalRelations": len(corpus["relations"])}, "beforeCorpusBinding": before_binding, "corpusBinding": binding(CORPUS), "sourceBindings": sources, "runtime": {"version": sys.version, "executable": binding(Path(sys.executable)), "unicodeVersion": unicodedata.unidata_version}, "elapsedSeconds": time.monotonic() - started}


def extend_starters() -> dict:
    """Only three separately authorized PUBLIC_TEST starter/decomposition facts."""
    started = time.monotonic()
    if unicodedata.unidata_version != "15.0.0":
        raise Refusal("UNICODE_VERSION")
    before_binding = binding(CORPUS)
    corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    if corpus.get("format") != FORMAT or corpus.get("publicTestDataOnly") is not True or "normalizationExtension" not in corpus or "starterExtension" in corpus:
        raise Refusal("REFERENCE_STARTER_BASE")
    old_cases, old_relations, old_anchors = corpus["cases"], corpus["relations"], corpus["officialAnchors"]
    if (len(old_cases), len(old_relations), len(old_anchors)) != (98, 11, 24):
        raise Refusal("REFERENCE_STARTER_COUNTS")
    old_objects = json.dumps([old_cases, old_relations, old_anchors], sort_keys=True, separators=(",", ":"))
    mnemonic = old_anchors[0]["mnemonic"].encode("utf-8")
    specs = [
        ("public-hangul-precomposed-passphrase", "PUBLIC_TEST_\uac01", "PUBLIC_TEST_\u1100\u1161\u11a8"),
        ("public-hangul-jamo-passphrase", "PUBLIC_TEST_\u1100\u1161\u11a8", "PUBLIC_TEST_\u1100\u1161\u11a8"),
        ("public-ordinary-new-starter-barrier", "PUBLIC_TEST_a\u0315b\u0300", "PUBLIC_TEST_a\u0315b\u0300"),
    ]
    additions = []
    for case_id, public_passphrase, normalized_expected in specs:
        normalized = unicodedata.normalize("NFKD", public_passphrase)
        if normalized != normalized_expected:
            raise Refusal("REFERENCE_STARTER_ASSERTION", {"caseID": case_id})
        raw_passphrase = public_passphrase.encode("utf-8")
        additions.append({"id": case_id, "publicTestDataOnly": True, "mnemonicHex": mnemonic.hex(), "passphraseHex": raw_passphrase.hex(), "index": 0, "maxMnemonicBytes": 1024, "maxPassphraseBytes": 1024, "expectedCode": "OK", "expected": derive(mnemonic, raw_passphrase, 0), "normalizationEdgeOnly": True, "expectedNormalizedPassphraseHex": normalized.encode("utf-8").hex(), "explicitCGJCount": 0, "generatedCGJCount": 0})
    relations = [
        {"relation": "equalIdentity", "ids": ["public-hangul-precomposed-passphrase", "public-hangul-jamo-passphrase"]},
        {"relation": "differentAddress", "ids": ["public-ordinary-new-starter-barrier", "public-cross-rune-ccc-sorted"]},
    ]
    # The second relation consumes only a previously fixed public identity;
    # none of the prior 98 inputs is normalized, seeded, or derived again.
    old_sorted = next(case for case in old_cases if case["id"] == "public-cross-rune-ccc-sorted")
    check_relations(additions + [old_sorted], relations)
    if {case["id"] for case in old_cases} & {case["id"] for case in additions}:
        raise Refusal("REFERENCE_STARTER_DUPLICATE")
    sources = [binding(path) for path in (Path(__file__), CONTRACT, OFFICIAL, WORDS_PATH, KECCAK_SOURCE)]
    corpus["cases"] = old_cases + additions
    corpus["relations"] = old_relations + relations
    corpus["sourceInputs"] = sources
    corpus["starterExtendedAtUtc"] = datetime.now(timezone.utc).isoformat()
    corpus["starterExtension"] = {"baseCorpusBinding": before_binding, "oldCasesPreserved": 98, "oldRelationsPreserved": 11, "oldOfficialAnchorsPreserved": 24, "newCaseIDs": [case["id"] for case in additions], "newRelations": 2, "oldCasesRecomputed": 0, "officialAnchorsRecomputed": 0, "sourceBindings": sources}
    retained = json.dumps([corpus["cases"][:98], corpus["relations"][:11], corpus["officialAnchors"]], sort_keys=True, separators=(",", ":"))
    if retained != old_objects:
        raise Refusal("REFERENCE_STARTER_OLD_OBJECTS_CHANGED")
    temporary = CORPUS.with_name("wallet-recovery-v0.1.starter-new.json")
    with temporary.open("x", encoding="utf-8", newline="\n") as output:
        json.dump(corpus, output, ensure_ascii=True, indent=2)
        output.write("\n")
    if temporary.resolve().parent != CORPUS.resolve().parent:
        raise Refusal("REFERENCE_OUTPUT_LOCATION")
    temporary.replace(CORPUS)
    if sources != [binding(path) for path in (Path(__file__), CONTRACT, OFFICIAL, WORDS_PATH, KECCAK_SOURCE)]:
        raise Refusal("REFERENCE_SOURCE_CHANGED")
    return {"format": "superfast.f8.wallet-recovery-starter-extension-result.v1", "atUtc": datetime.now(timezone.utc).isoformat(), "mode": "extend-starters", "result": "passed", "publicTestDataOnly": True, "counts": {"newCaseDerivations": 3, "pureNormalizationAssertions": 3, "newRelations": 2, "oldCasesPreserved": 98, "oldRelationsPreserved": 11, "oldOfficialAnchorsPreserved": 24, "oldCasesRecomputed": 0, "officialAnchorsRecomputed": 0, "totalCases": 101, "totalRelations": 13}, "beforeCorpusBinding": before_binding, "corpusBinding": binding(CORPUS), "sourceBindings": sources, "runtime": {"version": sys.version, "executable": binding(Path(sys.executable)), "unicodeVersion": unicodedata.unidata_version}, "elapsedSeconds": time.monotonic() - started}


def main() -> int:
    parser = argparse.ArgumentParser(description="Fixed PUBLIC_TEST facts only; no user secret inputs")
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--extend-normalization", action="store_true")
    parser.add_argument("--extend-starters", action="store_true")
    args = parser.parse_args()
    try:
        if sum((args.generate, args.extend_normalization, args.extend_starters)) > 1:
            raise Refusal("REFERENCE_MODE")
        result = extend_starters() if args.extend_starters else extend_normalization() if args.extend_normalization else run(args.generate)
    except Refusal as refusal:
        print(json.dumps({"result": "failed", "code": refusal.code, "publicTestDataOnly": True, "details": refusal.details}))
        return 1
    print(json.dumps(result, ensure_ascii=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
