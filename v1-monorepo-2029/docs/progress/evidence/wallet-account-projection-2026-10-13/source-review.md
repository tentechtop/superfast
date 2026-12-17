# Wallet account projection independent source review

Status: **passed**, source-only engineering review, 2026-10-13T04:49:31.834Z. Reviewer: /root/native_review_lifecycle_review. Professional approval, full protocol freeze, production acceptance and milestone completion are all **false**. Unresolved source findings: 0.

The revised pure wallet calculator matches the read-only Go Plan order and complete projection semantics: strict copied declarations, owned raw binding, permanent sequence checks, exact LE256/u64 math with wider intermediates, minimum balances, fees and conservation. Its frozen result remains candidate_plan / unverified_given_state / applied=false / signatureVerified=false. It adds no state or signing authority.

The arithmetic uses normalized base-256 digits. Additions, decimal conversion and multiplication operate on bounded small integers; the fee product retains up to 320 bits. Debit, recipient balance and conservation retain high carries before comparison. Nonce and close generation maxima reject before increments. Internal arithmetic is not exported by the shared public index.

Fixed RAW mapping reads only a known imported decoder error's own data code from the whitelist. Unknown, foreign or accessor codes map to RAW_INTERNAL, and caller error text does not become a result message. Strict raw decode and re-encode occur before given-state descriptor access. All exposed nested records contain copied primitive values and are frozen.

**Review correction:** I incorrectly inferred that the original non-multiline JavaScript end anchors accepted trailing line terminators. Root's actual preserved-module probe passed all 29 new terminator tests (28 cases plus parent), with fail=0. The preserved compiled module hash and environment-variable loader confirm it used the original module. I withdraw the defect claim. The explicit character checks and added regressions are retained as an input-check refactor, not a demonstrated vulnerability fix. The helper expected failure and asserted before creating regression-first.json; that expectation failure must not be recorded as a wallet failure.

Root's original formal result is 173/173. Root's revised validation is 202/202, 0 failures/skips and six exit-0 format/type/consumer commands. The reviewer verified 15 current producer source bindings and both sets of command raw streams, and read the TAP totals; the reviewer did not repeat functional execution. The old 75 plan facts (16 success/59 refusal) and 16 classification facts remain read-only. Missing original Node/native runner bytes are explicitly preserved as unavailable in first-source-observations.json; their original hashes and reports remain intact.

The revised native runner designs 100 cases. All run before entry condenses the final log: successful names are explicitly omitted, while engine, counts, errors, boundary flags and failed names remain. This source report does not claim actual native execution; APK/maps/installed process/log review remains separate. No Go, Python, old suite, build or ADB operation was performed by this reviewer. Only evidence/file association and hashing ran.

Source binding digest: 0bb787644ea2fd9e8cbfbecdba100617708ce59b7bf4722819e837bc91a90861. There are 15 current producer bindings plus two read-only reference bindings. Raw bytes and LF digests, observed commands, limitations and the withdrawn finding are recorded in source-review.json.

| Source | SHA-256 of LF bytes |
| --- | --- |
| packages/wallet-ui/src/accountProjection.ts | ac1192b787ef5b353014c8cbabd067a14925ee1594fed1cdaf410b8a0306e6b7 |
| packages/wallet-ui/src/accountAmounts.ts | 127fd756e972f7fe865316ff517cde9896311f48b7d23d6bdbc66d8cc503cfcb |
| tests/wallet-account-projection.test.cjs | 48b8fdd973e05406770919ba8da66ceca083dc886dd3c8dd3247c1bcae282baa |
| tests/native/wallet-account-projection/runner.ts | 661e546cf2e1c8d6a619bf4fe2ada47f1a9b3924bb26fc956a5ac20382237cc4 |
| tests/native/wallet-account-projection/index.js | 239d0c0982c3a18397f55c9f8484ddd80bc71cce510f034d3de7b96320a69bcf |
| docs/protocol-freeze/wallet-account-projection-candidate.md | f7042c546ddaf18a83a9110d84ef3b67d3a18fb344d8381c995ae50ef2073804 |
| packages/wallet-ui/src/accountIntent.ts | 1d1bcea1404d3e7510b96c5a22a7af219be81e598ec59bcb6e9e075db1cd6faf |
| packages/wallet-ui/src/index.ts | 086326fffeb3c859a4768d376480e39fa0d6e16588ae22a4b434324ed48f0808 |
| tsconfig.shared.json | 02c06d80d82e723a34d8cbb49b1c33572d53c6f2df14de96b2b238fe18fc66c0 |
| tsconfig.json | 4961f809614fc375c0974d8eac5baf82ba77cf031abbf17f0f6c102e1d8f24ff |
| package.json | 6a2876966a454b040cb4c55b1034690b3f089b51ef493db24bf50b50120bf032 |
| package-lock.json | 0e4246ac13e0bd7f503955c3de7eb1aad14dd2301a846b38811c16c093674fba |
| superfast-wallet/babel.config.js | d76a3a8625b204efa0f42c4bdd220f484211798f88a56f2e784bc082231cc292 |
| tests/vectors/transactions/account-plan-v0.1.json | b92cabfbb7ac312e74ddae5eebd300b021db6017ec2bb426480763445bf798e2 |
| superfas-node/internal/protocol/accountplan/plan.go | dfcc1f66b609dcbc9fe3a4ea5f68ec92bd134893e0547a409430802a7fd22567 |
| docs/protocol-freeze/account-plan-candidate.md | 32c5e49d5d76a959f4e5cc52bbe76b313fc6e396938a0f2536acae709e48cde0 |
| tests/vectors/transactions/account_plan_reference.py | d15d8cf989036d3fe176572d908f54bc354084281d738758b56a4f0be46768b1 |

Given-state calculation does not establish trusted ledger history, signature verification, source-authorized parameters, fee allocation, durable commit or funds permission. These checks do not finish the chain, wallet or full protocol freeze.
