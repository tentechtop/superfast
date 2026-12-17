"""Independent stdlib arithmetic fixture; no Go imports, signing or oracle authority.

This candidate returns the complete weighted-median interval.  It deliberately
does not choose a protocol tie, coverage, freshness, market or source rule.
All IDs are public synthetic fixed 32-byte labels, never keys or credentials.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


VERSION = "0.1.0"
FORMAT = "superfast.f6.weighted-median-vectors.v1"
HARD_MAX = 16_384
UINT256_MAX = (1 << 256) - 1
HERE = Path(__file__).resolve().parent
FIXTURE = HERE / "weighted-median-v0.1.json"


class CandidateError(Exception):
    def __init__(self, kind: str):
        self.kind = kind
        super().__init__(kind)


def ident(n: int) -> str:
    return n.to_bytes(32, "big").hex()


def position(n: int, validator: int, amount: int, eligible: bool = True) -> dict:
    return {
        "idHex": ident(n),
        "validatorHex": ident(validator),
        "amountDecimal": str(amount),
        "eligible": eligible,
    }


def report(validator: int, price: int) -> dict:
    return {"validatorHex": ident(validator), "priceDecimal": str(price)}


def bounded_uint(text: str) -> int:
    if not isinstance(text, str) or not text or not text.isascii() or not text.isdecimal():
        raise CandidateError("invalid_input")
    if text != "0" and text.startswith("0"):
        raise CandidateError("invalid_input")
    if len(text) > 78:
        raise CandidateError("invalid_input")
    value = int(text)
    if value > UINT256_MAX:
        raise CandidateError("invalid_input")
    return value


def fixed_id(text: str) -> str:
    if not isinstance(text, str) or len(text) != 64 or any(c not in "0123456789abcdef" for c in text):
        raise CandidateError("invalid_input")
    return text


def candidate(positions: list[dict], reports: list[dict], limits: dict) -> dict:
    """Exact integer-only lower/upper definition, independently implemented."""
    if not isinstance(limits, dict) or set(limits) != {"maxPositions", "maxReports"}:
        raise CandidateError("limits")
    for name in ("maxPositions", "maxReports"):
        value = limits[name]
        if type(value) is not int or value <= 0 or value > HARD_MAX:
            raise CandidateError("limits")
    if len(positions) > limits["maxPositions"] or len(reports) > limits["maxReports"]:
        raise CandidateError("limits")

    seen_positions = set()
    weights: dict[str, int] = {}
    for supplied in positions:
        if not isinstance(supplied, dict) or set(supplied) != {"idHex", "validatorHex", "amountDecimal", "eligible"}:
            raise CandidateError("invalid_input")
        pos_id = fixed_id(supplied["idHex"])
        validator = fixed_id(supplied["validatorHex"])
        amount = bounded_uint(supplied["amountDecimal"])
        if type(supplied["eligible"]) is not bool:
            raise CandidateError("invalid_input")
        if pos_id in seen_positions:
            raise CandidateError("duplicate_position")
        seen_positions.add(pos_id)
        if supplied["eligible"] and amount > 0:
            weights[validator] = weights.get(validator, 0) + amount
    eligible_weight = sum(weights.values())
    if eligible_weight == 0:
        raise CandidateError("no_eligible_weight")
    if not reports:
        raise CandidateError("no_reports")

    seen_reports = set()
    by_price: dict[int, int] = {}
    for supplied in reports:
        if not isinstance(supplied, dict) or set(supplied) != {"validatorHex", "priceDecimal"}:
            raise CandidateError("invalid_input")
        validator = fixed_id(supplied["validatorHex"])
        price = bounded_uint(supplied["priceDecimal"])
        if validator in seen_reports:
            raise CandidateError("duplicate_report")
        seen_reports.add(validator)
        weight = weights.get(validator, 0)
        if weight == 0:
            raise CandidateError("ineligible_report")
        by_price[price] = by_price.get(price, 0) + weight

    reporting_weight = sum(by_price.values())
    cumulative = 0
    lower = None
    upper = None
    for price in sorted(by_price):
        cumulative += by_price[price]
        twice = 2 * cumulative
        if lower is None and twice >= reporting_weight:
            lower = price
        if upper is None and twice > reporting_weight:
            upper = price
    assert lower is not None and upper is not None
    assert 0 <= lower <= upper <= UINT256_MAX
    assert 0 < reporting_weight <= eligible_weight
    return {
        "eligibleWeightDecimal": str(eligible_weight),
        "reportingWeightDecimal": str(reporting_weight),
        "validatorWeights": [
            {"validatorHex": validator, "weightDecimal": str(weights[validator])}
            for validator in sorted(weights)
        ],
        "lowerPriceDecimal": str(lower),
        "upperPriceDecimal": str(upper),
        "requiresTieRule": lower != upper,
    }


def case(name: str, positions: list[dict], reports: list[dict], limits: dict | None = None) -> dict:
    return {
        "id": name,
        "limits": limits or {"maxPositions": HARD_MAX, "maxReports": HARD_MAX},
        "positions": positions,
        "reports": reports,
    }


def inputs() -> list[dict]:
    unequal = [position(1, 101, 45), position(2, 102, 45), position(3, 103, 10)]
    unequal_reports = [report(101, 100), report(102, 100), report(103, 1000)]
    return [
        case("unequal-stake-same-price", unequal, unequal_reports),
        case("delegated-positions-one-validator", [position(1, 101, 10), position(2, 101, 30), position(3, 101, 5), position(4, 102, 20)], [report(101, 7), report(102, 9)]),
        case("exact-half-different-price", [position(1, 101, 50), position(2, 102, 50)], [report(101, 100), report(102, 200)]),
        case("exact-half-same-price", [position(1, 101, 50), position(2, 102, 50)], [report(101, 100), report(102, 100)]),
        case("input-order-permutation", list(reversed(unequal)), [unequal_reports[2], unequal_reports[0], unequal_reports[1]]),
        case("zero-amount-and-ineligible-excluded", [position(1, 101, 0), position(2, 101, 2), position(3, 102, 0), position(4, 103, UINT256_MAX, False)], [report(101, 5)]),
        case("zero-price-syntax-only", [position(1, 101, 1), position(2, 102, 3)], [report(101, 10), report(102, 0)]),
        case("totals-above-uint256", [position(1, 101, UINT256_MAX), position(2, 101, UINT256_MAX), position(3, 102, UINT256_MAX)], [report(101, UINT256_MAX), report(102, 0)]),
        case("reporting-subset-not-coverage", [position(1, 101, 80), position(2, 102, 20)], [report(102, 500)]),
        case("duplicate-eligible-position", [position(1, 101, 4), position(1, 102, 5)], [report(101, 8)]),
        case("duplicate-ineligible-zero-position", [position(1, 101, 0, False), position(1, 102, 0, False), position(2, 103, 3)], [report(103, 8)]),
        case("duplicate-validator-report", [position(1, 101, 9)], [report(101, 5), report(101, 5)]),
        case("unknown-validator-report", [position(1, 101, 9)], [report(999, 5)]),
        case("known-ineligible-validator-report", [position(1, 101, 9), position(2, 102, 11, False)], [report(102, 5)]),
        case("no-eligible-positive-weight", [position(1, 101, 0), position(2, 102, UINT256_MAX, False)], []),
        case("no-reports", [position(1, 101, 9)], []),
        case("zero-tool-budget", [position(1, 101, 9)], [report(101, 5)], {"maxPositions": 0, "maxReports": HARD_MAX}),
        case("tightened-position-budget", [position(1, 101, 9), position(2, 102, 1)], [report(101, 5)], {"maxPositions": 1, "maxReports": HARD_MAX}),
        case("tightened-report-budget", [position(1, 101, 9), position(2, 102, 1)], [report(101, 5), report(102, 7)], {"maxPositions": HARD_MAX, "maxReports": 1}),
    ]


def evaluate(entry: dict) -> dict:
    item = dict(entry)
    try:
        item["expected"] = candidate(item["positions"], item["reports"], item["limits"])
        item["expectedError"] = None
    except CandidateError as error:
        item["expected"] = None
        item["expectedError"] = error.kind
    return item


def built_fixture() -> dict:
    return {
        "format": FORMAT,
        "version": VERSION,
        "status": "arithmetic_candidate_not_authenticated_oracle_or_protocol_freeze",
        "toolLimits": {"hardMaxPositions": HARD_MAX, "hardMaxReports": HARD_MAX},
        "definition": {
            "lower": "first price for which twice cumulative reporting weight is at least total reporting weight",
            "upper": "first price for which twice cumulative reporting weight is strictly greater than total reporting weight",
            "denominators": "all supplied eligible positive position weight and reporting eligible weight returned separately",
            "validatorWeights": "positive eligible weights only, sorted by fixed validator ID",
            "scope": "No authentication, completeness, eligibility authority, coverage, freshness, source proof, tie choice, finality or funds permission.",
        },
        "cases": [evaluate(item) for item in inputs()],
    }


def verify(fixture: dict) -> dict:
    expected = built_fixture()
    if fixture != expected:
        raise AssertionError("fixture differs from independent exact arithmetic source")
    cases = fixture["cases"]
    by_id = {item["id"]: item for item in cases}
    assert len(by_id) == len(cases)
    positive = [item for item in cases if item["expectedError"] is None]
    negative = [item for item in cases if item["expectedError"] is not None]
    assert by_id["unequal-stake-same-price"]["expected"]["lowerPriceDecimal"] == "100"
    assert by_id["input-order-permutation"]["expected"] == by_id["unequal-stake-same-price"]["expected"]
    half = by_id["exact-half-different-price"]["expected"]
    assert (half["lowerPriceDecimal"], half["upperPriceDecimal"], half["requiresTieRule"]) == ("100", "200", True)
    assert by_id["exact-half-same-price"]["expected"]["requiresTieRule"] is False
    assert int(by_id["totals-above-uint256"]["expected"]["eligibleWeightDecimal"]) == 3 * UINT256_MAX
    assert int(by_id["totals-above-uint256"]["expected"]["validatorWeights"][0]["weightDecimal"]) == 2 * UINT256_MAX
    assert by_id["reporting-subset-not-coverage"]["expected"]["eligibleWeightDecimal"] == "100"
    assert by_id["reporting-subset-not-coverage"]["expected"]["reportingWeightDecimal"] == "20"
    return {
        "cases": len(cases),
        "positive": len(positive),
        "negative": len(negative),
        "errorCounts": {kind: sum(item["expectedError"] == kind for item in negative) for kind in sorted({item["expectedError"] for item in negative})},
        "handChecks": 8,
        "exactHalfCases": sum(item["expected"]["requiresTieRule"] for item in positive),
        "scope": "independent stdlib arithmetic candidate only; not full oracle state machine or policy",
    }


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.generate:
        if FIXTURE.exists():
            raise FileExistsError("generation never overwrites an existing fixture")
        fixture = built_fixture()
        FIXTURE.write_text(json.dumps(fixture, indent=2) + "\n", encoding="utf-8", newline="\n")
    else:
        fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    summary = verify(fixture)
    result = {
        "format": "superfast.f6.weighted-median-reference-result.v1",
        "version": VERSION,
        "status": "passed_arithmetic_scope_only",
        "mode": "generate" if args.generate else "replay",
        "pythonStdlibOnly": True,
        "goImportedOrRun": False,
        "summary": summary,
        "sources": [
            {"path": "tests/vectors/oracle/weighted_median_reference.py", "rawSha256": sha(Path(__file__))},
            {"path": "tests/vectors/oracle/weighted-median-v0.1.json", "rawSha256": sha(FIXTURE)},
        ],
        "limitsAreProtocolValidatorCap": False,
        "authenticationAndPolicy": "not_run",
        "officialOrNativeOracleIntegration": "not_run",
        "fundsAndProfessional": "not_run",
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
