# Received TC/QC1 durable proof-image candidate

This isolated M0.04 / F1–F7 component puts received timeout and first-phase
certificates, plus a terminal pair of conflicting first-phase certificates,
in one Linux durable log and one observation image. Full supplied history is
still unauthenticated. Cryptographic matching and local durability grant no
protocol lock, Safe1 result, block validity, signing permission, finality, or
funds authority. A TC record is not a local EXIT signing intent.

## Independent new facts and generation

[`proof_image_reference.py`](../../vectors/consensus/proof_image_reference.py)
uses fixed public inputs and the existing `py-ecc==8.0.0` provider. It imports
only the prior Python byte/helper definitions without executing their `main`
or old suites. It copies the prior three fixed TC envelopes rather than
generating their signatures again. The entire given bootstrap is bound to
its fixed canonical bytes/ID, and its four fixed public PoPs are checked as
inputs to this new composition.

Five new complete PREPARE messages are independently signed with public TEST
scalars: view0/blockA, view1/blockA, view3/blockA, view1/blockB, view0/blockB.
The first proof of view1/blockA uses weight70 of the complete100; another valid
proof of that exact proposition uses weight90. Its different signer bitmap
and aggregate bytes preserve the same canonical PREPARE ID. Cached individual
signatures require eleven new TEST Sign calls and six aggregate constructions.
No KeyGen, real secret, network, production signer, or new dependency is used.

After preserving the source, final contract, fixed inputs, interpreter, and
provider archive, the parent runner executes this command **once**:

```text
python -B tests/vectors/consensus/proof_image_reference.py --library-root .build/f2-core-py-ecc --generate --output docs/progress/evidence/consensus-proof-image-2026-10-14/reference-generation.json
```

The generator exclusively creates the corpus/report, refuses overwriting,
and binds raw SHA256/byte counts and runtime/provider paths. Parent evidence
retains original stdout/stderr, actual process exit code, and before/after
snapshots. A model report does not establish a native result. Python and Go
behavior are not run merely by creating these source files.

The corpus is bounded to 24 facts:

- One complete given bootstrap and the new journal domain/header/initial image.
- Two full five-ACK histories. Both begin TC1 → QC1v0/A → TC2, explicitly
  retaining QC1 → QC1v1/A. One ends with QC1v1/B and the other with QC1v0/B.
  Both preserve highest observed QC1v1/A while recording the exact two
  conflicting proofs and publishing a terminal image. The older-view case
  tests a conflict against a previously accepted proof after a higher view
  was observed; it cannot be hidden by a lower-view refusal.
- Eight observation refusals: future QC1 without entry, an unaccepted lower
  view, same canonical ID with different valid proof bytes, same TC, a TC
  after terminal, wrong valid-point signature, complete chainID mismatch,
  and one-record resource cap. Every case binds the whole unchanged image,
  exact file bytes, and absent receipt; invalid external proof does not halt.
- Thirteen whole-open refusals: old TC-only namespace, truncated terminal
  file, unknown frame kind, bad QC1 signature, future QC1, same-ID record,
  conflict incorrectly encoded as kind2, kind3 without accepted proof,
  nonmatching first raw, mismatched views, same canonical ID, a record after
  terminal, and a maximum1771-byte payload with trailing QC1 carriers. The malformed composition payloads have
  self-consistent complete outer sequences/digests and require semantic
  rejection. No valid prefix is returned or bad file repaired.

The `maximum-payload1771-trailing-qc1` fact has two876-byte carriers in a fully
formed kind3 payload and exact independent outer record/file bytes. With the
fixed four-member descriptor, a valid QC1 must be365 bytes; it therefore rejects
`REPLAY_QC1_TRAILING` before association. It does not claim a valid4096-member
certificate. Native inspection of that same real file can independently compare
all1771 payload bytes and the fixed footer digest against the new digest helper;
it must not shrink the data or fabricate keys to cover the upper byte boundary.

Before any model or Go execution, independent source review identified that
an older **already accepted** view's conflict must still terminate the image.
The final contract uses a bounded per-view first-proof history; highest
observed fields continue to be monotonic. The previous draft was superseded
before generation, with no executed failure or changed fixed oracle.

## Exact byte and projection bindings

The old complete `SFCTBOOT` descriptor remains `248 + 240*N` bytes. The new
JournalID is SHA256 of exactly44 bytes: `SFCPJID1` + u16LE format1 + u16LE suite1

- that old full bootstrap ID32. The old Header138 carries the complete network
  triplet and this new ID. Old TC-only and proof-image logs cannot be reopened
  as each other. No new certificate or PREPARE encoding is invented.

Every append payload begins `SFCPAPP1` + u16LE1 + kind-u8, eleven bytes. Kind1/2
add u32LE length and the complete TC/QC1. Kind3 adds u32LE first length + first
complete QC1 + u32LE second length + second complete QC1. Outer durable frames
retain the old `90 + payload` width, complete SHA256 chain, and continuous
sequence. TC/QC1 local maxima844/876 and payload1771 are component budgets,
not validator-count or economic protocol rules.

All25 image fields are fixed: complete Context, namespace, journalID,
memberCount/totalWeight, viewFloor/latestTC, highest observed QC1/preimage ID/
view/blockHash, full ConflictA/B, halted, sequence/recordDigest, Meaning/Trust,
LocalDurable/CryptographicMatch, and five false history/block/signing/finality/
funds flags. Entry/replay has exactly Kind, full Payload, and that entire Image;
only the image Meaning differs between live and replay views. Initial floor,
sequence, digest and proof fields are zero/empty. The complete recorded TC/QC1
bytes are compared, rather than only a success flag.

Root keys are `format`, `version`, `generatedAtUtc`, `sourceInputs`, `scope`,
`bootstraps`, `histories`, `observeCases`, `replayCases`. Context keeps the old
seven exact keys including32-byte `chainIDLE`; other bytes use lowercase hex
and a `Hex` suffix, u64/weight values canonical decimal strings. Histories
contain operation/input, full payload/frame, live/replay/image, and entire file
bytes. Refusals contain initial operations, optional tightened limits,
attempted operation/input, full unchanged image/file, and fixed error code.
Scope has eleven descriptive limit fields, including `authority=none`,
`blockValidated=false`, and `protocolLockImplemented=false`.

## Native execution and remaining limits

Root's new Linux consumer selects `^TestProofJournal` and reads
`CONSENSUS_PROOF_JOURNAL_VECTORS`. Its real files use a fresh owned0700 directory
on Linux rootfs. Native execution must compare all fixed fields/bytes, exact
failure/no-write behavior, bounded per-view history, copied handles, terminal
reads/refusals, and strict reopens. An actual child ACK → SIGKILL → full reopen
can show process recovery; it cannot demonstrate physical power-loss durability.
Only saved actual native streams establish which scenarios passed.

The former TC-only suite and old BLS/model suites are not rerun here. Whole
consensus, trusted historical membership/stake ownership, block/parent/execution
validation, protocol locks/Safe1, view-entry/STATUS/timer/signing/commit,
known HALT/freshness/anti-rollback/clone fencing, all I/O failure cuts, race,
physical power failure, network, Android/iOS, wallets/real funds, and professional
security review remain unestablished. Windows product builds, packaging, and
toolchain installation remain canceled.
