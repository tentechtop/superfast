# Quote set cross-author static review

Reviewer: /root/quote_set_owner. Status: passed for the bound static scope only. No unresolved findings.

This review covers the other authors’ typed Go test loader, independent Python and fixed corpus, candidate integration document and CI configuration. It does not self-review set.go, extra_test.go or the owner-added two-source permutation lines. Another author reviews those changes.

- Root typed test consumes all 25 report declaration fields, including nested Option publish time, constructs expected complete UnverifiedReport, then compares it with the getter from actual VerifyRaw; it never fabricates a match or signs in Go.
- Root fixture cache verifies two public synthetic PoPs and nine complete raw signatures once; the 60 independent analysis cases run once, with 13 positive summaries and 47 typed failures/zero analyses.
- Independent Python implements full SFQUOTE1 bytes and SFQKEY01 names from the text contract, validates synthetic public scalars/PoPs/signatures and fields/raw/IDs, uses exact unbounded integer arithmetic, and includes 12 literal arithmetic anchors.
- Fixed corpus covers every one of the 12 supplied scope fields, absent qualified and unqualified principal, shared quote key without identity weight, distinct delegated positions, exact half interval, zero price disclosure, full-width asymmetric LE price, uint8 255 precision, over-256 aggregate weights, all error classes reached by valid matches and explicit precedence probes.
- Candidate document distinguishes supplied full/qualified/reporting totals and opaque UnverifiedAnalysis from historical authority, real principal uniqueness, accepted reports, legal prices, freshness, coverage, tie choice, confirmation and risk use.
- CI additions use the existing locked Python requirement set, explicit library root, unique run/attempt output, the independent quote-set module and a dedicated evidence upload; OS matrix remains Linux only. Configuration is not a remote CI pass.

Both competing test drafts were saved as raw snapshots before choosing one active typed cache and two supplemental tests. Thus the active suite has six top-level tests and the independent 60-case corpus executes once. The owner snapshot is archived verbatim with exclusive creation; it is not an active second loader.

All bindings below are SHA256 of UTF-8 text with LF-normalized newlines:

| Path                                           | SHA256 LF                                                        |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| tests/protocol/quote-set-candidate/set_test.go | 35d40dae5d6f05082da5ced966c8594b00539f4c06207c81ad6c04e9b2239ed2 |
| tests/vectors/oracle/quote_set_reference.py    | 3605fd53527c8f891142e2148861c7951703d6b8ef75bb85961bee6bb663352d |
| tests/vectors/oracle/quote-set-v0.1.json       | a4af39e2f798ae08b05bd47e10db3ba89e0fe741415b1f122f6514d07b0cc037 |
| docs/protocol-freeze/quote-set-candidate.md    | 0b46d40e91caa4c4610724816a0def1ab9a603f9aa8e83b4f315d769bd392f0d |
| .github/workflows/foundation.yml               | 298ea04d940e194738a311762c43a62168bda3eb72872945f29deb690bb8fc50 |

Go/vet/ELF/Python execution belongs to separately recorded root/reference evidence. This review performed only source and fixed-data inspection; it grants no remote CI, professional freeze, production price authority, full blockchain/wallet/native funds or Windows approval.
