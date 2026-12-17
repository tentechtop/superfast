"""Independent public TEST quote signature/namespace facts; never a signer.

Derived from the written SFQUOTE1/SFQKEY01 contract, with py_ecc 8.0.0's
standard MinPK ProofOfPossession ciphersuite. No Go code, real key, network,
history, qualification, accepted report, or production dependency is imported.
Generation is exclusive and one-time; normal mode only replays fixed facts.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import importlib.metadata
import json
from pathlib import Path
import platform
import sys
import time


ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("quote-proof-v0.1.json")
FORMAT = "superfast.f6.quote-proof-vectors.v1"
VERSION = "0.1.0"
MAX_REPORT_BYTES = 541
SIGNATURE_DST = b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
POP_DST = b"BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
KEY_MAGIC = b"SFQKEY01"
REPORT_MAGIC = b"SFQUOTE1"
U64_MAX = (1 << 64) - 1
G1_GENERATOR = (
    "97f1d3a73197d7942695638c4fa9ac0fc3688c4f9774b905a14e3a3f171bac"
    "586c55e83ff97a1aeffb3af00adb22c6bb"
)
ONE_VERSION9_KEY_ID = "f47fc6535dcec1873e183dfa0809879b3a27087af69ed7976c4a890fd23d1b2f"
NETWORK_FIELDS = ("networkIDHex", "chainIDLEHex", "genesisHashHex")
PREFIX = (
    ("networkIDHex", 32, 11), ("chainIDLEHex", 32, 43),
    ("genesisHashHex", 32, 75), ("rulesDigestHex", 32, 107),
    ("marketIDHex", 32, 139), ("marketEpoch", 8, 171),
    ("round", 8, 179), ("reportNonce", 8, 187),
    ("stakeSnapshotHeight", 8, 195), ("stakeSnapshotDigestHex", 32, 203),
    ("validatorIDHex", 32, 235), ("reporterKeyIDHex", 32, 267),
    ("reporterKeyVersion", 8, 299), ("sourceIDHex", 32, 307),
    ("sourceEpoch", 8, 339), ("sourceInstrumentIDHex", 32, 347),
    ("priceUnitIDHex", 32, 379), ("priceDecimals", 1, 411),
    ("priceLEHex", 32, 412), ("observationScopeIDHex", 32, 444),
    ("observationCommitmentHex", 32, 476),
)
SUFFIX = ("declaredCollectedAtUnixMillis", "declaredValidFromHeight", "declaredValidThroughHeight")


def sha(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def fixed(value: str, width: int) -> bytes:
    raw = bytes.fromhex(value)
    assert len(raw) == width
    return raw


def unsigned(value: str | int, width: int) -> bytes:
    assert type(value) in (str, int)
    if isinstance(value, str):
        assert value.isascii() and value.isdecimal()
    value = int(value)
    assert 0 <= value < 1 << (8 * width)
    return value.to_bytes(width, "little")


def network_bytes(network: dict) -> bytes:
    assert set(network) == set(NETWORK_FIELDS)
    return b"".join(fixed(network[name], 32) for name in NETWORK_FIELDS)


def key_preimage(network: dict, version: str, public: bytes) -> bytes:
    assert len(public) == 48
    raw = KEY_MAGIC + b"\x01\x00\x01\x01\x00"
    raw += network_bytes(network) + unsigned(version, 8) + public
    assert len(raw) == 165
    return raw


def report_bytes(fields: dict) -> bytes:
    raw = REPORT_MAGIC + b"\x01\x00\x01"
    for name, width, offset in PREFIX:
        assert len(raw) == offset
        raw += fixed(fields[name], width) if name.endswith("Hex") else unsigned(fields[name], width)
    assert len(raw) == 508
    option = fields["sourcePublishTime"]
    assert type(option["present"]) is bool
    if option["present"]:
        raw += b"\x01" + unsigned(option["value"], 8)
    else:
        assert int(option["value"]) == 0
        raw += b"\x00"
    raw += b"".join(unsigned(fields[name], 8) for name in SUFFIX)
    assert len(raw) == (541 if option["present"] else 533)
    return raw


def decoded_report(raw: bytes) -> dict | None:
    # Complete syntactic SFQUOTE1 parsing is independent of report acceptance.
    if len(raw) not in (533, 541):
        return None
    if raw[:11] != REPORT_MAGIC + b"\x01\x00\x01":
        return None
    if raw[508] not in (0, 1) or len(raw) != (541 if raw[508] else 533):
        return None
    network = {name: raw[offset:offset + 32].hex() for name, _, offset in PREFIX[:3]}
    return {
        "network": network,
        "keyID": raw[267:299].hex(),
        "keyVersion": int.from_bytes(raw[299:307], "little"),
    }


def quote_result(case: dict, key: dict, bls) -> str | None:
    max_bytes = case["maxReportBytes"]
    if type(max_bytes) is not int or not 1 <= max_bytes <= MAX_REPORT_BYTES:
        return "LIMITS"
    raw, signature = bytes.fromhex(case["rawHex"]), bytes.fromhex(case["signatureHex"])
    if len(raw) > max_bytes:
        return "RESOURCE"
    if len(signature) != 96:
        return "SIGNATURE_LENGTH"
    report = decoded_report(raw)
    if report is None:
        return "REPORT"
    if report["network"] != case["expectedNetwork"]:
        return "NETWORK"
    if report["keyVersion"] != int(case["expectedKeyVersion"]):
        return "KEY_VERSION"
    if case.get("useUnverifiedKey", False):
        return "UNVERIFIED_KEY"
    public = bytes.fromhex(key["publicKeyHex"])
    assert bls.KeyValidate(public) and bls.PopVerify(public, bytes.fromhex(key["popHex"]))
    expected_id = sha(key_preimage(case["expectedNetwork"], case["expectedKeyVersion"], public))
    if report["keyID"] != expected_id:
        return "KEY_ID"
    if not bls.Verify(public, raw, signature):
        return "SIGNATURE"
    return None


def create_fixture(bls, basic) -> dict:
    # Public literal scalars are test mathematics, never production secrets.
    scalars = {"one": 1, "forty-two": 42}
    keys = [{"id": name, "publicTestScalarDecimal": str(scalar),
             "publicKeyHex": bytes(bls.SkToPk(scalar)).hex(),
             "popHex": bytes(bls.PopProve(scalar)).hex()} for name, scalar in scalars.items()]
    by_key = {key["id"]: key for key in keys}
    assert by_key["one"]["publicKeyHex"] == G1_GENERATOR
    network = {"networkIDHex": bytes(range(32)).hex(),
               "chainIDLEHex": ((1 << 255) + 257).to_bytes(32, "little").hex(),
               "genesisHashHex": bytes(range(32, 64)).hex()}
    identities = []
    for name, key in by_key.items():
        for version in ("9", str(U64_MAX)):
            raw = key_preimage(network, version, bytes.fromhex(key["publicKeyHex"]))
            identities.append({"caseId": f"{name}-version-{version}", "keyId": name,
                               "network": deepcopy(network), "reporterKeyVersion": version,
                               "preimageHex": raw.hex(), "expectedKeyIDHex": sha(raw)})
    for field in NETWORK_FIELDS:
        different = deepcopy(network)
        altered = bytearray.fromhex(different[field]); altered[0] ^= 1
        different[field] = altered.hex()
        raw = key_preimage(different, "9", bytes.fromhex(by_key["one"]["publicKeyHex"]))
        identities.append({"caseId": f"changed-{field}", "keyId": "one",
                           "network": different, "reporterKeyVersion": "9",
                           "preimageHex": raw.hex(), "expectedKeyIDHex": sha(raw)})
    raw = key_preimage(network, "0", bytes.fromhex(by_key["one"]["publicKeyHex"]))
    identities.append({"caseId": "zero-version-is-syntax", "keyId": "one", "network": deepcopy(network),
                       "reporterKeyVersion": "0", "preimageHex": raw.hex(), "expectedKeyIDHex": sha(raw)})

    fields = deepcopy(network)
    for i, (name, width, _) in enumerate(PREFIX[3:], 3):
        fields[name] = bytes((i * 7 + j) % 256 for j in range(32)).hex() if name.endswith("Hex") else str(100 + i)
    fields["priceDecimals"] = 18
    fields["priceLEHex"] = ((1 << 255) + 123456789).to_bytes(32, "little").hex()
    fields["reporterKeyVersion"] = "9"
    fields["reporterKeyIDHex"] = identities[0]["expectedKeyIDHex"]
    fields["sourcePublishTime"] = {"present": False, "value": "0"}
    fields.update({"declaredCollectedAtUnixMillis": "1700000000123",
                   "declaredValidFromHeight": "300", "declaredValidThroughHeight": "250"})
    cases = []
    def add(case_id, raw, sig, code=None, key_id="one", **changes):
        row = {"caseId": case_id, "keyId": key_id, "rawHex": raw.hex(), "signatureHex": sig.hex(),
               "expectedNetwork": deepcopy(network), "expectedKeyVersion": "9", "maxReportBytes": 541,
               "expectedSuccess": code is None, "expectedCode": code}
        row.update(changes)
        cases.append(row)

    none = report_bytes(fields)
    none_sig = bytes(bls.Sign(1, none))
    add("complete-none-positive", none, none_sig)
    some_fields = deepcopy(fields)
    some_fields["sourcePublishTime"] = {"present": True, "value": "0"}
    some = report_bytes(some_fields)
    some_sig = bytes(bls.Sign(1, some))
    add("complete-some-zero-positive", some, some_sig)
    max_fields = deepcopy(some_fields)
    for name, width, _ in PREFIX:
        if width == 8:
            max_fields[name] = str(U64_MAX)
    max_fields["sourcePublishTime"]["value"] = str(U64_MAX)
    for name in SUFFIX:
        max_fields[name] = str(U64_MAX)
    max_fields["reporterKeyIDHex"] = identities[3]["expectedKeyIDHex"]
    maximum = report_bytes(max_fields)
    add("complete-some-max-u64-positive", maximum, bytes(bls.Sign(42, maximum)), key_id="forty-two",
        expectedKeyVersion=str(U64_MAX))
    zero_version_fields = deepcopy(fields)
    zero_version_fields["reporterKeyVersion"] = "0"
    zero_version_fields["reporterKeyIDHex"] = identities[-1]["expectedKeyIDHex"]
    zero_version = report_bytes(zero_version_fields)
    add("zero-version-syntax-positive", zero_version, bytes(bls.Sign(1, zero_version)), expectedKeyVersion="0")

    # Each field changes while carrying the unchanged, valid full-message signature.
    for name, _, offset in PREFIX:
        altered = bytearray(some); altered[offset] ^= 1
        code = "NETWORK" if name in NETWORK_FIELDS else "KEY_VERSION" if name == "reporterKeyVersion" else "KEY_ID" if name == "reporterKeyIDHex" else "SIGNATURE"
        add(f"tampered-{name}", bytes(altered), some_sig, code)
    for name, offset in [("sourcePublishTimeValue", 509), *[(n, 517 + i * 8) for i, n in enumerate(SUFFIX)]]:
        altered = bytearray(some); altered[offset] ^= 1
        add(f"tampered-{name}", bytes(altered), some_sig, "SIGNATURE")
    add("none-some-branch-substitution", some, none_sig, "SIGNATURE")
    for field in NETWORK_FIELDS:
        different = deepcopy(network)
        altered = bytearray.fromhex(different[field]); altered[0] ^= 1
        different[field] = altered.hex()
        add(f"wrong-caller-{field}", none, none_sig, "NETWORK", expectedNetwork=different)
    add("wrong-caller-key-version", none, none_sig, "KEY_VERSION", expectedKeyVersion="10")
    add("given-unverified-key", none, none_sig, "UNVERIFIED_KEY", useUnverifiedKey=True)
    add("wrong-key-keyid-bound", none, none_sig, "KEY_ID", key_id="forty-two")
    wrong_signer_fields = deepcopy(fields)
    wrong_signer_fields["reporterKeyIDHex"] = identities[2]["expectedKeyIDHex"]
    wrong_signer_raw = report_bytes(wrong_signer_fields)
    add("wrong-key-signature-after-matching-keyid", wrong_signer_raw, bytes(bls.Sign(1, wrong_signer_raw)), "SIGNATURE", key_id="forty-two")
    add("reportid-prehash-signature", none, bytes(bls.Sign(1, hashlib.sha256(none).digest())), "SIGNATURE")
    add("basic-dst-signature", none, bytes(basic.Sign(1, none)), "SIGNATURE")
    add("pop-as-report-signature", none, bytes.fromhex(by_key["one"]["popHex"]), "SIGNATURE")
    # A signature under the candidate quote-key preimage, not SFQUOTE1 report domain.
    add("key-domain-signature-substitution", none, bytes(bls.Sign(1, bytes.fromhex(identities[0]["preimageHex"]))), "SIGNATURE")
    # Old PREPARE zero-context layout: 251 bytes in SFCPRE01 namespace.
    # This new signature substitution case executes/imports no old cases.
    add("old-prepare-domain-signature", none, bytes(bls.Sign(1, b"SFCPRE01\x01\x00\x01" + b"\x00" * 240)), "SIGNATURE")
    add("identity-signature", none, bytes.fromhex("c0" + "00" * 95), "SIGNATURE")
    add("all-zero-signature", none, bytes(96), "SIGNATURE")
    add("invalid-compression-signature", none, b"\x00" + none_sig[1:], "SIGNATURE")
    add("short-signature", none, none_sig[:-1], "SIGNATURE_LENGTH")
    add("long-signature", none, none_sig + b"\x00", "SIGNATURE_LENGTH")
    for case_id, raw in (("empty-report", b""), ("short-report", none[:-1]),
                         ("none-with-tail", none + b"\x00" * 8), ("some-truncated", some[:-8])):
        add(case_id, raw, none_sig, "REPORT")
    for case_id, offset in (("unknown-domain", 0), ("unknown-version", 8), ("unknown-purpose", 10), ("unknown-time-tag", 508)):
        altered = bytearray(none); altered[offset] = 2
        add(case_id, bytes(altered), none_sig, "REPORT")
    add("zero-local-budget", none, none_sig, "LIMITS", maxReportBytes=0)
    add("oversized-local-budget", none, none_sig, "LIMITS", maxReportBytes=542)
    add("positive-tight-budget", none, none_sig, maxReportBytes=533)
    add("tight-budget-rejects-some", some, some_sig, "RESOURCE", maxReportBytes=533)
    add("input-hard-budget", some + b"\x00", some_sig, "RESOURCE")
    add("budget-before-short-signature", some + b"\x00", b"", "RESOURCE")
    add("signature-length-before-report", b"", b"", "SIGNATURE_LENGTH")
    add("limit-config-before-input-and-signature", some + b"\x00", b"", "LIMITS", maxReportBytes=0)
    zero_price_fields = deepcopy(fields)
    zero_price_fields["priceLEHex"] = "00" * 32
    zero_price_fields["priceDecimals"] = 255
    zero_price_raw = report_bytes(zero_price_fields)
    add("zero-price-max-decimals-syntax-positive", zero_price_raw, bytes(bls.Sign(1, zero_price_raw)))
    return {"format": FORMAT, "version": VERSION,
            "contract": {"keyMagic": "SFQKEY01", "keyBytes": 165, "keyFormatVersion": 1,
                         "keyPurpose": 1, "keySuite": 1, "keyHash": "SHA256",
                         "signatureDST": SIGNATURE_DST.decode("ascii"), "popDST": POP_DST.decode("ascii"),
                         "message": "complete canonical SFQUOTE1 raw bytes; not SHA256/reportID",
                         "scope": "isolated draft syntax/public signature facts; no historical authorization"},
            "keys": keys, "keyIDCases": identities, "cases": cases}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--library-root", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--generate", action="store_true")
    args = parser.parse_args()
    output = Path(args.output)
    if not output.is_absolute():
        output = ROOT / output
    if output.exists() or (args.generate and CORPUS.exists()):
        raise FileExistsError("exclusive oracle output/corpus already exists")
    lib = Path(args.library_root).resolve()
    if not lib.is_absolute():
        raise ValueError("library root must be absolute")
    sys.path.insert(0, str(lib))
    import py_ecc
    from py_ecc.bls import G2Basic, G2ProofOfPossession as bls
    assert importlib.metadata.version("py-ecc") == "8.0.0"
    assert Path(py_ecc.__file__).resolve().is_relative_to(lib)
    assert bls.DST == SIGNATURE_DST and bls.POP_TAG == POP_DST
    started = time.time()
    if args.generate:
        doc = create_fixture(bls, G2Basic)
        with CORPUS.open("x", encoding="utf-8", newline="\n") as out:
            json.dump(doc, out, indent=2); out.write("\n")
    doc = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert doc["format"] == FORMAT and doc["version"] == VERSION
    assert doc["contract"]["keyBytes"] == 165 and doc["contract"]["keyMagic"] == "SFQKEY01"
    assert doc["contract"]["signatureDST"] == SIGNATURE_DST.decode() and doc["contract"]["popDST"] == POP_DST.decode()
    keys = {key["id"]: key for key in doc["keys"]}
    assert len(keys) == len(doc["keys"]) and keys["one"]["publicKeyHex"] == G1_GENERATOR
    for key in doc["keys"]:
        public, proof = bytes.fromhex(key["publicKeyHex"]), bytes.fromhex(key["popHex"])
        assert bls.KeyValidate(public) and bls.PopVerify(public, proof), key["id"]
        assert bytes(bls.SkToPk(int(key["publicTestScalarDecimal"]))) == public
    identities = []
    assert doc["keyIDCases"][0]["expectedKeyIDHex"] == ONE_VERSION9_KEY_ID
    assert len({case["caseId"] for case in doc["keyIDCases"]}) == len(doc["keyIDCases"])
    for case in doc["keyIDCases"]:
        raw = key_preimage(case["network"], case["reporterKeyVersion"], bytes.fromhex(keys[case["keyId"]]["publicKeyHex"]))
        assert raw.hex() == case["preimageHex"] and sha(raw) == case["expectedKeyIDHex"], case["caseId"]
        identities.append({"caseId": case["caseId"], "bytes": len(raw), "keyIDHex": sha(raw)})
    assert len({case["caseId"] for case in doc["cases"]}) == len(doc["cases"])
    rows = []
    codes = {}
    for case in doc["cases"]:
        actual = quote_result(case, keys[case["keyId"]], bls)
        assert actual == case["expectedCode"], (case["caseId"], actual, case["expectedCode"])
        assert (actual is None) == case["expectedSuccess"], case["caseId"]
        codes[actual or "success"] = codes.get(actual or "success", 0) + 1
        rows.append({"caseId": case["caseId"], "success": actual is None, "code": actual,
                     "reportBytes": len(bytes.fromhex(case["rawHex"]))})
    # Bind actual loaded files in this same execution, not a guessed library list.
    loaded = {}
    for name, module in tuple(sys.modules.items()):
        file = getattr(module, "__file__", None)
        if file:
            path = Path(file).resolve()
            if path.is_file() and path.is_relative_to(lib):
                loaded[str(path)] = {"module": name, "path": str(path), "rawSha256": sha(path.read_bytes())}
    distributions = []
    for dist in importlib.metadata.distributions(path=[str(lib)]):
        meta = Path(dist._path) / "METADATA"
        distributions.append({"name": dist.metadata["Name"], "version": dist.version,
                              "metadataPath": str(meta), "metadataRawSha256": sha(meta.read_bytes())})
    requirements = ROOT / "tests/vectors/cryptography/bls/oracle-requirements.txt"
    observed_versions = {item["name"].lower().replace("_", "-"): item["version"] for item in distributions}
    for line in requirements.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            name, exact = line.split("==")
            assert observed_versions[name.lower().replace("_", "-")] == exact
    provider_files = sorted(loaded.values(), key=lambda item: item["path"])
    assert any(item["module"] == "py_ecc.bls.ciphersuites" for item in provider_files)
    report = {"format": "superfast.f6.quote-proof-reference-result.v1", "version": VERSION,
              "result": "passed", "actualExitCode": 0, "mode": "generate-and-replay" if args.generate else "replay",
              "atUtc": datetime.now(timezone.utc).isoformat(), "runtime": sys.version,
              "pythonVersion": platform.python_version(), "executable": sys.executable, "command": sys.argv,
              "provider": "py-ecc==8.0.0", "libraryRoot": str(lib), "providerFiles": provider_files,
              "distributions": sorted(distributions, key=lambda item: item["name"]),
              "sources": [{"path": str(path.relative_to(ROOT)).replace("\\", "/"),
                           "rawSha256": sha(path.read_bytes())} for path in (Path(__file__), CORPUS, requirements)],
              "keyPoPs": len(keys), "keyIDCases": identities, "caseCount": len(rows), "codeCounts": codes,
              "rows": rows, "seconds": time.time() - started,
              "notCovered": ["trusted historical reporter/network/rules/market/round authorization",
                             "accepted reports or freshness, source proofs, nonce state, market coverage",
                             "stake aggregation, confirmed price or risk engine", "funds or real wallet keys",
                             "node runtime, network IO, Android/iOS, professional review"]}
    with output.open("x", encoding="utf-8", newline="\n") as out:
        json.dump(report, out, indent=2); out.write("\n")
    print(json.dumps({"result": "passed", "keyPoPs": len(keys), "keyIDCases": len(identities),
                      "cases": len(rows), "codeCounts": codes, "loadedProviderFiles": len(provider_files)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
