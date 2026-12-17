"""Independent, stdlib-only exact decimal price carrier facts.

This file derives synthetic test facts from the written conversion contract.
It imports no Go implementation, network provider, other oracle, or credentials.
Neither a converted integer nor a source response authenticates a market price.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sys


FORMAT = "superfast.f6.price-quantum-vectors.v1"
VERSION = "0.1.0"
MAX_RAW_BYTES = 256
MAX_DECIMALS = 18
MAX_UINT256 = (1 << 256) - 1
DECIMAL_SYNTAX = re.compile(r"(?:0|[1-9][0-9]*)(?:\.[0-9]+)?", re.ASCII)
FIXTURE_PATH = Path(__file__).with_name("price-quantum-v0.1.json")


def convert(raw: str, decimals: int) -> tuple[str | None, str | None]:
    """Return (error code, exact integer), with the specified failure order."""
    if len(raw.encode("utf-8")) > MAX_RAW_BYTES or not 0 <= decimals <= MAX_DECIMALS:
        return "limits", None
    if DECIMAL_SYNTAX.fullmatch(raw) is None:
        return "syntax", None
    integer, dot, fraction = raw.partition(".")
    fraction = fraction.rstrip("0") if dot else ""
    if len(fraction) > decimals:
        return "precision", None
    quantum = int(integer) * (10**decimals)
    if fraction:
        quantum += int(fraction) * (10 ** (decimals - len(fraction)))
    if quantum == 0:
        return "zero", None
    if quantum > MAX_UINT256:
        return "overflow", None
    return None, str(quantum)


def make_fixture() -> dict:
    # All prices below are fabricated test data; none is a live market quote.
    specifications = [
        ("unit-integer", "1", 0),
        ("synthetic-btc-like-decimal", "61234.5678", 4),
        ("fraction-trailing-zeros", "12.340000", 2),
        ("smallest-18-decimal-quantum", "0.000000000000000001", 18),
        ("integer-scaled-18", "7", 18),
        ("zero-integer", "0", 0),
        ("zero-fraction-trim-before-precision", "0.000", 0),
        ("negative-sign", "-1", 0),
        ("exponent", "1e2", 2),
        ("leading-zero-integer", "01", 0),
        ("leading-zeros-before-fraction", "00.1", 1),
        ("whitespace", " 1", 0),
        ("missing-integer", ".1", 1),
        ("empty-fraction", "1.", 1),
        ("non-ascii-digit", "\u0661", 0),
        ("significant-overprecision", "1.001", 2),
        ("all-fraction-zeros-integer-precision", "1.000", 0),
        ("uint256-exact-maximum", str(MAX_UINT256), 0),
        ("uint256-one-over-maximum", str(MAX_UINT256 + 1), 0),
        ("raw-byte-boundary-256", "1." + "0" * 254, 0),
        ("raw-byte-over-boundary-257", "1." + "0" * 255, 0),
        ("invalid-decimals-before-syntax", "not-a-price", 19),
    ]
    cases = []
    for identifier, raw, decimals in specifications:
        error, quantum = convert(raw, decimals)
        cases.append(
            {
                "id": identifier,
                "raw": raw,
                "decimals": decimals,
                "expectedError": error,
                "expectedUintDecimal": quantum,
            }
        )
    return {
        "format": FORMAT,
        "version": VERSION,
        "scope": "Synthetic arithmetic carrier facts only; no provider, freshness, market eligibility, signature, report acceptance, ledger, or trade authorization.",
        "contract": {
            "maxRawBytes": MAX_RAW_BYTES,
            "maxDecimals": MAX_DECIMALS,
            "maxUintDecimal": str(MAX_UINT256),
            "syntax": "ASCII (0|[1-9][0-9]*)(\\.[0-9]+)?",
            "failureOrder": ["limits", "syntax", "precision", "zero", "overflow"],
            "fractionRule": "Trim trailing zero digits, require remaining fraction length <= decimals, and scale exactly without rounding.",
        },
        "cases": cases,
    }


def sha256_bytes(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--fixture", type=Path, default=FIXTURE_PATH)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    expected = make_fixture()
    if args.generate:
        args.fixture.parent.mkdir(parents=True, exist_ok=True)
        args.fixture.write_text(json.dumps(expected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    actual = json.loads(args.fixture.read_text(encoding="utf-8"))
    if actual != expected:
        raise AssertionError("fixture differs from independent contract derivation")
    error_counts = {}
    for case in actual["cases"]:
        code = case["expectedError"] or "accepted"
        error_counts[code] = error_counts.get(code, 0) + 1
    report = {
        "format": "superfast.f6.price-quantum-reference-result.v1",
        "version": VERSION,
        "status": "passed",
        "mode": "generate-and-replay" if args.generate else "replay",
        "atUtc": datetime.now(timezone.utc).isoformat(),
        "pythonVersion": sys.version.split()[0],
        "generator": "Independent Python stdlib; written decimal contract, without Go or provider imports.",
        "caseCount": len(actual["cases"]),
        "errorCounts": error_counts,
        "bindings": [
            {"path": "tests/vectors/oracle/price_quantum_reference.py", "sha256": sha256_bytes(Path(__file__).read_bytes())},
            {"path": "tests/vectors/oracle/price-quantum-v0.1.json", "sha256": sha256_bytes(args.fixture.read_bytes())},
        ],
        "notCovered": ["HTTP provider", "live market data", "source update time", "market eligibility", "validator report authentication", "chain finality", "wallet signing"],
    }
    rendered = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8", newline="\n")
    print(rendered, end="")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"price quantum reference failed: {error}", file=sys.stderr)
        raise
