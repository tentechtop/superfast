package consensus

import (
	"encoding/json"
	"sync"
	"testing"
)

func TestHotStuff2SharedProofVerifierBindsAllInputsAndOwnsCommittee(t *testing.T) {
	f := newHS2Fixture(t)
	leader := f.leader(1)
	proof := f.round(t, f.proposal(1), f.start)
	snapshot := leader.config.Snapshot
	var verifier HotStuff2ProofVerifier
	if err := verifier.Verify(leader.config.ChainID, snapshot, proof); err != nil {
		t.Fatal(err)
	}
	mutations := map[string]func(*HotStuff2CommitProof){
		"prepare-signature": func(p *HotStuff2CommitProof) { p.Prepare.Signature[0] ^= 1 },
		"commit-signature":  func(p *HotStuff2CommitProof) { p.Commit.Signature[0] ^= 1 },
		"bitmap":            func(p *HotStuff2CommitProof) { p.Commit.Bitmap[0] = 0 },
		"view":              func(p *HotStuff2CommitProof) { p.Commit.View++ },
		"height":            func(p *HotStuff2CommitProof) { p.Commit.Height++ },
		"committee":         func(p *HotStuff2CommitProof) { p.Commit.CommitteeRoot[0] ^= 1 },
		"phase":             func(p *HotStuff2CommitProof) { p.Commit.Phase = HotStuff2Prepare },
	}
	for name, mutate := range mutations {
		t.Run(name, func(t *testing.T) {
			wire, _ := json.Marshal(proof)
			var bad HotStuff2CommitProof
			_ = json.Unmarshal(wire, &bad)
			mutate(&bad)
			if err := verifier.Verify(leader.config.ChainID, snapshot, bad); err == nil {
				t.Fatal("cached proof admitted mutation")
			}
			if err := verifier.Verify(leader.config.ChainID, snapshot, proof); err != nil {
				t.Fatal(err)
			}
		})
	}
	if err := verifier.Verify(leader.config.ChainID+"-foreign", snapshot, proof); err == nil {
		t.Fatal("cross-chain cached proof")
	}
	wire, _ := json.Marshal(snapshot)
	var bad EpochSnapshot
	_ = json.Unmarshal(wire, &bad)
	bad.Validators[0].BLSPublicKey[0] ^= 1
	if err := verifier.Verify(leader.config.ChainID, bad, proof); err == nil {
		t.Fatal("claimed root bypassed changed committee key")
	}
	_ = json.Unmarshal(wire, &bad)
	bad.Validators[0].StakeLamports++
	if err := verifier.Verify(leader.config.ChainID, bad, proof); err == nil {
		t.Fatal("claimed root bypassed changed committee weight")
	}
	var workers sync.WaitGroup
	for i := 0; i < 8; i++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for j := 0; j < 10; j++ {
				if err := verifier.Verify(leader.config.ChainID, snapshot, proof); err != nil {
					t.Error(err)
				}
			}
		}()
	}
	workers.Wait()
	if len(verifier.engines) != 1 {
		t.Fatal("failed verification retained context")
	}
}

func TestHotStuff2SharedProofVerifierBoundsCommitteeRetention(t *testing.T) {
	var verifier HotStuff2ProofVerifier
	for i := uint64(1); i <= 6; i++ {
		f := newHS2Fixture(t, i, 2, 3, 4)
		leader := f.leader(1)
		proof := f.round(t, f.proposal(1), f.start)
		if err := verifier.Verify(leader.config.ChainID, leader.config.Snapshot, proof); err != nil {
			t.Fatal(err)
		}
		if len(verifier.engines) > hotStuff2ProofCommitteeLimit {
			t.Fatal("unbounded committee retention")
		}
	}
}
