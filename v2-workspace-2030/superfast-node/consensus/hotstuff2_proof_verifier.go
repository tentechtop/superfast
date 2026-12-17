package consensus

import (
	"crypto/sha256"
	"encoding/json"
	"sync"
)

const hotStuff2ProofCommitteeLimit = 4

// HotStuff2ProofVerifier is owned by one ledger/node, never a global cache.
// Callers still select a locally authenticated committee and check ancestry,
// reward identity, state and durable commit. Only exact successful QC math is
// reused by the existing bounded engine cache. It holds no signer or key.
type HotStuff2ProofVerifier struct {
	mu      sync.Mutex
	engines map[[32]byte]*HotStuff2Engine
	order   [][32]byte
	next    int
}

func (verifier *HotStuff2ProofVerifier) Verify(chain string, snapshot EpochSnapshot, proof HotStuff2CommitProof) error {
	// Bind the WHOLE committee, including public keys and weights, not merely
	// a claimed root. Retain a decoded private copy to prevent caller aliases.
	wire, err := json.Marshal(struct {
		Chain    string
		Snapshot EpochSnapshot
	}{chain, snapshot})
	if err != nil {
		return err
	}
	key := sha256.Sum256(wire)
	verifier.mu.Lock()
	defer verifier.mu.Unlock()
	if engine := verifier.engines[key]; engine != nil {
		return engine.VerifyCommitProof(proof)
	}
	var owned struct {
		Chain    string
		Snapshot EpochSnapshot
	}
	if err := json.Unmarshal(wire, &owned); err != nil {
		return err
	}
	engine, err := newHotStuff2ProofEngine(owned.Chain, owned.Snapshot)
	if err != nil {
		return err
	}
	if err := engine.VerifyCommitProof(proof); err != nil {
		return err
	}
	if verifier.engines == nil {
		verifier.engines = make(map[[32]byte]*HotStuff2Engine)
	}
	if len(verifier.order) < hotStuff2ProofCommitteeLimit {
		verifier.order = append(verifier.order, key)
	} else {
		delete(verifier.engines, verifier.order[verifier.next])
		verifier.order[verifier.next] = key
		verifier.next = (verifier.next + 1) % hotStuff2ProofCommitteeLimit
	}
	verifier.engines[key] = engine
	return nil
}
