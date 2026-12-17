package consensus

import (
	"encoding/binary"
	"testing"
	"time"

	"github.com/cloudflare/circl/sign/bls"
	"superfast-node/structure"
)

func TestHotStuff2VerifiedQCCacheRequiresCompleteCertificateAndContext(t *testing.T) {
	f := newHS2Fixture(t)
	proof := f.round(t, f.proposal(1), f.start.Add(150*time.Millisecond))
	engine := f.leader(2)
	engine.verifiedQCs = nil
	engine.verifiedQCOrder = nil
	engine.verifiedQCNext = 0
	if err := engine.VerifyQC(proof.Prepare); err != nil {
		t.Fatal(err)
	}
	if len(engine.verifiedQCs) != 1 {
		t.Fatal("verified certificate was not cached")
	}
	for name, mutate := range map[string]func(*HotStuff2QC){
		"signature": func(qc *HotStuff2QC) { qc.Signature[0] ^= 1 },
		"bitmap":    func(qc *HotStuff2QC) { qc.Bitmap[0] ^= 8 },
		"view":      func(qc *HotStuff2QC) { qc.View++ },
		"height":    func(qc *HotStuff2QC) { qc.Height++ },
		"block":     func(qc *HotStuff2QC) { qc.BlockHash[0] ^= 1 },
		"committee": func(qc *HotStuff2QC) { qc.CommitteeRoot[0] ^= 1 },
		"phase": func(qc *HotStuff2QC) {
			qc.Phase = HotStuff2Commit
			qc.PreparedHash = HotStuff2PreparedHash(proof.Prepare)
		},
	} {
		t.Run(name, func(t *testing.T) {
			bad := cloneHotStuff2QC(proof.Prepare)
			mutate(&bad)
			if err := engine.VerifyQC(bad); err == nil {
				t.Fatal("tampered certificate reused cached verification")
			}
			if len(engine.verifiedQCs) != 1 {
				t.Fatal("failed certificate entered success cache")
			}
		})
	}
	chain := engine.config.ChainID
	engine.config.ChainID = "other-chain"
	if err := engine.VerifyQC(proof.Prepare); err == nil {
		t.Fatal("cache verification escaped chain context")
	}
	engine.config.ChainID = chain
	if err := engine.VerifyQC(proof.Prepare); err != nil {
		t.Fatal(err)
	}
	if len(engine.verifiedQCs) != 1 {
		t.Fatal("cache hit or failed foreign-chain verification grew cache")
	}

	// Another valid quorum for the same semantic prepared block is a distinct
	// cryptographic certificate and must be verified/cached independently.
	other := cloneHotStuff2QC(proof.Prepare)
	other.Bitmap, other.Signature = nil, nil
	var signatures []bls.Signature
	for _, id := range engine.order[1:] {
		vote, err := f.nodes[id].signVote(other)
		if err != nil {
			t.Fatal(err)
		}
		signatures = append(signatures, vote.Signature)
	}
	other.Bitmap = []byte{14}
	var err error
	other.Signature, err = bls.Aggregate(bls.G2{}, signatures)
	if err != nil {
		t.Fatal(err)
	}
	if HotStuff2PreparedHash(other) != HotStuff2PreparedHash(proof.Prepare) {
		t.Fatal("test quorum changed semantic prepare")
	}
	if err := engine.VerifyQC(other); err != nil {
		t.Fatal(err)
	}
	if len(engine.verifiedQCs) != 2 {
		t.Fatal("different complete signer certificate collided in cache")
	}
}

func TestHotStuff2VerifiedQCCacheIsBoundedAndEvictsFIFO(t *testing.T) {
	engine := &HotStuff2Engine{}
	var first, last hotStuff2VerifiedQCKey
	for i := 0; i < hotStuff2VerifiedQCCacheCapacity+17; i++ {
		var digest structure.Hash
		binary.LittleEndian.PutUint64(digest[:], uint64(i))
		key := hotStuff2VerifiedQCKey{ChainID: "bounded-cache", CertificateHash: digest}
		if i == 0 {
			first = key
		}
		last = key
		engine.rememberVerifiedQC(key)
	}
	if len(engine.verifiedQCs) != hotStuff2VerifiedQCCacheCapacity || len(engine.verifiedQCOrder) != hotStuff2VerifiedQCCacheCapacity {
		t.Fatal("QC success cache exceeded fixed capacity")
	}
	if _, exists := engine.verifiedQCs[first]; exists {
		t.Fatal("oldest cache certificate was not evicted")
	}
	if _, exists := engine.verifiedQCs[last]; !exists {
		t.Fatal("most recent cache certificate was lost")
	}
	before := engine.verifiedQCNext
	engine.rememberVerifiedQC(last)
	if engine.verifiedQCNext != before {
		t.Fatal("repeated cache hit evicted another certificate")
	}
}
