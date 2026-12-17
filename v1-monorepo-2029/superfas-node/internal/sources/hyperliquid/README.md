# Hyperliquid public oraclePx collector candidate

Version 0.1.0, draft, M0.04 / F6, 2026-10-12. This source adapter is outside deterministic block execution. It does not modify the existing protocol artifacts, node runtime, wallet, risk engine, ledger, signing service or Windows delivery.

`Fetch(ctx, endpoint, client, limits, requests)` performs one public `POST` with the exact request `{"type":"metaAndAssetCtxs"}`. An endpoint must be explicitly supplied; no mainnet/testnet endpoint is selected by default. The request omits `dex`, selecting the first perpetual DEX (`dex=""`) according to the provider contract. HIP-3 selection, spot prices and source/chain market mapping are not implemented. There is no authentication header, private API key, transaction, retry or fallback request.

The source shape is based on the [official perpetuals info endpoint](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals), consulted 2026-10-12, and the [official SDK schema](https://github.com/hyperliquid-dex/hyperliquid-python-sdk/blob/master/api/info/assetctxs.yaml). They describe a metadata object containing `universe` followed by the parallel asset-context array. `oraclePx` is a decimal string; `markPx`, `midPx`, funding and size precision are separate fields. The documented response supplies no oracle publish timestamp. These documents specify an HTTP shape; they do not authenticate prices or prove source freshness.

## Explicit selection and all-or-nothing results

`Request` contains `Coin` and `PriceDecimals`. Names are exact and case-sensitive ASCII strings of 1–64 bytes from `[A-Za-z0-9_.-]`; spaces, namespace colons, aliases and prefix guessing are rejected. This is a first-DEX tool restriction, not a protocol asset-name rule. Each request must select a different name. Caller decimal places must fit the pricequantum tool's 0–18 range; `szDecimals` is never interpreted as price precision.

The full response must be a two-element array. The first element must be an object with a non-null array `universe`; the second must be a non-null context array of the same length. Each universe entry must be an object with a unique valid name, and every corresponding context must be an object. The current response supplies the pairing anew; no array index is cached across requests. Unknown additional provider fields are allowed only after the full JSON passes validation. A context for an unrequested coin need not have a usable oracle price; it still must pass all framing, object, duplicate-key and resource checks.

For each requested name, only its corresponding string `oraclePx` is parsed. Missing, null, numeric, zero, malformed, excessive-precision or overflowing requested prices fail the entire call and return `nil` observations. Unknown names and malformed or duplicate selections also fail. There is no fallback to mark/mid/previous prices and no partially successful result.

`pricequantum.Parse` converts each source decimal to the exact positive unsigned 256-bit tool carrier using the caller's decimal places. It uses no binary floating point or rounding. The output retains `RawOraclePx`, `PriceDecimals` and `Origin` (the selected endpoint URL). Output ordering follows request ordering. Those fields do not establish quote currency, chain market identity, source epoch, source timestamp, collection freshness, validator eligibility, report round, stake snapshot, coverage, finality or validity. No time is fabricated when the source omits it. No output field is named `ValidPrice`.

## HTTP and parsing budgets

`DefaultLimits()` supplies these local hard maxima. Every numeric budget must be positive and may only be tightened. They are not protocol validator or market limits, and the collector does not truncate to make an oversized source appear complete.

| Field              | Hard maximum                     |
| ------------------ | -------------------------------- |
| `MaxResponseBytes` | 4 MiB                            |
| `MaxAssets`        | 4096                             |
| `MaxRequested`     | 256                              |
| `MaxDepth`         | 32 nested JSON containers        |
| `Timeout`          | 15 seconds for the whole request |

HTTPS uses Go's normal certificate and hostname verification. `client=nil` or a nil transport uses a separate standard transport rather than the mutable global default. A caller may provide a standard `*http.Transport` with an explicit certificate-root pool. Custom round trippers, `InsecureSkipVerify`, custom TLS dialing and an overridden hostname inconsistent with the endpoint are rejected. The client, standard transport, TLS configuration and root pool are copied; caller inputs must be stable during the call. The copy disables redirects, proxy routing, cookies and automatic decompression, and bounds response headers to 64 KiB. Client timeout and caller cancellation also apply. It does not assign caller client settings or select an environment proxy. Go transport cloning can initialize internal HTTP defaults; it is not a promise that the original transport has no internal activity.

A supplied standard transport is trusted local program configuration. Its accepted dialing/TLS verification callbacks and explicit certificate roots are not parsed from remote data and are not a hostile-client isolation boundary. In particular, an accepted custom TCP dialer can change routing even though the selected URL is checked. HTTPS still uses normal certificate validation; this adapter's observations remain unverified regardless of the caller's transport. Runtime configuration of these callbacks, credentials, proxy policies or alternate trusted roots is not provided here.

HTTP is rejected by default. `AllowLoopbackHTTP=true` explicitly permits a literal loopback IP endpoint for local development/tests; names such as `localhost`, ordinary private-network HTTP and non-loopback HTTP remain rejected. This option checks the selected URL. It is not host isolation, a trusted source permission or an authenticated local service. Userinfo, fragments, query strings and opaque or non-HTTP(S) URLs are rejected. The collector does not fetch credentials or follow an alternate service URL.

Only HTTP 200 with `application/json` and absent/UTF-8 charset is accepted. Non-identity content encodings are rejected. Declared content length is checked, and the streamed body is read through a hard byte cap plus one byte for overflow detection. Cancellation and body-read errors return no observations. There is no default retry that could turn rate limits, disconnects or timeouts into stale success.

Before selecting any asset, the entire response is validated for UTF-8, proper escaped surrogate pairs, JSON grammar, maximum container depth, duplicate decoded object-member names and absence of a trailing value. The scan visits unknown fields too and uses `json.Number`, not float conversion. Selected fields are subsequently decoded as exact JSON strings and raw objects. Malformed unknown metadata cannot bypass the parser merely because this version does not use it.

## Integration and unfinished scope

The confirmed future route remains source collection → qualified validator signed report → report authentication and effective-stake median → chain confirmation → risk-engine use. This adapter implements only the source collection boundary. It cannot run inside a state transition, update chain price state, supply chain coverage or authorize a trade. There is no worker, cache, CLI/runtime endpoint, report encoder, key selection, source proof, price freshness/staleness policy, automatic restart or wallet price display here.

F6 market/source identity, permitted sources, units, report schema/eligibility and snapshot, coverage denominator/threshold, half-weight tie, timing and disconnect recovery remain centralized freeze blockers. Full F1–F8, ledger consensus/recovery, professional security/risk review and native Android/iOS behavior remain unfinished. Linux loopback HTTP/TLS tests do not establish provider uptime or native mobile certification. Windows build, packaging and toolchain installation remain cancelled.
