# F1 finite SafetyCore model, candidate 0.1.0

This independent Node.js standard-library model implements a reviewable part of
the draft [state machine](../../../docs/protocol-freeze/consensus-state-machine.md)
and [model specification](../../../docs/protocol-freeze/consensus-model-spec.md).
It imports no Go node, wallet SDK or production QC implementation. It is neither
a running consensus node nor a complete F1 acceptance result.

The model source version and the input protocol revision are separate: JSON
reports identify the actual specification titles and their LF hashes. Reports
from before a specification clarification remain unchanged; a new run records
the new input revision rather than replacing historical hashes.

## Fixed scope and commands

`configs.json` fixes C01 `(1,1,1,1)`, C02 `(4,3,2,1)` and C04 `(2,2,1,1)`, member 4
Byzantine, height 1, complete valid fixed-parent blocks A/B and views 0..2. All
normal instances require positive integer weights and `3F<W`. Node.js >=22.11.0
is the existing workspace prerequisite; no extra dependency is installed.

```sh
node --test tests/models/consensus/model.test.mjs
node tests/models/consensus/run.mjs --max-view 0 --max-states 1000000 --max-ms 60000 --output single-view.json
node tests/models/consensus/run.mjs --max-view 2 --max-states 100000 --max-ms 30000 --output three-view.json
node tests/models/consensus/run.mjs --mode witness --output witnesses.json
node tests/models/consensus/run.mjs --mode mutations --output mutations.json
```

The CLI also accepts `--configs C01,C04`, `--max-depth N`, and `--mutation NAME`
for explicit mutation exploration. Output parents must already exist. Exit 0
means the selected **local** exploration finished, witnesses replayed or expected
mutation probes found counterexamples. Exit 2 means an exploration was
`interrupted`; exit 1 means an unexpected invariant/tool failure. State, wall-time
and depth budgets never become a successful complete exploration. The default
three-view budgets may be too small; unfinished work remains open. `--max-view 0`
is a deliberately smaller slice, not the required multi-view acceptance matrix.

Every JSON report includes tool/model versions, complete invocation, LF SHA256
source hashes, configuration, examined state/transition counts, reached depth,
budget/termination reason, nonvacuity traces and exclusions. Semantic view bounds
have an explicit `BoundReached` action/state. That state can accept late final
proofs; it is not a liveness success. Checked-in evidence belongs under
`docs/progress/evidence/consensus-model-2026-10-12/`.

## Requirements → implementation → checks

| Candidate requirement | Independent implementation | Executed check |
| --- | --- | --- |
| Strict historical-set `3Y>2W`, distinct members, exact integers | `core.mjs`: `exactWeight`, `strictQuorum`, certificate admission, independent I04 assertion | C01/C02/C04 explorations; exact-2/3, duplicate/alias and >2^53 unit cases; `quorum-ge` and `count-duplicates` counterexamples |
| Same-view/phase one honest proposition; second phase same block if a first intention exists | Separate `j1/s1/j2/s2`, guarded transitions, I02 | Explorations; node 3 independently signs phase two without a phase-one vote |
| Persist intention and lock before signing | Separate `PersistVote1Intent/SignVote1`, `LearnQC1/PersistVote2Intent/SignVote2`, `PersistExit/SignExit`, I03 | Explorations; `sign-before-persist` reachable counterexample |
| Safe1 with strictly higher matching justification; no timeout/TC lock clear | Per-receiver durable `lock`, `safe1`, I07; honest leader uses own highest learned QC | Explorations; explicit Safe1 cases; `timeout-clear-lock` counterexample |
| Monotone EXIT, weighted amplification, TC entry, no new exited-view vote | Separate EXIT journal/sign history, fixed-weight TC, local view/floor and bound flag, I06 | Multi-view witnesses/exploration; late old QC1; `old-vote-after-exit` counterexample |
| QC1 alone is not final; QC2 binds phase/view/block/context/logical QC1 ID | Separate QC1/QC2 propositions; matching final transition, I05 | Two-phase nonvacuity; different signer subsets; `one-phase-final` counterexample |
| Honest final receivers agree, even after EXIT | Per-receiver final proof and all retained signed/certificate history, I01 | Exploration; late QC2/DECIDE witness and abstract commits |
| Nonempty coverage | `scenarios.mjs`: actions replayed through the same enabled transition relation and assertions | A/B, VOTE1/QC1/VOTE2/QC2, all honest abstract commits, views 0/1/2, `BoundReached`, old proof after EXIT |
| Truncation must remain incomplete | `checker.mjs` and exit codes | State/depth interruption tests; actual finite-budget reports |

`CommitAbstract` records the final block only. It does not model or validate disk,
state execution, receipts or real atomic ledger application. I08, I09, I10, I11
and I12 are **not** accepted in their full protocol scope. Typed malformed-domain
proof unit cases do not turn this into full network-domain exploration. No real
signing key, curve, BLS aggregation or F2 bytes exist here.

## Explicit network and timing abstraction

Honest signatures are unforgeable typed atoms bound to a fixed context and phase.
All Byzantine signatures for A/B and both phases/EXIT targets may already exist;
the adversary can reveal any subset without changing any honest record. Once an
honest signature exists it remains in global history. Building a QC is selectable
when enough actual signed atoms exist. Each receiver can learn any built QC
independently, or never learn it. Learning a QC at one honest node never teaches
another node its lock.

The scheduler can choose any enabled action and has no fairness, synchrony or GST
assumption. Delaying forever, dropping and repeated identical delivery are
stuttering/omitted deliveries. Global history availability is a **safety
over-approximation**: it can additionally deliver evidence a literal lossy queue
would have lost, which cannot exclude a safety counterexample. It is not claimed
equivalent to a raw message multiset. Raw repeated/aliased authenticated packets
are exercised in certificate validation and the duplicate-count mutation; full
queue multiplicity, wire resource bounds, STATUS and delivery bookkeeping remain
open. Certifying phase-one and phase-two signers need not be identical. Logical
QC1 identity excludes signer subset; all valid proofs of the same proposition
merge after independent weight checks.

An honest leader persists a unique proposal for its view using its own highest
learned QC1, or BASE if none. Byzantine leader proposals can equivocate. For
safety only, the fast/slow gate is over-approximated as open on entry. No node can
enter a future view without strict weighted TC. VOTE1 still requires Safe1; TC
and EXIT preserve locks. Neither the wait budget nor collecting STATUS is assumed
to give a leader all honest locks. This does **not** check Pacemaker convergence,
the adjacent-view fast gate, clocks, or T03/T04/T08 liveness claims.

Standalone `LearnQC1` requires `QC1.view<=currentView`; a future certificate cannot
raise the lock before legal TC entry. The model does not implement its quarantine
cache. At the actual signing step, a prior intention still needs a legal current
view, floor/EXIT and Safe1 or a matching second-phase lock. A complete same-height
FinalProof may be verified without the receiver first entering its proof's view;
setting `final` permanently disables new votes and timeouts at that height. This
terminal proof path cannot preserve a lower-view signing privilege.

The deduplication key retains all honest first/second intentions and signatures,
their justification, EXIT journal/signatures, per-node lock/view/floors/final and
abstract application, honest proposal/outbox choices, all built QC1/QC2 and TC.
Old signatures/certificates are never pruned on EXIT or final acceptance. Pure
validation and idempotent delivery without a state change are stuttering. The
state graph is explored depth-first without node symmetry or partial-order
reduction. No truncated graph is marked complete.

## Remaining acceptance and mutations

Six supported mutations each have a reachable replayable probe and independent
expected assertion: `one-phase-final→I05`, `quorum-ge→I04`,
`count-duplicates→I04`, `sign-before-persist→I03`, `timeout-clear-lock→I07`,
`old-vote-after-exit→I06`. A probe is an actual enabled trace, not an exhaustive
mutation-space check. Assertions use the correct strict mathematical predicate;
they do not copy the mutated admission rule. The nonvacuity witnesses are
existence checks, never proofs that all fair schedules commit.

Full three-view completion, C03/C05/C06/C07/C08, all T01–T16, Recovery,
Pacemaker, Handoff, malformed network/domain exploration, Byzantine fault-bound
violations, rollbacks/key clones, F2/F4/F5/F7/F8 integrations, cross-instance
weighted safety induction, fixed original manuscript and professional review
remain open. No full F1/F1–F8 freeze or chain/funds implementation is authorized
by these finite reports. The parent task owns manifest and handoff integration.
