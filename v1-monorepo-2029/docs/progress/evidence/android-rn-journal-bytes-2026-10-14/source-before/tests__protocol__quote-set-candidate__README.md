# Supplied quote set analysis candidate

Version 0.1.0, draft, F6 / M0.04. This independent Go module connects the older opaque `quoteproof.CryptographicMatch` with explicit, **unauthenticated** scope, principal, qualification, key and source declarations. It is an isolated analysis tool, not a report acceptance path. It changes no old candidate or production node dependency, runtime entry point, wallet or signing API.

`Input.Assumption` must equal `CallerSuppliedUnauthenticatedTables`. That is acknowledgment of an assumption, not a proof or a flag granting permission. `Scope` binds all three network identifiers, rules digest, market ID and epoch, round, stake snapshot height and digest, price unit and precision, and observation scope ID. Every signed report must equal the entire supplied scope. A digest's equality does not authenticate the supplied positions or prove a complete historical snapshot. This module does not calculate a replacement for the older `stakeview` commitment: its owner/dual-eligibility/key namespace differs from these quote declarations.

Each `Position` has a globally unique supplied position ID, a validator ID, and an unsigned big-endian 256-bit amount, reusing the older median tool's carrier. Zero amounts remain syntax. All positions, including zero amounts and positions belonging to unqualified or absent validators, participate in duplicate-ID checks. The amount is merely declared effective principal: different IDs may still describe the same real principal, and the tool cannot detect that historical fraud. Self stake and delegation aggregate identically without identity or report-count bonuses.

`ValidatorDeclarations` exactly covers the distinct validator IDs present in all supplied positions, including zero-weight validators. Every validator has one declaration with a quote key ID, key version and `Qualified` assumption. This is the sole market-qualification flag; it does not derive qualification from consensus membership, the existence of a report or a PoP. Different validators may declare the same quote key ID. This tool selects no key ownership, proxy, registration or rotation policy. A real key's different candidate names/versions likewise do not prove distinct principal or authorized historical versions.

`SourceDeclarations` contains unique `(SourceID, SourceEpoch, SourceInstrumentID)` triples. Each matched report must use a listed triple. This is caller-declared matching, not a production whitelist, verified source update, price truth, source proof or data availability check. No declared collection/publish time, validity interval or nonce grants freshness or acceptance.

`Analyze` accepts only opaque matches made by the older complete-raw BLS adapter. It checks their getters and matches signed scope, validator/key/version, qualification, positive supplied reporting weight and source triple. A validator appears at most once in the supplied report set, even when nonce, source or price differs. The entire call fails on any mismatch; it never drops an inconvenient report or weight. It then reuses the unchanged unique-position `quotemedian.Calculate` arithmetic, converting each signed little-endian price explicitly to the older big-endian median carrier.

All zero prices and all uint8 precision values remain syntax, consistent with the older wire and median tools. `HasZeroPrice` means **any supplied matched report** contains zero, rather than that the resulting interval is zero; it chooses no lawful-price or risk-use rule. No coverage threshold is selected. Exact half weight returns the whole median interval and `RequiresTieRule`, rather than choosing a half case. Median arithmetic uses reporting weight; the other denominators remain available for future, separately authenticated coverage rules.

The returned private immutable `UnverifiedAnalysis` has a `Summary()` getter. Its totals use exact decimal sums and may exceed 256 bits:

- `SuppliedWeightDecimal`: all supplied principal amounts.
- `QualifiedWeightDecimal`: supplied amounts belonging to validators declared qualified, including qualified validators with no report.
- `ReportingWeightDecimal`: that qualified supplied principal belonging to validators with one matched report.

Every supplied validator is included in sorted `ValidatorWeights` with those three per-validator totals, including zero and unqualified validators. `Reports` contains sorted validator/report-ID pairs. Sorting uses lexicographic raw validator bytes, not input arrival order. Getters allocate new slices and return array values; caller mutation of input or returned summaries cannot change a retained analysis after the call. Inputs must not be mutated concurrently during the call. No protocol accepted-set commitment or replacement policy is derived from these sorted lists.

`Limits` contains positive count budgets `MaxPositions`, `MaxValidators`, `MaxSources`, `MaxReports`, each capped at 16384 and only tighten-able. They are tool work budgets, never protocol population restrictions. Exhaustion fails the entire call before allocation/work and does not prune a denominator. Error order is:

1. `LIMITS`, then `RESOURCE`, then `ASSUMPTION`.
2. `DUPLICATE_POSITION` for every supplied ID.
3. `DUPLICATE_VALIDATOR`, then `MISSING_VALIDATOR`, then `EXTRA_VALIDATOR`.
4. `DUPLICATE_SOURCE`, then `NO_QUALIFIED_WEIGHT`, then `NO_REPORTS`.
5. In supplied match order: `MATCH`, `SCOPE`, `DUPLICATE_REPORT`, `DECLARED_KEY`, `KEY_VERSION`, `UNQUALIFIED`, `NO_REPORT_WEIGHT`, `SOURCE`.
6. `MATH` for a retained component failure in the old arithmetic, unreachable for properly validated inputs.

Every failure returns a zero analysis. Its getter returns zero summary and `UNINITIALIZED_ANALYSIS`. Outer errors never contain supplied bytes; a `MATCH` or `MATH` error may unwrap the corresponding older component error. Successful output is deterministic under permutations of the supplied tables and matches, while rejection order is explicitly based on the specified checks and match order.

No output is an `AcceptedReport`, `ValidPrice`, `ValidQC`, signed permission, finalized state or risk-engine input. This module does not establish historical registrations, source truth, unique real principal, effective stake, snapshot completeness, anti-replay nonce/round rules, freshness, coverage, half choice, source proof/DA, HotStuff-2 confirmation or update/risk execution ordering. It does not sign, replace reports, store a pool or update the chain. The older quote-proof README's prohibition on directly using a signature fact as accepted median input continues to apply; this tool supplies only an explicit-assumption `UnverifiedAnalysis`. Full F1–F8 freeze, professional and Android/iOS/native funds validation remain pending, and Windows delivery remains canceled.

Independent synthetic public test fixtures and actual scoped native execution, if completed, are recorded by the batch evidence; this README alone reports no test pass or software milestone completion.
