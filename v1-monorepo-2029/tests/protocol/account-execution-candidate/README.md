# Signed account execution candidate

This isolated module connects the existing complete-envelope cryptographic
matcher to a newly owned development account store. It does not change either
component, node dependencies, production entry points or RPCs. Only public test
signatures and explicit unverified development state are used.

`NewDevelopmentExecutor` creates a private store and core. Executor copies share
one mutex/core; zero executors and handles have no capability. `PrepareEnvelope`
first calls the existing real `accountproof.VerifyEnvelope`, then takes raw bytes
only from that opaque Match's owned complete envelope and calls store Prepare.
`Inspect` returns independent complete bytes, public cryptographic facts and the
full unchanged given-state projection. No caller projection, verified/approved
flag, signing key, supplied store or underlying handle is accepted or exposed.

`CommitEnvelope` checks owner/used, the 398-byte input cap and equality of every
complete-envelope byte. A mismatch does not consume the handle. Output buffers
are allocated before calling the owned store's recomputation/atomic publication;
after success the wrapper only copies values and marks its private handle used.
The lock order is always executor then store; there are no callbacks or IO.
Snapshot and explicit development-context changes retain the old store's
unverified, in-memory meaning and conservative revision invalidation.

The receipt links complete envelope/raw, public key, signing digest, candidate
ID, the live precommit scope/parameters, after accounts, fee debit/total and revision. `CryptographicMatch` and
`LocalCommitted` are true only on this successful local combination.
`Trust="unverified_development_state"`, `Durable=false`, `Finalized=false`,
`ProductionAccepted=false`, `FundsAuthorized=false`. The result is not a user
permission, authenticated balance, trusted simulation, persisted commit or
HotStuff-2/production receipt. Inputs must not be mutated concurrently by their
callers. Public slices returned by separate calls never alias private state.

All errors are fixed wrapper codes or whitelisted old proof/ledger codes with
fixed prefixes. Failures return nil executor, zero handle, whole-zero inspect
snapshot or whole-zero receipt as applicable, and preserve the complete state.
No signing, secret output, random generation, disk, network or RPC API exists.

Tests consume newly generated independent PUBLIC_TEST signed facts and scenarios
under `tests/vectors/transactions/signed-account-execution-v0.1.json`. They cover
complete facts, state/receipt transitions, proof-before-ledger rejection,
context/stale and sequence refusals, every-envelope-byte mismatch, copy isolation
and concurrent single publication. Root owns the one formal new Linux run and
vet; old suites, race, persistence, trusted state, finality and Android per-user
signing are not claimed by source formatting or this in-memory candidate.

When `SUPERFAST_SIGNED_EXECUTION_PACKETS` names root's actual shared-client
packet file, the consumer strictly requires all six fixture IDs with identical
complete bytes, then uses those actual packet bytes for preparation/scenarios.
Each real fixture preparation emits `CLIENT_PACKET_USED` for the evidence;
independent manually altered rejection inputs retain their declared bytes.
