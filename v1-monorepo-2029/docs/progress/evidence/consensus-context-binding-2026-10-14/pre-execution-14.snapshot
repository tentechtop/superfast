# Complete consensus-context binding consumer

The new `contextbinding` candidate checks the complete seven-field given context
around the existing PREPARE, COMMIT and EXIT carriers. The Python reference reads
the old fixed public byte/ID facts and written layouts; it does not import or
execute Go, the new implementation, or any old suite. It constructs only the new
binding projections/refusals using stdlib offsets, integers and the already
specified single SHA256 of complete canonical bytes.

The planned corpus contains 61 cases: five complete phase-specific projections,
21 caller-context differences, seven changes affecting only COMMIT's accompanying
PREPARE context, four linkage refusals, 21 malformed phase inputs, and three
precedence cases. ChainID's high bit is checked independently. The maximum-u64
case and all-zero syntax case remain unverified givens. Each successful COMMIT
projection compares its complete value, PREPARE value, both original byte arrays,
both IDs, Meaning and Trust; no missing field is filled from a zero default.

The root integration owner executes generation once, captures both streams and
the observed exit code, and saves immutable source/corpus snapshots and input
bindings under `docs/progress/evidence/consensus-context-binding-2026-10-14`:

```text
python -B tests/vectors/encoding/context_binding_reference.py --generate --output docs/progress/evidence/consensus-context-binding-2026-10-14/reference-generation.json
```

The reference author only prepares source and supplies that command. Source
existence is not a generation or execution result. The root subsequently runs
only the new Go package's Linux consumer, supplying an absolute fixture path in
`CONTEXT_BINDING_VECTORS`; existing contextwire/contextid suites are not rerun or
counted here. Any formatting adjustment preserves the original generated corpus
and must compare complete parsed JSON without recomputing the expected facts.

Scope metadata describes `authority=none`; context authentication, membership,
signatures, quorum, finality, voting and funds authorization all remain false.
Actual projections have only their phase-specific bytes, values, IDs, Meaning
and `unverified_given_context` Trust. A successful Snapshot boolean means data
exists; it is not a verification or permission. Production consensus, genuine
historical context, BLS/PoP/TC/QC, stake weighting, Safe1, durable signing,
network/clock behavior, other native platforms, performance and professional
approval remain unverified. This does not complete F1/F2 or the chain/wallet.
