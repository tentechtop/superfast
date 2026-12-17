# Unique stake view candidate

Version 0.1.0, draft. `Build` aggregates unique caller-supplied positions into two independent views: consensus by validator, governance by principal owner. A repeated position ID is rejected even if its owner, validator or eligibility flags differ. Self stake and delegated stake use the same amount rule; identity and position counts add no weight.

`Input.Assumption` must explicitly equal `CallerSuppliedFinalizedEligibility`. This acknowledges an input assumption; it does **not** authenticate finalized state, validator/key registration, activation, exit, slashing or governance eligibility. The returned type is `UnauthenticatedView`. Its `QuorumCandidate` uses the unchanged `quorumbitmap` package and retains the complete supplied consensus denominator, including validators that never sign.

`Position.ConsensusEligible` and `GovernanceEligible` are independent. Governance may include qualifying principal outside the consensus set, and delegation leaves governance weight with its owner. At least one flag must be set. Governance aggregation neither creates a proposal snapshot nor locks, votes, unlocks or modifies principal.

`Amount` is positive and at most 256 bits in this candidate tooling carrier. Aggregate amounts use exact `big.Int` arithmetic and may exceed 256 bits. This does not select the network's native economic representation. Validator key mappings must exactly cover consensus-eligible validators; missing, extra, duplicate validator or duplicate key mappings fail. IDs remain opaque 32-byte syntax; a supplied keyID is not proof of a real key or PoP.

Default local work budgets are 65536 positions, 16384 validators and 65536 governance owners, with positive caller limits permitted only to tighten them. Exhaustion fails the whole construction. These budgets do not limit protocol validator membership or permit a reduced denominator.

`Anchor` supplies networkID, chainIDLE, genesis hash, height, rules digest and parent hash. Ledger and set commitments bind these fields, sorted unique positions, both eligibility flags and exact validator/key mapping. `Context()` returns all seven `contextwire.Context` fields with the derived set digest. `Anchor` omits that derived field to avoid circular hashing. The exact fixed layouts and independent vectors are in [the candidate specification](../../../../docs/protocol-freeze/unique-stake-snapshot-candidate.md).

All retained and returned amounts and slices are copies. Read-only methods can run concurrently; callers must not concurrently mutate inputs during `Build`. A nil or zero view rejects with zero/nil results. No production runtime, persistent history, P2P, signing, `ValidQC`, finality or funds API is added.

Scoped verification compiles only this new test package for Linux and actually runs its ELF binary under WSL; it does not run a Windows-target build. Independent Python uses only standard-library arithmetic and SHA256. See [actual batch evidence](../../../../docs/progress/evidence/f2-identity-wallet-2026-10-12/stake-native.json). Android/iOS, race, trusted-history integration and professional protocol review remain unrun.
