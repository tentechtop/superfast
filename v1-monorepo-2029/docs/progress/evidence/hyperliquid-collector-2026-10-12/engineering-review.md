# Hyperliquid collector independent engineering review

Version 0.1.0, F6-HYPERLIQUID-COLLECTOR-20261012, 2026-10-12T07:45:46.881Z. Result: **passed within the isolated source-candidate scope**. Full protocol, market validity, native signing and professional approval are not granted.

## Independence and source facts

The reviewer authored the stdlib-only decimal facts before reading either Go implementation, and authored no Go implementation or Go tests. Initial generation actually exited 0 on Python 3.12.14 before formal Go execution. All 22 fixed synthetic cases and complete initial Python/JSON snapshots are retained. The formatted current fixture is semantically identical to the original; the Python reference bytes are unchanged. Eight cases succeed and 14 reject across limits, syntax, precision, zero and overflow. No live quote or secret was used.

The saved [official perpetuals endpoint](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals) Markdown was actually retrieved with HTTP 200. It supports the public metaAndAssetCtxs request, separate metadata/context slots, string oraclePx and first-DEX default. Positional correspondence is this adapter's checked extraction interpretation. This page does not establish source publication time, market eligibility or source truth. The full original documentation bytes and retrieval metadata are retained.

## Requirements checked against code

- pricequantum enforces raw byte and decimal-place budgets before canonical ASCII syntax, trims only trailing fraction zeros, rejects lost significant precision, and uses exact integers with positive uint256 bounds. Every error returns the zero carrier; no float, rounding, source unit or protocol parameter is selected. Independent fixed cases are consumed completely, and Go unit cases also exercise scaled uint256 maximum, overflow, empty text, signs, exponents and Unicode rejection.
- hyperliquid validates the entire response for UTF-8, paired escaped surrogates, duplicate decoded keys, depth, grammar and trailing values. Metadata names are unique and exact; universe/context arrays must be equally sized and contain objects. Only requested oraclePx strings are selected, with no mark/mid replacement, cached index or partial output. Unrequested missing prices do not become selected prices. Caller precision19 is rejected before networking.
- HTTPS uses normal certificate/hostname checks. Explicit local HTTP requires a literal loopback endpoint. The cloned standard transport is trusted caller configuration, including permitted TCP routing/root pools; URL checking is not host isolation. Proxy, cookies, redirects, compression and insecure/custom TLS paths are rejected or disabled. HTTP status/media/byte caps and cancellation fail with nil results. Requests, outputs and observations grant no market, report or funds authority.

## Actual execution and retained failures

The reviewed source is bound by 11 LF SHA-256 entries in [engineering-review.json](engineering-review.json), including the nine new artifacts and unchanged Go module/quotemedian dependency. All command stdout/stderr byte lengths and hashes match the saved files. Node captured original Buffer bytes and only decoded stdout for parsing; mixed UTF-16LE WSL host warnings remain byte-exact. Three actual Linux ELF64 little-endian x86-64 files (original price, failed collector, repaired collector) have matching hashes, headers and Go 1.24.6 identifiers. Windows hosted cross-compilation explicitly targeted Linux/amd64 with CGO disabled and read-only/offline module settings. No Windows product build occurred.

Pricequantum passed 6 top-level functional tests / 67 PASS names. The corrected collector passed 9 top-level functional tests / 41 PASS names using actual local TCP/TLS sockets. Current total is **15 top-level tests / 108 PASS names**; nested PASS names are not independent functionality counts. No FAIL or SKIP occurs in these selected passing runs. The Python completed replay still matches all 22 facts and records its executable/non-null provider module hashes in the same execution. The _json entry has no separate file/hash and is not claimed to have separate file provenance. The reviewer reran no Go or Python checks.

The earlier format failure (exit1) and provenance-wrapper failure remain separate reports. The latter replayed Python successfully but its uncaught successful SystemExit prevented post-execution metadata creation. A new wrapper catches only zero exit and writes distinct completed outputs. Neither stage had reached Go.

The first collector Linux run actually timed out at 90 seconds with exit2. Its stack shows httptest.Close waiting on a synthetic handler that had not consumed the POST body; the cancelled/deadline calls had passed their assertions. This does not make the original collector run successful. The original source and ELF are retained. The revised test drains its body and releases its fixture before Close; the nil-result and context sentinel assertions are unchanged. Only the changed collector test package was rebuilt/vetted/rerun. The already passing price package and completed Python replay/provider record were reused.

## Findings and limits

The initial request precision 77/18 mismatch was corrected before formal execution and is covered by the zero-request precision19 test. The fixture-cleanup timeout is closed by the narrowly scoped test repair and passing revised run. There are no unresolved findings within this engineering scope.

Unverified observations have no source update time, accepted source/market identity, report round, authenticated validator/key, full eligible stake snapshot, coverage, tie resolution, accepted chain price or trade authority. There is no runtime price API, worker, cache, signer, ledger execution, risk use or wallet price/funds integration. Live provider interoperability, full F1-F8 and independent protocol model, recovery/freshness/fencing, Android/iOS, race, remote CI, Pyth and named security/crypto/financial-risk professional review remain not_run or incomplete. Windows delivery remains cancelled.
