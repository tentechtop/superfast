# M0.04/F1 finite SafetyCore evidence — 2026-10-12

Implemented an independent explicit-state SafetyCore under
`tests/models/consensus/`. The checked instance has H=1, blocks A/B, C01/C02/C04,
Byzantine member 4, exact fixed-set weights and views 0..2. It does not import
business-node consensus code. Windows build, installation and phone operations
were not run in this batch.

The result is a **completed one-view slice and an unfinished three-view space**.
The finite network and timing abstraction, invariant boundaries, requirement
mapping and CLI are in [the model README](../../../../tests/models/consensus/README.md).
Machine-readable commands, actual exit codes and input LF hashes are in
[run-summary.json](run-summary.json). The independent engineering review is in
[review.md](review.md); it does not replace professional review.

## Actual final runs against candidate v0.1.1

Tool: Node.js **v24.16.0**, win32/x64, standard-library depth-first explicit checker;
model source version **0.1.0**. Those versions are separate from protocol input
v0.1.1. The exact Node executable, CLI arguments and per-run timestamps are
recorded in each JSON report. All source inputs are UTF-8 normalized to LF for
SHA256. `.stdout.txt` files are byte-preserving copies of original `.log` outputs
so the evidence remains Git-visible despite the repository's global `*.log`
ignore rule. Original logs and reports remain on disk.

| Run | Actual exit | Actual result and scope | Evidence |
| --- | --- | --- | --- |
| `node --test tests/models/consensus/model.test.mjs` | 0 | 17/17 passed; includes future-QC1 entry restriction and signing-time recheck cases | [stdout](final-v011-tests.stdout.txt) |
| `node tests/models/consensus/run.mjs --max-view 0 --max-states 1000000 --max-ms 60000 --output …/final-v011-single-view.json` | 0 | All reachable one-view states completed for three configurations | [JSON](final-v011-single-view.json), [stdout](final-v011-single-view.stdout.txt) |
| `node tests/models/consensus/run.mjs --max-view 2 --max-states 100000 --max-ms 30000 --output …/final-v011-three-view-budget.json` | 2 | All three configurations `interrupted`, `state_budget`; no whole-space pass | [JSON](final-v011-three-view-budget.json), [stdout](final-v011-three-view-budget.stdout.txt) |
| `node tests/models/consensus/run.mjs --mode witness --output …/final-v011-witnesses.json` | 0 | Actual enabled traces replayed; existence/coverage only | [JSON](final-v011-witnesses.json), [stdout](final-v011-witnesses.stdout.txt) |
| `node tests/models/consensus/run.mjs --mode mutations --output …/final-v011-mutations.json` | 0 | Six reachable expected assertion counterexamples; not exhaustive mutant spaces | [JSON](final-v011-mutations.json), [stdout](final-v011-mutations.stdout.txt) |
| Prettier limited to the seven owned model files | 0 | Matched files use repository code style | [stdout](final-v011-format.stdout.txt) |
| Recompute current source LF SHA256 against all four final reports | 0 | Seven model files and two v0.1.1 specs all match; no mismatch | [JSON](final-v011-source-freshness.json) |

Final one-view exploration:

| Config | Unique states | Examined transitions | Reached depth | Elapsed ms | Complete within bounds |
| --- | ---: | ---: | ---: | ---: | --- |
| C01 `(1,1,1,1)` | 329925 | 1046563 | 34 | 4138 | true |
| C02 `(4,3,2,1)` | 149075 | 471785 | 34 | 1769 | true |
| C04 `(2,2,1,1)` | 49929 | 156247 | 34 | 587 | true |

Final three-view exploration:

| Config | Unique states | Examined transitions | Reached depth | Elapsed ms | Complete within bounds |
| --- | ---: | ---: | ---: | ---: | --- |
| C01 | 100000 | 277462 | 70 | 1573 | false — state budget |
| C02 | 100000 | 277379 | 70 | 1546 | false — state budget |
| C04 | 100000 | 280051 | 56 | 1596 | false — state budget |

Three-view interrupted prefixes found no checked invariant violation. That is not
a result for the remaining reachable states. `BoundReached` is an explicit
semantic state at the view limit, distinct from an engineering budget cutoff and
from successful liveness.

At H=1, view 0 leader is honest member 2; Byzantine member 4 becomes leader at
view 2. The completed one-view slice therefore does not complete malicious-leader
coverage. The three-view graph includes that leader, but remains interrupted.

## Nonempty paths and negative evidence

For each configuration, the recorded enabled traces actually reach both A and B,
VOTE1, QC1, VOTE2, QC2 and all three honest abstract commits. Additional traces
enter views 0/1/2, reach EXIT/TC/BoundReached, then deliver an old QC2 final proof
to the remaining honest receivers. A separate trace delivers old QC1 after TC
without creating an old-view second signature. Node 3 can sign phase two after
independent QC1 validation without having signed phase one; phase-one and
phase-two signer sets differ while sharing the logical QC1 identity.

The original six mutation probes remain precisely scoped:

| Variant | Actual first violation | Trace depth |
| --- | --- | ---: |
| `one-phase-final` | I05: final without second certificate | 9 |
| `quorum-ge` on C04 | I04: exact 2/3 admitted | 6 |
| `count-duplicates` | I04: repeated member 4 counted three times | 1 |
| `sign-before-persist` | I03: no matching durable intention | 2 |
| `timeout-clear-lock` | I07: timeout erased an existing lock | 10 |
| `old-vote-after-exit` | I06: persisted EXIT did not forbid a new old-view vote | 4 |

The `mutations.json` probes stop at the first matching violation. They do not
claim the clear-lock probe itself reached I01. The independent review records a
separate longer clear-lock trace, continuing beyond the I07 failure, that reaches
conflicting honest final values; its normal-model control refuses the unsafe
first vote. That stronger trace belongs to the review evidence.

## Input lineage and remaining acceptance

The first reports [single-view.json](single-view.json),
[three-view-budget.json](three-view-budget.json), [witnesses.json](witnesses.json),
[mutations.json](mutations.json) and [15-test stdout](tests.stdout.txt) retain their
original inputs. After the parent clarified future-QC1 entry and signing-time
conditions in v0.1.1, the final-prefixed reports were independently rerun; no
historical hash was replaced to imply a run against a later revision.

Final v0.1.1 specification LF hashes:

- `consensus-state-machine.md`: `6a984dce361287a21199cfe78574afb8521ad40de7e4ec716698addf31a91cb1`
- `consensus-model-spec.md`: `24356c7efb3ea0e3ac6ae6010fbd04cd0ca251a99cb724f00fe7a5cc9e6c7a1e`

All seven model-source hashes are in the final JSON reports and run summary.
Completed commands returned before the process audit; the final audit of model
CLI and test commands is recorded in [process evidence](final-v011-processes-end.json).

This batch leaves full F1 `not_run`: the complete three-view graph, other required
configurations, all T01–T16, actual message multiset/wire/resource behavior,
production cryptography/F2 encoding, Recovery/disk/rollback/key-clone handling,
Pacemaker/STATUS/fast-slow gates/GST/fairness/liveness, multi-height Handoff,
validator/rule changes and complete I08–I12 are not validated. `CommitAbstract`
does not execute, store or apply a real ledger/receipt. Cross-instance induction,
fixed original manuscript, F2/F4/F5/F7/F8 integration and professional reviews
remain open. The parent owns manifest, progress/session integration and handoff
sync/check; this finite model does not freeze a protocol or enable chain/funds
implementation.
