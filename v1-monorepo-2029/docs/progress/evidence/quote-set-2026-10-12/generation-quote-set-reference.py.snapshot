"""Independent synthetic quote-match and declared-set arithmetic facts.

This test oracle reads the written SFQUOTE1/SFQKEY01/declared-set contracts,
never new Go source. All scalars are public test mathematics. The declared
scope, market qualification and unique IDs are assumptions, not chain history.
Generation is exclusive; ordinary mode replays this new fixed corpus only.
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
CORPUS = Path(__file__).with_name("quote-set-v0.1.json")
FORMAT = "superfast.f6.quote-set-vectors.v1"
VERSION = "0.1.0"
HARD_MAX = 16_384
UINT256_MAX = (1 << 256) - 1
SIGNATURE_DST = b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
POP_DST = b"BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
NETWORK_FIELDS = ("networkIDHex", "chainIDLEHex", "genesisHashHex")
SCOPE_FIELDS = NETWORK_FIELDS + (
    "rulesDigestHex", "marketIDHex", "marketEpoch", "round",
    "stakeSnapshotHeight", "stakeSnapshotDigestHex", "priceUnitIDHex",
    "priceDecimals", "observationScopeIDHex",
)
REPORT_PREFIX = (
    ("networkIDHex", 32), ("chainIDLEHex", 32), ("genesisHashHex", 32),
    ("rulesDigestHex", 32), ("marketIDHex", 32), ("marketEpoch", 8),
    ("round", 8), ("reportNonce", 8), ("stakeSnapshotHeight", 8),
    ("stakeSnapshotDigestHex", 32), ("validatorIDHex", 32),
    ("reporterKeyIDHex", 32), ("reporterKeyVersion", 8),
    ("sourceIDHex", 32), ("sourceEpoch", 8), ("sourceInstrumentIDHex", 32),
    ("priceUnitIDHex", 32), ("priceDecimals", 1), ("priceLEHex", 32),
    ("observationScopeIDHex", 32), ("observationCommitmentHex", 32),
)
REPORT_SUFFIX = (
    "declaredCollectedAtUnixMillis", "declaredValidFromHeight",
    "declaredValidThroughHeight",
)
LIMIT_FIELDS = ("maxPositions", "maxValidators", "maxSources", "maxReports")
SOURCE_FIELDS = ("sourceIDHex", "sourceEpoch", "sourceInstrumentIDHex")


def sha(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def label(value: int) -> str:
    return value.to_bytes(32, "big").hex()


def fixed(text: str, width: int) -> bytes:
    assert type(text) is str and text == text.lower()
    raw = bytes.fromhex(text)
    assert len(raw) == width and raw.hex() == text
    return raw


def number(value: str | int, width: int) -> bytes:
    assert type(value) in (str, int)
    if type(value) is str:
        assert value.isascii() and value.isdecimal()
        assert value == "0" or not value.startswith("0")
    integer = int(value)
    assert 0 <= integer < (1 << (8 * width))
    return integer.to_bytes(width, "little")


def key_id(scope: dict, version: str, public: bytes) -> str:
    raw = b"SFQKEY01\x01\x00\x01\x01\x00"
    raw += b"".join(fixed(scope[field], 32) for field in NETWORK_FIELDS)
    raw += number(version, 8) + public
    assert len(raw) == 165
    return sha(raw)


def report_bytes(fields: dict) -> bytes:
    raw = b"SFQUOTE1\x01\x00\x01"
    for name, width in REPORT_PREFIX:
        raw += fixed(fields[name], width) if name.endswith("Hex") else number(fields[name], width)
    assert len(raw) == 508
    option = fields["sourcePublishTime"]
    assert type(option["present"]) is bool
    if option["present"]:
        raw += b"\x01" + number(option["value"], 8)
    else:
        assert option["value"] == "0"
        raw += b"\x00"
    raw += b"".join(number(fields[field], 8) for field in REPORT_SUFFIX)
    assert len(raw) == (541 if option["present"] else 533)
    return raw


class CandidateError(Exception):
    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


def source_tuple(value: dict) -> tuple:
    return tuple(value[field] for field in SOURCE_FIELDS)


def analyze(case: dict, matches: dict) -> dict:
    """Independent exact set membership, unique accounting and integer math."""
    limits = case["limits"]
    assert set(limits) == set(LIMIT_FIELDS)
    if any(type(limits[field]) is not int or not 1 <= limits[field] <= HARD_MAX for field in LIMIT_FIELDS):
        raise CandidateError("LIMITS")
    positions, validators = case["positions"], case["validatorDeclarations"]
    sources, refs = case["sourceDeclarations"], case["matchRefs"]
    collections = (positions, validators, sources, refs)
    if any(len(rows) > limits[field] for rows, field in zip(collections, LIMIT_FIELDS)):
        raise CandidateError("RESOURCE")
    if case["assumption"] != 1:
        raise CandidateError("ASSUMPTION")

    position_ids = set()
    supplied = {}
    for position in positions:
        identifier, validator = position["idHex"], position["validatorIDHex"]
        fixed(identifier, 32); fixed(validator, 32)
        amount = int.from_bytes(number(position["amountDecimal"], 32), "little")
        if identifier in position_ids:
            raise CandidateError("DUPLICATE_POSITION")
        position_ids.add(identifier)
        supplied[validator] = supplied.get(validator, 0) + amount

    declarations = {}
    for declaration in validators:
        identifier = declaration["validatorIDHex"]
        fixed(identifier, 32); fixed(declaration["quoteKeyIDHex"], 32)
        number(declaration["reporterKeyVersion"], 8)
        assert type(declaration["qualified"]) is bool
        if identifier in declarations:
            raise CandidateError("DUPLICATE_VALIDATOR")
        declarations[identifier] = declaration
    if any(validator not in declarations for validator in supplied):
        raise CandidateError("MISSING_VALIDATOR")
    if any(validator not in supplied for validator in declarations):
        raise CandidateError("EXTRA_VALIDATOR")

    source_set = set()
    for source in sources:
        fixed(source["sourceIDHex"], 32); fixed(source["sourceInstrumentIDHex"], 32)
        number(source["sourceEpoch"], 8)
        identity = source_tuple(source)
        if identity in source_set:
            raise CandidateError("DUPLICATE_SOURCE")
        source_set.add(identity)

    qualified = {
        validator: weight if declarations[validator]["qualified"] else 0
        for validator, weight in supplied.items()
    }
    if sum(qualified.values()) == 0:
        raise CandidateError("NO_QUALIFIED_WEIGHT")
    if not refs:
        raise CandidateError("NO_REPORTS")

    seen = set()
    by_price = {}
    reporting = {}
    report_ids = {}
    has_zero_price = False
    for ref in refs:
        if ref is None:
            raise CandidateError("MATCH")
        match = matches[ref]
        fields = match["reportFields"]
        if any(fields[field] != case["scope"][field] for field in SCOPE_FIELDS):
            raise CandidateError("SCOPE")
        validator = fields["validatorIDHex"]
        if validator in seen:
            raise CandidateError("DUPLICATE_REPORT")
        seen.add(validator)
        declaration = declarations.get(validator)
        if declaration is None or fields["reporterKeyIDHex"] != declaration["quoteKeyIDHex"]:
            raise CandidateError("DECLARED_KEY")
        if fields["reporterKeyVersion"] != declaration["reporterKeyVersion"]:
            raise CandidateError("KEY_VERSION")
        if not declaration["qualified"]:
            raise CandidateError("UNQUALIFIED")
        if qualified[validator] == 0:
            raise CandidateError("NO_REPORT_WEIGHT")
        if source_tuple(fields) not in source_set:
            raise CandidateError("SOURCE")
        price = int.from_bytes(fixed(fields["priceLEHex"], 32), "little")
        has_zero_price |= price == 0
        by_price[price] = by_price.get(price, 0) + qualified[validator]
        reporting[validator] = qualified[validator]
        report_ids[validator] = match["expectedReportIDHex"]

    weight = sum(reporting.values())
    cumulative = 0
    lower = upper = None
    for price in sorted(by_price):
        cumulative += by_price[price]
        if lower is None and 2 * cumulative >= weight:
            lower = price
        if upper is None and 2 * cumulative > weight:
            upper = price
    assert lower is not None and upper is not None
    return {
        "suppliedWeightDecimal": str(sum(supplied.values())),
        "qualifiedWeightDecimal": str(sum(qualified.values())),
        "reportingWeightDecimal": str(weight),
        "lowerDecimal": str(lower), "upperDecimal": str(upper),
        "requiresTieRule": lower != upper, "hasZeroPrice": has_zero_price,
        "validatorWeights": [
            {"validatorIDHex": validator, "suppliedWeightDecimal": str(supplied[validator]),
             "qualifiedWeightDecimal": str(qualified[validator]),
             "reportingWeightDecimal": str(reporting.get(validator, 0))}
            for validator in sorted(supplied)
        ],
        "reports": [{"validatorIDHex": validator, "reportIDHex": report_ids[validator]}
                    for validator in sorted(report_ids)],
    }


def create_fixture(bls) -> dict:
    keys = [
        {"id": name, "publicTestScalarDecimal": str(scalar),
         "publicKeyHex": bytes(bls.SkToPk(scalar)).hex(),
         "popHex": bytes(bls.PopProve(scalar)).hex()}
        for name, scalar in (("one", 1), ("forty-two", 42))
    ]
    by_key = {key["id"]: key for key in keys}
    scope = {
        "networkIDHex": bytes(range(32)).hex(),
        "chainIDLEHex": ((1 << 255) + 257).to_bytes(32, "little").hex(),
        "genesisHashHex": bytes(range(32, 64)).hex(),
        "rulesDigestHex": label(501), "marketIDHex": label(502),
        "marketEpoch": "6", "round": "12", "stakeSnapshotHeight": "301",
        "stakeSnapshotDigestHex": label(503), "priceUnitIDHex": label(504),
        "priceDecimals": 18, "observationScopeIDHex": label(505),
    }
    source = {"sourceIDHex": label(601), "sourceEpoch": "3", "sourceInstrumentIDHex": label(602)}
    assignments = ((1001, "one", "9"), (1002, "forty-two", "7"), (1003, "forty-two", "7"))
    validators = [
        {"validatorIDHex": label(validator),
         "quoteKeyIDHex": key_id(scope, version, bytes.fromhex(by_key[name]["publicKeyHex"])),
         "reporterKeyVersion": version, "qualified": True}
        for validator, name, version in assignments
    ]
    matches = []
    def signed(identifier, validator_index, price, nonce="8", decimals=18, with_time=False, validator_override=None):
        validator, key_name, version = assignments[validator_index]
        fields = deepcopy(scope)
        fields.update(source)
        fields.update({"reportNonce": nonce, "validatorIDHex": label(validator if validator_override is None else validator_override),
                       "reporterKeyIDHex": validators[validator_index]["quoteKeyIDHex"],
                       "reporterKeyVersion": version, "priceDecimals": decimals,
                       "priceLEHex": price.to_bytes(32, "little").hex(),
                       "observationCommitmentHex": label(701 + len(matches)),
                       "sourcePublishTime": {"present": with_time, "value": "0"},
                       "declaredCollectedAtUnixMillis": "1700000000456",
                       "declaredValidFromHeight": "320", "declaredValidThroughHeight": "310"})
        raw = report_bytes(fields)
        signature = bytes(bls.Sign(int(by_key[key_name]["publicTestScalarDecimal"]), raw))
        matches.append({"id": identifier, "keyRef": key_name, "reportFields": fields,
                        "rawHex": raw.hex(), "signatureHex": signature.hex(),
                        "expectedReportIDHex": sha(raw),
                        "expectedQuoteKeyIDHex": fields["reporterKeyIDHex"]})
    signed("v1-price100", 0, 100)
    signed("v2-price200", 1, 200)
    signed("v3-price1000-shared-key", 2, 1000)
    signed("v1-zero-price", 0, 0)
    signed("v1-conflict-nonce-price", 0, 123, nonce="9")
    signed("v1-wide-le-price", 0, (1 << 255) + 0x010203, with_time=True)
    signed("v1-max-u8-decimals", 0, 100, decimals=255)
    signed("v2-same-price100", 1, 100)
    signed("v4-not-in-declared-set", 0, 100, validator_override=1004)
    match_map = {match["id"]: match for match in matches}
    base = {"assumption": 1, "scope": deepcopy(scope),
            "positions": [{"idHex": label(101 + i), "validatorIDHex": label(validator),
                           "amountDecimal": str(amount)} for i, (validator, amount) in enumerate(((1001, 45), (1002, 45), (1003, 10)))],
            "validatorDeclarations": deepcopy(validators), "sourceDeclarations": [deepcopy(source)],
            "matchRefs": ["v1-price100", "v2-price200", "v3-price1000-shared-key"],
            "limits": {field: HARD_MAX for field in LIMIT_FIELDS}}
    cases = []
    def add(identifier, change=None, code=None):
        case = deepcopy(base)
        case["id"] = identifier
        if change:
            change(case)
        try:
            expected = analyze(case, match_map)
            actual_code = None
        except CandidateError as error:
            expected, actual_code = None, error.code
        assert actual_code == code, (identifier, actual_code, code)
        case["expectedCode"], case["expected"] = code, expected
        cases.append(case)
        return case
    add("shared-key-three-validators-unique-weight")
    def delegated(case):
        case["positions"][0]["amountDecimal"] = "10"
        case["positions"].append({"idHex": label(104), "validatorIDHex": label(1001), "amountDecimal": "35"})
    add("separate-delegated-positions-one-validator", delegated)
    add("absent-qualified-retains-declared-denominator", lambda c: c.update(matchRefs=["v1-price100", "v2-price200"]))
    def unqualified_absent(case):
        case["validatorDeclarations"][2]["qualified"] = False
        case["matchRefs"] = ["v1-price100", "v2-price200"]
    add("unqualified-stake-stays-only-in-supplied-total", unqualified_absent)
    def half(case):
        for position, amount in zip(case["positions"], (50, 50, 0)):
            position["amountDecimal"] = str(amount)
        case["matchRefs"] = ["v1-price100", "v2-price200"]
    add("exact-half-retains-two-endpoints", half)
    add("same-price-merged-arithmetic", lambda c: c.update(matchRefs=["v1-price100", "v2-same-price100"]))
    def permute(case):
        case["positions"].reverse(); case["validatorDeclarations"].reverse(); case["matchRefs"].reverse()
    add("input-permutation-summary-order-stable", permute)
    def zero(case):
        half(case); case["matchRefs"] = ["v1-zero-price", "v2-price200"]
    add("zero-price-is-unverified-syntax-and-flag", zero)
    def only_one(case, match):
        for position, amount in zip(case["positions"], (1, 0, 0)):
            position["amountDecimal"] = str(amount)
        case["matchRefs"] = [match]
    add("non-symmetric-full-width-price-little-endian", lambda c: only_one(c, "v1-wide-le-price"))
    def max_amounts(case):
        for position in case["positions"]:
            position["amountDecimal"] = str(UINT256_MAX)
    add("three-uint256-amounts-exact-over-256-total", max_amounts)
    def max_decimals(case):
        only_one(case, "v1-max-u8-decimals"); case["scope"]["priceDecimals"] = 255
    add("maximum-u8-decimals-is-exact-declaration", max_decimals)
    add("additional-unique-zero-position-not-extra-weight", lambda c: c["positions"].append(
        {"idHex": label(0), "validatorIDHex": label(1001), "amountDecimal": "0"}))
    add("exact-tight-collection-budgets", lambda c: c.update(
        limits={"maxPositions": 3, "maxValidators": 3, "maxSources": 1, "maxReports": 3}))
    for field in LIMIT_FIELDS:
        add("zero-limit-" + field, lambda c, f=field: c["limits"].update({f: 0}), "LIMITS")
    add("limit-above-hard-budget", lambda c: c["limits"].update(maxPositions=HARD_MAX + 1), "LIMITS")
    for field in ("maxPositions", "maxValidators", "maxReports"):
        add("resource-" + field, lambda c, f=field: c["limits"].update({f: 2}), "RESOURCE")
    def source_resource(case):
        other = deepcopy(source); other["sourceEpoch"] = "4"
        case["sourceDeclarations"].append(other); case["limits"]["maxSources"] = 1
    add("resource-maxSources", source_resource, "RESOURCE")
    add("explicit-assumption-marker-required", lambda c: c.update(assumption=0), "ASSUMPTION")
    def duplicate_position(case):
        position = deepcopy(case["positions"][0]); position["amountDecimal"] = "0"
        case["positions"].append(position)
    add("duplicate-position-including-zero", duplicate_position, "DUPLICATE_POSITION")
    def duplicate_unqualified(case):
        case["validatorDeclarations"][2]["qualified"] = False
        case["positions"].append(deepcopy(case["positions"][2]))
    add("duplicate-position-including-unqualified", duplicate_unqualified, "DUPLICATE_POSITION")
    add("duplicate-validator-even-false", lambda c: c["validatorDeclarations"].append(
        dict(c["validatorDeclarations"][0], qualified=False)), "DUPLICATE_VALIDATOR")
    add("missing-validator-declaration", lambda c: c["validatorDeclarations"].pop(), "MISSING_VALIDATOR")
    add("extra-validator-not-in-positions", lambda c: c["validatorDeclarations"].append(
        dict(c["validatorDeclarations"][0], validatorIDHex=label(1004))), "EXTRA_VALIDATOR")
    add("duplicate-source-complete-triple", lambda c: c["sourceDeclarations"].append(deepcopy(source)), "DUPLICATE_SOURCE")
    def no_qualified(case):
        for declaration in case["validatorDeclarations"]:
            declaration["qualified"] = False
    add("no-qualified-weight", no_qualified, "NO_QUALIFIED_WEIGHT")
    def zero_all(case):
        for position in case["positions"]:
            position["amountDecimal"] = "0"
    add("all-supplied-amounts-zero", zero_all, "NO_QUALIFIED_WEIGHT")
    add("no-cryptographic-reports", lambda c: c.update(matchRefs=[]), "NO_REPORTS")
    add("zero-opaque-match", lambda c: c.update(matchRefs=[None]), "MATCH")
    for field in SCOPE_FIELDS:
        def change_scope(case, name=field):
            value = case["scope"][name]
            if name.endswith("Hex"):
                raw = bytearray.fromhex(value); raw[0] ^= 1; case["scope"][name] = raw.hex()
            elif type(value) is int:
                case["scope"][name] = value + 1
            else:
                case["scope"][name] = str(int(value) + 1)
        add("valid-signature-but-scope-differs-" + field, change_scope, "SCOPE")
    add("same-match-cannot-count-twice", lambda c: c.update(matchRefs=["v1-price100", "v1-price100"]), "DUPLICATE_REPORT")
    add("same-validator-conflicting-nonce-price-no-extra-weight", lambda c: c.update(
        matchRefs=["v1-price100", "v1-conflict-nonce-price"]), "DUPLICATE_REPORT")
    add("declared-key-mismatch", lambda c: c["validatorDeclarations"][0].update(quoteKeyIDHex=label(0)), "DECLARED_KEY")
    add("signed-validator-outside-declared-set", lambda c: c.update(matchRefs=["v4-not-in-declared-set"]), "DECLARED_KEY")
    add("declared-version-mismatch", lambda c: c["validatorDeclarations"][0].update(reporterKeyVersion="10"), "KEY_VERSION")
    add("reporter-unqualified-by-declaration", lambda c: c["validatorDeclarations"][0].update(qualified=False), "UNQUALIFIED")
    add("qualified-reporter-with-zero-supplied-weight", lambda c: c["positions"][0].update(amountDecimal="0"), "NO_REPORT_WEIGHT")
    add("no-declared-source", lambda c: c.update(sourceDeclarations=[]), "SOURCE")
    for field in SOURCE_FIELDS:
        def change_source(case, name=field):
            if name.endswith("Hex"):
                case["sourceDeclarations"][0][name] = label(0)
            else:
                case["sourceDeclarations"][0][name] = "4"
        add("source-triple-mismatch-" + field, change_source, "SOURCE")
    def multiple_bad_sets(case):
        duplicate_position(case)
        case["validatorDeclarations"].append(deepcopy(case["validatorDeclarations"][0]))
    add("position-duplicate-before-validator-duplicate", multiple_bad_sets, "DUPLICATE_POSITION")
    def missing_extra(case):
        case["validatorDeclarations"].pop()
        case["validatorDeclarations"].append(dict(case["validatorDeclarations"][0], validatorIDHex=label(1004)))
    add("missing-validator-before-extra-validator", missing_extra, "MISSING_VALIDATOR")
    def no_weight_no_reports(case):
        no_qualified(case); case["matchRefs"] = []
    add("no-qualified-weight-before-no-reports", no_weight_no_reports, "NO_QUALIFIED_WEIGHT")
    def bad_key_unqualified(case):
        case["validatorDeclarations"][0].update(quoteKeyIDHex=label(0), qualified=False)
    add("declared-key-before-unqualified", bad_key_unqualified, "DECLARED_KEY")
    return {"format": FORMAT, "version": VERSION,
            "contract": {"assumption": 1, "hardMaxEachCollection": HARD_MAX,
                         "scopeFields": list(SCOPE_FIELDS), "zeroPriceIsSyntax": True,
                         "sharedQuoteKeyIDIsNotProhibited": True,
                         "signatureMessage": "complete canonical SFQUOTE1 raw bytes",
                         "signatureDST": SIGNATURE_DST.decode(), "popDST": POP_DST.decode(),
                         "meaning": "declared qualification/unique labels only; no historical authorization, coverage, tie choice or accepted price"},
            "keys": keys, "cryptographicMatches": matches, "cases": cases}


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
        raise FileExistsError("exclusive reference/corpus already exists")
    library = Path(args.library_root).resolve()
    sys.path.insert(0, str(library))
    import py_ecc
    from py_ecc.bls import G2ProofOfPossession as bls
    assert importlib.metadata.version("py-ecc") == "8.0.0"
    assert Path(py_ecc.__file__).resolve().is_relative_to(library)
    assert bls.DST == SIGNATURE_DST and bls.POP_TAG == POP_DST
    started = time.time()
    if args.generate:
        doc = create_fixture(bls)
        with CORPUS.open("x", encoding="utf-8", newline="\n") as target:
            json.dump(doc, target, indent=2); target.write("\n")
    doc = json.loads(CORPUS.read_text(encoding="utf-8"))
    assert doc["format"] == FORMAT and doc["version"] == VERSION
    assert doc["contract"]["scopeFields"] == list(SCOPE_FIELDS)
    assert doc["contract"]["signatureDST"] == SIGNATURE_DST.decode()
    assert doc["contract"]["popDST"] == POP_DST.decode()
    keys = {key["id"]: key for key in doc["keys"]}
    assert len(keys) == len(doc["keys"])
    for key in keys.values():
        public, proof = fixed(key["publicKeyHex"], 48), fixed(key["popHex"], 96)
        assert bls.KeyValidate(public) and bls.PopVerify(public, proof)
        assert bytes(bls.SkToPk(int(key["publicTestScalarDecimal"]))) == public
    matches = {match["id"]: match for match in doc["cryptographicMatches"]}
    assert len(matches) == len(doc["cryptographicMatches"])
    for match in matches.values():
        fields = match["reportFields"]
        raw = report_bytes(fields)
        key = keys[match["keyRef"]]
        public = fixed(key["publicKeyHex"], 48)
        assert raw.hex() == match["rawHex"]
        assert bls.Verify(public, raw, fixed(match["signatureHex"], 96)), match["id"]
        assert sha(raw) == match["expectedReportIDHex"]
        assert key_id(fields, fields["reporterKeyVersion"], public) == fields["reporterKeyIDHex"] == match["expectedQuoteKeyIDHex"]
    counts, rows = {}, []
    assert len({case["id"] for case in doc["cases"]}) == len(doc["cases"])
    for case in doc["cases"]:
        try:
            actual, code = analyze(case, matches), None
        except CandidateError as error:
            actual, code = None, error.code
        assert code == case["expectedCode"] and actual == case["expected"], case["id"]
        counts[code or "success"] = counts.get(code or "success", 0) + 1
        rows.append({"id": case["id"], "code": code, "success": code is None})
    # Literal arithmetic anchors are independent of values stored in the corpus.
    expected_by_id = {case["id"]: case["expected"] for case in doc["cases"]}
    assert expected_by_id["shared-key-three-validators-unique-weight"]["suppliedWeightDecimal"] == "100"
    assert expected_by_id["shared-key-three-validators-unique-weight"]["lowerDecimal"] == "200"
    assert expected_by_id["exact-half-retains-two-endpoints"]["lowerDecimal"] == "100"
    assert expected_by_id["exact-half-retains-two-endpoints"]["upperDecimal"] == "200"
    assert expected_by_id["absent-qualified-retains-declared-denominator"]["qualifiedWeightDecimal"] == "100"
    assert expected_by_id["absent-qualified-retains-declared-denominator"]["reportingWeightDecimal"] == "90"
    assert expected_by_id["unqualified-stake-stays-only-in-supplied-total"]["qualifiedWeightDecimal"] == "90"
    assert expected_by_id["zero-price-is-unverified-syntax-and-flag"]["lowerDecimal"] == "0"
    assert expected_by_id["zero-price-is-unverified-syntax-and-flag"]["hasZeroPrice"] is True
    assert expected_by_id["three-uint256-amounts-exact-over-256-total"]["suppliedWeightDecimal"] == str(3 * UINT256_MAX)
    assert expected_by_id["non-symmetric-full-width-price-little-endian"]["lowerDecimal"] == str((1 << 255) + 0x010203)
    assert expected_by_id["input-permutation-summary-order-stable"] == expected_by_id["shared-key-three-validators-unique-weight"]

    loaded = {}
    for name, module in tuple(sys.modules.items()):
        filename = getattr(module, "__file__", None)
        if filename:
            path = Path(filename).resolve()
            if path.is_file() and path.is_relative_to(library):
                loaded[str(path)] = {"module": name, "path": str(path), "rawSha256": sha(path.read_bytes())}
    distributions = []
    for distribution in importlib.metadata.distributions(path=[str(library)]):
        metadata = Path(distribution._path) / "METADATA"
        distributions.append({"name": distribution.metadata["Name"], "version": distribution.version,
                              "metadataPath": str(metadata), "metadataRawSha256": sha(metadata.read_bytes())})
    requirements = ROOT / "tests/vectors/cryptography/bls/oracle-requirements.txt"
    observed = {item["name"].lower().replace("_", "-"): item["version"] for item in distributions}
    for line in requirements.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            name, exact = line.split("==")
            assert observed[name.lower().replace("_", "-")] == exact
    provider_files = sorted(loaded.values(), key=lambda item: item["path"])
    assert any(item["module"] == "py_ecc.bls.ciphersuites" for item in provider_files)
    runtime_files = []
    for name in ("json", "hashlib", "argparse", "pathlib", "copy", "importlib.metadata", "_hashlib", "_json"):
        filename = getattr(sys.modules.get(name), "__file__", None)
        runtime_files.append({"module": name, "path": filename,
                              "rawSha256": sha(Path(filename).read_bytes()) if filename else None})
    report = {"format": "superfast.f6.quote-set-reference-result.v1", "version": VERSION,
              "result": "passed", "actualExitCode": 0,
              "mode": "generate-and-replay" if args.generate else "replay",
              "atUtc": datetime.now(timezone.utc).isoformat(), "runtime": sys.version,
              "pythonVersion": platform.python_version(), "executable": sys.executable,
              "executableRawSha256": sha(Path(sys.executable).read_bytes()), "command": sys.argv,
              "provider": "py-ecc==8.0.0", "libraryRoot": str(library),
              "providerFiles": provider_files, "runtimeFiles": runtime_files,
              "distributions": sorted(distributions, key=lambda item: item["name"]),
              "sources": [{"path": str(path.relative_to(ROOT)).replace("\\", "/"),
                           "rawSha256": sha(path.read_bytes())} for path in (Path(__file__), CORPUS, requirements)],
              "keyPoPs": len(keys), "cryptographicMatches": len(matches), "caseCount": len(rows),
              "arithmeticAnchors": 12, "codeCounts": counts, "rows": rows,
              "seconds": time.time() - started,
              "notCovered": ["historical trusted scope, qualification, key registration or rotation",
                             "real principal identity or complete stake/source denominator",
                             "nonce or freshness, source proofs, coverage or tie rule",
                             "accepted reports, final confirmed price or risk-engine permission",
                             "wallet funds, real keys, node runtime/P2P, Android/iOS, professional review"]}
    with output.open("x", encoding="utf-8", newline="\n") as target:
        json.dump(report, target, indent=2); target.write("\n")
    print(json.dumps({"result": "passed", "keyPoPs": len(keys), "cryptographicMatches": len(matches),
                      "cases": len(rows), "codeCounts": counts, "loadedProviderFiles": len(provider_files)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
