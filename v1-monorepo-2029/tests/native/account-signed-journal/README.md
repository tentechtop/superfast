# Signed account-journal Linux consumer

This is a new consumer of the isolated signed/durable composition, not a wallet
signer or production ledger. The independent reference executed once using only
Python stdlib and the frozen `signed-account-execution-v0.1.json`. It copied the
existing complete public signed envelopes, candidate IDs, public keys, signing
digests and account expectations; no signature/curve/Keccak proof algorithm or
old test suite ran. Only the new canonical bootstrap, format-and-suite journal
domain, payload and outer file frames were constructed with SHA256. Original
source/corpus snapshots, actual command, both streams and observed exit code are
saved under `docs/progress/evidence/signed-account-journal-2026-10-14/reference-*`.
Before the first Go execution, static inspection found one reversed-bootstrap
state view whose expected account order still followed the caller input. Only
that view order and its reference helper were corrected; all original artifacts
were retained. A separate one-case check calls the corrected `state_view` and
compares its entire detached result. It does not regenerate framing, signatures
or account transition facts or rerun the reference main.

The new fixed facts contain two complete histories (two transfers, and three
close/reopen/transfer operations), two competing signed inputs sharing one nonce,
five complete bootstrap/domain bindings, and twelve replay refusals. The 44-byte
`SFASJID1` domain explicitly binds format version 1, signature suite 1 and the
complete base bootstrap ID. The append payload stores both the exact complete
envelope and its existing candidate TxID; it is not an unsigned side log.

The external Linux consumer checks complete file bytes, all state fields, and
all 19 live/replay fields. It covers input/returned-byte ownership, querying after
reopen, duplicate envelopes without debit or another append, permanent nonce and
generation after close/reopen, competing valid same-nonce candidates, full signed
input rejection before I/O, resource refusal without poison, shared wrapper
close, and a real permission-guard failure that poisons all copied wrappers.
Self-consistent outer frames containing wrong domains, versions, lengths, stored
IDs, bad signatures, duplicates or stale nonces are rejected without file repair.
An unsigned journal header cannot be opened as this signed mode.

A real child performs signed synchronous submissions and emits an ACK only after
the returned receipt views match the fixed complete facts. The parent observes
that ACK, sends SIGKILL, checks the actual signal status, and reopens the same
file to compare complete bytes, signed identities and permanent account state.
The empty normal child-helper invocation is not an independent behavior test.

The root integration owner cross-compiles and executes only this new package.
Set the absolute Linux fixture path and a private rootfs temporary directory:

```text
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go test -c -o <test-elf> .
SUPERFAST_SIGNED_JOURNAL_VECTORS=/mnt/f/workSpace2029/superfast/tests/vectors/transactions/signed-journal-v0.1.json TMPDIR=<private-linux-tmp> <test-elf> -test.v -test.count=1 -test.timeout=90s
```

The first command runs from `tests/protocol/account-signed-journal-candidate`.
Tests reject 9p/DrvFS journal directories; source and fixed corpus may reside on
the host mount. No Go behavior or device execution was performed by the reference
author. The root records actual tool/runtime, command streams, source, corpus,
ELF and Linux filesystem bindings separately.

Process death is not physical power loss. Full I/O fault cuts, race instrumentation,
authenticated initial funds/history, external freshness, anti-rollback, hostile
same-UID changes, clone/device fencing, consensus finality, Android/iOS custody,
per-transaction user authorization and professional approval remain `not_run`.
CryptographicMatch and LocalDurable have the limited meanings of public byte
identity and this local file boundary. FundsAuthorized, Finalized and
ProductionAccepted stay false. This candidate does not complete the chain or wallet.
