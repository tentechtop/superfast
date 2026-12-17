"""Independent stdlib quote-report draft bytes, rejection order and SHA256 facts.

This is a synthetic, unsigned syntax/ID oracle, derived only from the written
SFQUOTE1 contract. It never imports a Go implementation or signs a report.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import platform
import sys


VERSION = "0.1.0"
FORMAT = "superfast.f6.quote-report-vectors.v1"
MAGIC = b"SFQUOTE1"
NONE_BYTES = 533
SOME_BYTES = 541
MAX_BYTES = 541
OPTION_OFFSET = 508
FIXTURE_PATH = Path(__file__).with_name("quote-report-v0.1.json")
MAX_U64 = (1 << 64) - 1
MAX_U256 = (1 << 256) - 1

# Literal sequence from the agreed contract. Fixed byte arrays carry no prefix.
PREFIX_FIELDS = [
    ("networkIDHex", "fixed32"),
    ("chainIDLEHex", "fixed32"),
    ("genesisHashHex", "fixed32"),
    ("rulesDigestHex", "fixed32"),
    ("marketIDHex", "fixed32"),
    ("marketEpochDecimal", "u64"),
    ("roundDecimal", "u64"),
    ("reportNonceDecimal", "u64"),
    ("stakeSnapshotHeightDecimal", "u64"),
    ("stakeSnapshotDigestHex", "fixed32"),
    ("validatorIDHex", "fixed32"),
    ("reporterKeyIDHex", "fixed32"),
    ("reporterKeyVersionDecimal", "u64"),
    ("sourceIDHex", "fixed32"),
    ("sourceEpochDecimal", "u64"),
    ("sourceInstrumentIDHex", "fixed32"),
    ("priceUnitIDHex", "fixed32"),
    ("priceDecimals", "u8"),
    ("priceLEHex", "fixed32"),
    ("observationScopeIDHex", "fixed32"),
    ("observationCommitmentHex", "fixed32"),
]
SUFFIX_FIELDS = [
    ("declaredCollectedAtUnixMillisDecimal", "u64"),
    ("declaredValidFromHeightDecimal", "u64"),
    ("declaredValidThroughHeightDecimal", "u64"),
]


def unsigned(raw: str | int, width: int) -> bytes:
    value = int(raw)
    assert type(value) is int and 0 <= value < (1 << (8 * width))
    return value.to_bytes(width, "little")


def limits_error(max_input: int, max_output: int) -> str | None:
    if not 1 <= max_input <= MAX_BYTES or not 1 <= max_output <= MAX_BYTES:
        return "LIMIT_CONFIG"
    return None


def field_bytes(name: str, kind: str, fields: dict) -> bytes:
    if kind == "fixed32":
        raw = bytes.fromhex(fields[name])
        assert len(raw) == 32
        return raw
    return unsigned(fields[name], 1 if kind == "u8" else 8)


def encode(fields: dict, max_input: int = MAX_BYTES, max_output: int = MAX_BYTES) -> tuple[str | None, bytes | None]:
    failure = limits_error(max_input, max_output)
    if failure:
        return failure, None
    present = fields["sourcePublishTime"]["present"]
    assert type(present) is bool
    size = SOME_BYTES if present else NONE_BYTES
    if size > max_output:
        return "LIMIT_OUTPUT", None
    if fields["version"] != 1:
        return "VERSION", None
    if not present and int(fields["sourcePublishTime"]["valueDecimal"]) != 0:
        return "OPTION_VALUE", None
    raw = MAGIC + unsigned(fields["version"], 2) + b"\x01"
    raw += b"".join(field_bytes(name, kind, fields) for name, kind in PREFIX_FIELDS)
    assert len(raw) == OPTION_OFFSET
    raw += b"\x01" if present else b"\x00"
    if present:
        raw += unsigned(fields["sourcePublishTime"]["valueDecimal"], 8)
    raw += b"".join(field_bytes(name, kind, fields) for name, kind in SUFFIX_FIELDS)
    assert len(raw) == size
    return None, raw


def decode_error(raw: bytes, max_input: int = MAX_BYTES, max_output: int = MAX_BYTES) -> str | None:
    failure = limits_error(max_input, max_output)
    if failure:
        return failure
    if len(raw) > max_input:
        return "LIMIT_INPUT"
    if len(raw) < 11:
        return "TRUNCATED"
    if raw[:8] != MAGIC:
        return "DOMAIN"
    if int.from_bytes(raw[8:10], "little") != 1:
        return "VERSION"
    if raw[10] != 1:
        return "PURPOSE"
    if len(raw) < NONE_BYTES:
        return "TRUNCATED"
    if len(raw) not in (NONE_BYTES, SOME_BYTES):
        return "LENGTH"
    tag = raw[OPTION_OFFSET]
    if tag > 1:
        return "TAG"
    if tag == 0 and len(raw) == SOME_BYTES:
        return "TRAILING"
    if tag == 1 and len(raw) == NONE_BYTES:
        return "TRUNCATED"
    return None


def zero_fields() -> dict:
    fields = {"version": 1}
    for name, kind in PREFIX_FIELDS + SUFFIX_FIELDS:
        fields[name] = "00" * 32 if kind == "fixed32" else 0 if kind == "u8" else "0"
    fields["sourcePublishTime"] = {"present": False, "valueDecimal": "0"}
    return fields


def distinct_fields() -> dict:
    fields = zero_fields()
    fixed_index = 0
    integer_index = 0
    for name, kind in PREFIX_FIELDS + SUFFIX_FIELDS:
        if kind == "fixed32":
            fields[name] = bytes(((fixed_index * 29 + i) & 255) for i in range(32)).hex()
            fixed_index += 1
        elif kind == "u64":
            fields[name] = str(0x0102030405060708 + integer_index)
            integer_index += 1
        else:
            fields[name] = 18
    fields["chainIDLEHex"] = (257 + (1 << 255)).to_bytes(32, "little").hex()
    fields["priceLEHex"] = (612345678 + (1 << 200)).to_bytes(32, "little").hex()
    return fields


def mutate(raw: bytes, offset: int, value: int) -> bytes:
    return raw[:offset] + bytes([value]) + raw[offset + 1 :]


def json_fields(fields: dict) -> dict:
    """Explicit test adapter; PascalCase typed fields remain decimal/hex text."""
    result = {"Version": str(fields["version"])}
    for name, kind in PREFIX_FIELDS + SUFFIX_FIELDS:
        bare = name.removesuffix("Hex").removesuffix("Decimal")
        result[bare[0].upper() + bare[1:]] = str(fields[name])
    result["SourcePublishTimePresent"] = "true" if fields["sourcePublishTime"]["present"] else "false"
    result["SourcePublishTimeValue"] = fields["sourcePublishTime"]["valueDecimal"]
    return result


def make_fixture() -> dict:
    zero_none = zero_fields()
    zero_some = deepcopy(zero_none)
    zero_some["sourcePublishTime"]["present"] = True
    distinct_none = distinct_fields()
    distinct_some = deepcopy(distinct_none)
    distinct_some["sourcePublishTime"] = {"present": True, "valueDecimal": "1700000000123"}
    maximum = zero_fields()
    for name, kind in PREFIX_FIELDS + SUFFIX_FIELDS:
        maximum[name] = "ff" * 32 if kind == "fixed32" else 255 if kind == "u8" else str(MAX_U64)
    maximum["sourcePublishTime"] = {"present": True, "valueDecimal": str(MAX_U64)}
    chain_high = deepcopy(zero_none)
    chain_high["chainIDLEHex"] = (1 << 255).to_bytes(32, "little").hex()
    price_high = deepcopy(zero_none)
    price_high["priceLEHex"] = (1 << 255).to_bytes(32, "little").hex()
    reversed_interval = deepcopy(distinct_some)
    reversed_interval["priceDecimals"] = 255
    reversed_interval["priceLEHex"] = "00" * 32
    reversed_interval["declaredValidFromHeightDecimal"] = str(MAX_U64)
    reversed_interval["declaredValidThroughHeightDecimal"] = "0"
    specifications = [
        ("all-zero-none", zero_none),
        ("all-zero-some-zero", zero_some),
        ("distinct-none", distinct_none),
        ("distinct-some", distinct_some),
        ("all-fields-maximum-some", maximum),
        ("chainID-highest-bit", chain_high),
        ("price-highest-bit", price_high),
        ("syntactic-zero-price-255-decimals-reversed-validity", reversed_interval),
    ]
    reports = []
    for identifier, fields in specifications:
        failure, raw = encode(fields)
        assert failure is None and raw is not None
        assert decode_error(raw) is None
        reports.append({"id": identifier, "fields": json_fields(fields), "wireHex": raw.hex(), "sha256Hex": hashlib.sha256(raw).hexdigest()})
    none = bytes.fromhex(reports[0]["wireHex"])
    some = bytes.fromhex(reports[1]["wireHex"])
    decode_cases = []

    def decoding(identifier: str, raw: bytes, max_input: int = MAX_BYTES, max_output: int = MAX_BYTES) -> None:
        decode_cases.append({"id": identifier, "wireHex": raw.hex(), "maxInputBytes": max_input, "maxOutputBytes": max_output, "error": decode_error(raw, max_input, max_output)})

    for length in (0, 1, 7, 8, 9, 10, 11, 106, 170, 202, 410, 411, 443, 475, 507, 508, 509, 516, 524, 532):
        decoding(f"none-truncated-{length}", none[:length])
    for length in range(534, 541):
        decoding(f"noncandidate-length-{length}", some[:length])
    decoding("domain-byte", mutate(none, 0, 0))
    decoding("keyidentity-domain", b"SFKEYI01" + none[8:])
    decoding("consensus-domain", b"SFCPRE01" + none[8:])
    decoding("format-zero", mutate(none, 8, 0))
    decoding("format-high-byte", mutate(none, 9, 1))
    decoding("purpose-zero", mutate(none, 10, 0))
    decoding("purpose-unknown", mutate(none, 10, 255))
    decoding("none-unknown-option", mutate(none, OPTION_OFFSET, 2))
    decoding("some-unknown-option", mutate(some, OPTION_OFFSET, 255))
    decoding("none-length-with-some-tag", mutate(none, OPTION_OFFSET, 1))
    decoding("some-length-with-none-tag", mutate(some, OPTION_OFFSET, 0))
    decoding("some-appended-byte-over-cap", some + b"\x00")
    decoding("none-single-trailing-byte", none + b"\x00")
    decoding("bad-tag-at-invalid-length", mutate(some, OPTION_OFFSET, 255)[:-1])
    decoding("domain-before-short-payload", mutate(none, 0, 0)[:11])
    decoding("version-before-purpose", mutate(mutate(none, 8, 2), 10, 2))
    decoding("purpose-before-short-payload", mutate(none, 10, 0)[:11])
    decoding("config-zero-input", none, 0)
    decoding("config-zero-output", none, MAX_BYTES, 0)
    decoding("config-input-over-hard-cap", none, MAX_BYTES + 1)
    decoding("config-output-over-hard-cap", none, MAX_BYTES, MAX_BYTES + 1)
    decoding("config-before-input", some + b"\x00", 0)
    decoding("input-before-domain", mutate(none, 0, 0), NONE_BYTES - 1)
    decoding("none-input-exact-limit", none, NONE_BYTES, 1)
    decoding("some-input-exact-limit", some, SOME_BYTES, 1)
    decoding("some-one-byte-under-input-limit", some, SOME_BYTES - 1)
    encode_cases = []

    def encoding(identifier: str, fields: dict, max_input: int = MAX_BYTES, max_output: int = MAX_BYTES) -> None:
        failure, raw = encode(fields, max_input, max_output)
        encode_cases.append({"id": identifier, "fields": json_fields(fields), "maxInputBytes": max_input, "maxOutputBytes": max_output, "error": failure})

    malformed_none = deepcopy(zero_none)
    malformed_none["sourcePublishTime"]["valueDecimal"] = "1"
    bad_version = deepcopy(malformed_none)
    bad_version["version"] = 2
    encoding("none-exact-output-budget", zero_none, 1, NONE_BYTES)
    encoding("some-exact-output-budget", zero_some, 1, SOME_BYTES)
    encoding("none-output-one-byte-short", zero_none, MAX_BYTES, NONE_BYTES - 1)
    encoding("some-output-one-byte-short", zero_some, MAX_BYTES, SOME_BYTES - 1)
    encoding("config-zero-input", zero_none, 0)
    encoding("config-zero-output", zero_none, MAX_BYTES, 0)
    encoding("config-input-over-cap", zero_none, MAX_BYTES + 1)
    encoding("config-output-over-cap", zero_none, MAX_BYTES, MAX_BYTES + 1)
    encoding("none-host-nonzero-value", malformed_none)
    encoding("unknown-version", bad_version)
    encoding("output-before-version-and-option", bad_version, MAX_BYTES, NONE_BYTES - 1)
    encoding("config-before-output-version-option", bad_version, 0, NONE_BYTES - 1)
    layout = {"magicASCII": "SFQUOTE1", "formatVersion": 1, "purpose": 1, "noneBytes": NONE_BYTES, "someBytes": SOME_BYTES, "maxBytes": MAX_BYTES, "optionOffset": OPTION_OFFSET, "integerEndianness": "little", "chainIDBits": 256, "priceBits": 256, "id": "Single SHA256 of the complete canonical raw report bytes; no text, prefix, digest reversal or signature prehash."}
    return {"format": FORMAT, "version": VERSION, "scope": "Unsigned synthetic declaration syntax and candidate report-ID facts only; no signing algorithm, authenticated reporter, market/source eligibility, nonce acceptance, snapshot, coverage, freshness, data availability, median policy, risk state or finality.", "layout": layout, "vectors": reports, "decodeCases": decode_cases, "encodeCases": encode_cases}


def providers() -> list:
    result = []
    for name in ("json", "hashlib", "argparse", "pathlib", "copy", "_hashlib", "_json"):
        module = sys.modules.get(name)
        location = getattr(module, "__file__", None)
        result.append({"module": name, "path": location, "rawSha256": hashlib.sha256(Path(location).read_bytes()).hexdigest() if location else None})
    return result


def write_json(path: Path, data: dict) -> None:
    with path.open("x", encoding="utf-8", newline="\n") as target:
        json.dump(data, target, ensure_ascii=False, indent=2)
        target.write("\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--fixture", type=Path, default=FIXTURE_PATH)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--runtime-output", type=Path)
    args = parser.parse_args()
    # Evidence and fixture generation never replace a previous run's files.
    for path in (args.output, args.runtime_output, args.fixture if args.generate else None):
        if path is not None and path.exists():
            raise FileExistsError(f"immutable generation/evidence already exists: {path}")
    expected = make_fixture()
    if args.generate:
        args.fixture.parent.mkdir(parents=True, exist_ok=True)
        write_json(args.fixture, expected)
    actual = json.loads(args.fixture.read_text(encoding="utf-8"))
    if actual != expected:
        raise AssertionError("fixture differs from independent written-contract derivation")
    counts = {}
    for family in ("decodeCases", "encodeCases"):
        for case in actual[family]:
            code = family + ":" + (case["error"] or "accepted")
            counts[code] = counts.get(code, 0) + 1
    report = {"format": "superfast.f6.quote-report-reference-result.v1", "version": VERSION, "status": "passed", "mode": "generate-and-replay" if args.generate else "replay", "atUtc": datetime.now(timezone.utc).isoformat(), "pythonVersion": sys.version.split()[0], "generator": "Independent Python stdlib, without importing or reading the Go quote implementation.", "reportCount": len(actual["vectors"]), "decodeCaseCount": len(actual["decodeCases"]), "encodeCaseCount": len(actual["encodeCases"]), "outcomeCounts": counts, "bindings": [{"path": str(path.relative_to(Path.cwd())).replace("\\", "/"), "rawSha256": hashlib.sha256(path.read_bytes()).hexdigest()} for path in (Path(__file__).resolve(), args.fixture.resolve())], "notCovered": ["Report signing or signature verification", "Market/source/key eligibility or replay nonce acceptance", "Authenticated stake snapshot, unique-position weight, coverage or median policy", "Publish-time truth, freshness, report acceptance, risk-state updates or HotStuff-2 finality", "Running-chain or wallet funds integration, Android/iOS/remote CI or professional approval"]}
    if args.output:
        write_json(args.output, report)
    if args.runtime_output:
        write_json(args.runtime_output, {"format": "superfast.f6.python-runtime-association.v1", "executable": sys.executable, "executableSha256": hashlib.sha256(Path(sys.executable).read_bytes()).hexdigest(), "python": sys.version, "implementation": platform.python_implementation(), "providersObservedAfterReferenceExecution": providers(), "scope": "Actual same-execution stdlib providers, observed after independent fixture construction and replay."})
    print(json.dumps(report, ensure_ascii=False, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
