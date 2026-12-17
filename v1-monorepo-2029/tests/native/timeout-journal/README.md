# Timeout certificate journal composition candidate

This M0.04 / F1–F7 component stores an actually checked timeout certificate in
one Linux durable log and restores its monotonically increasing view floor.
The complete history descriptor remains **given and unauthenticated**. A TC
append is neither a local EXIT signing intent nor a vote, lock, final proof,
authenticated validator history, production signing permission, or funds
authority. `Snapshot` does not advance a height or claim that a block is final.

## Independent fixed facts

[`timeout_journal_reference.py`](../../vectors/consensus/timeout_journal_reference.py)
constructs only the new composition facts. It reads fixed old context,
certificate, and public BLS key/PoP data; it never imports the new Go code or
executes the old models/suites. The existing `py-ecc==8.0.0` provider signs three
new complete EXIT preimages using the old, explicitly public TEST scalars 1 and 2. It produces six individual TEST signatures and three aggregates under the
fixed standard POP signature DST. The four already fixed public PoPs are
checked as inputs to this new given bootstrap. There is no KeyGen, real key,
network access, production signer, or custom signature algorithm.

The parent evidence runner executes this command **once** after preserving the
source, fixed inputs, contract, interpreter, and provider archive. Exclusive
creation refuses to replace an existing corpus or report. Do not invoke the
command again to conceal a failed run.

```text
python -B tests/vectors/consensus/timeout_journal_reference.py --library-root .build/f2-core-py-ecc --generate --output docs/progress/evidence/timeout-entry-journal-2026-10-14/reference-generation.json
```

The result records raw SHA256/byte bindings, actual runtime/provider, facts and
limits. The runner retains stdout, stderr, actual process exit code, and source
snapshots separately. A model report does not establish a Go or native result.
No new Go or Python behavior has been run merely by writing this README.

The bounded corpus has 32 facts:

- Six complete bootstrap identities: base, equivalent caller order, changed
  weight, public-key assignment, given rules profile, and an exact 2/3
  denominator. The canonical descriptor sorts the entire table by raw ID;
  changing a field produces a different JournalID. Suite1 is fixed, rather
  than a caller-selected profile.
- One complete transcript: target 1 → 2 → max-u64. Each step binds the entire
  TC, EXIT preimage/ID, payload, outer frame/digest, complete receipt, complete
  replay view, complete state, and final file bytes. Two selected members carry
  70 of the supplied total100; the offline/nonselected 30 stays in the denominator.
- Seventeen append refusals: each of the seven context fields (chainID tested at
  its highest byte), wrong kind, nonzero bitmap padding, trailing bytes, valid
  point signed for the wrong EXIT, exactly 2/3, sparse signers, equal and lower
  targets after two ACKs, no advance after max-u64, and a one-record resource cap. Every refusal binds
  the unchanged full state and exact file bytes and has no receipt.
- Eight reopen refusals: truncated real file bytes, changed-bootstrap header,
  and otherwise self-consistent durable frames containing a bad payload
  domain, target mismatch, wrong signature, context mismatch, repeated target,
  or wrong certificate kind. Their outer SHA256 chains are recomputed; a valid
  checksum cannot replace the certificate, context, quorum, or monotonicity checks.

## Bytes and fixture schema

The bootstrap is `SFCTBOOT` + u16LE format1 + u16LE suite1 + namespace32 +
complete Context200 + u32LE member count + sorted members. Each member is
ID32 + KeyID32 + positive weightLE256 + canonical public-key48 + PoP96.
Its length is `248 + 240*N`; its whole SHA256 is JournalID. This width is a
local descriptor budget, not an economic rule or global validator limit.

The old durable header is `SFDLOG01` + u16LE1 + networkID32 + full chainIDLE32 +
genesisHash32 + JournalID32, exactly138 bytes. The new append payload is
`SFCTAPP1` + u16LE1 + target-u64LE + u32LE TC length + complete TC, `22 + TC`
bytes. The old outer frame is `90 + payload` bytes and commits its sequence,
previous digest, payload, and own digest. An initial state reports zero floor,
sequence, digest, and no TC, although its actual file already contains the header.

Root keys are `format`, `version`, `generatedAtUtc`, `sourceInputs`, `scope`,
`bootstraps`, `histories`, `appendCases`, `replayCases`. `sourceInputs` uses
`path`, `bytes`, `sha256`. Bootstraps carry the entire input and expected
canonical/header/state facts. Histories carry complete step projections and
file bytes. Append cases carry optional tightened `limits`, initial TC bytes,
the refused TC, and unchanged state/file facts. Reopen cases carry complete
file bytes and a fixed public error. Bytes use lowercase hex; numeric u64 and
weights use canonical decimal strings. Context retains the old exact seven
keys, including a complete 32-byte `chainIDLE`.

## Actual Linux consumer and limits

The parent runner binds the new isolated Go consumer to
`TIMEOUT_JOURNAL_VECTORS` and a fresh owned0700 Linux-rootfs temporary
directory. Actual file tests must compare all fixed fields/bytes, preserve bad
files, and verify changed descriptors cannot reopen the same file. The planned
real process test observes a child durable ACK, SIGKILLs that child, and reopens
the file. It must be labeled process termination, **not physical power loss**.
Only actual saved native streams can establish whether these behaviors passed.

Each live/replay projection's `cryptographicMatch` describes the supplied
complete EXIT signature equation; `localDurable` describes its local log
boundary. The initial state has no latest TC and reports `cryptographicMatch`
false. `trust=unverified_given_history`; history authentication, signing
permission, finality, and funds authority remain false throughout. Opaque
given ID/KeyID uniqueness and a valid PoP do not authenticate ownership,
historical activation, or unique underlying stake.

Old suites, whole consensus/recovery, local sign-before-EXIT intent, trusted
history, rule/set transitions, anti-rollback/global fencing, all I/O cut points,
race, real network, Android/iOS, physical power failure, actual funds, and
professional security review are not established by these facts. Windows
product build, packaging, and toolchain installation remain canceled.
