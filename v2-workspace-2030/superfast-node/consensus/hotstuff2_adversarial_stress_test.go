package consensus

import (
	"crypto/sha256"
	"fmt"
	"math/rand"
	"testing"
	"time"

	"github.com/cloudflare/circl/sign/bls"
	"superfast-node/structure"
)

// The scheduler supplies already-verified opaque payloads, as required by the
// production engine API. It does not implement voting or certificate logic:
// every signature, stake check, duplicate/equivocation decision, durable vote
// watermark and finality transition runs through the actual engine. Native
// execution/root rejection is covered separately by the posnode driver tests.
func TestHotStuff2AdversarialStressOneEquivocator(t *testing.T) {
	const seeds, rounds = 24, 8
	for seed := int64(0); seed < seeds; seed++ {
		t.Run(fmt.Sprintf("seed-%d", seed), func(t *testing.T) {
			f := newHS2Fixture(t)
			rng := rand.New(rand.NewSource(2026101600 + seed))
			order := append([]ValidatorID(nil), f.leader(1).order...)
			byzantine := order[rng.Intn(len(order))]
			admitted := make(map[structure.Hash]HotStuff2Block)
			for _, engine := range f.nodes {
				engine.config.VerifyBlock = func(block HotStuff2Block) error {
					if expected, found := admitted[block.Hash]; !found || expected != block {
						return fmt.Errorf("unverified stress payload")
					}
					return nil
				}
			}
			var previous *HotStuff2CommitProof
			for round := uint64(1); round <= rounds; round++ {
				now := f.start.Add(time.Duration(round) * time.Second / 2)
				proposal := f.proposal(round)
				conflict := proposal
				conflict.Block.Hash = structure.Hash(sha256.Sum256([]byte(fmt.Sprintf("verified-alternative-%d-%d", seed, round))))
				admitted[proposal.Block.Hash], admitted[conflict.Block.Hash] = proposal.Block, conflict.Block
				for _, engine := range f.nodes {
					for _, block := range []HotStuff2Block{proposal.Block, conflict.Block} {
						if err := engine.InstallBlock(block); err != nil {
							t.Fatal(err)
						}
					}
				}
				leader, collector := f.leader(round), f.leader(round+1)
				qc := HotStuff2QC{Phase: HotStuff2Prepare, View: round, Height: round, BlockHash: conflict.Block.Hash, CommitteeRoot: leader.config.Snapshot.SnapshotStateRoot}
				badVote, err := f.nodes[byzantine].signVote(qc)
				if err != nil || leader.VerifyVote(badVote) != nil {
					t.Fatalf("attack did not carry a valid Byzantine signature: %v", err)
				}
				for duplicate := 0; duplicate < 1+rng.Intn(5); duplicate++ {
					if actions, err := leader.OnVote(badVote, nil, now); err != nil || len(actions) != 0 {
						t.Fatalf("one equivocator formed a QC, duplicate=%d: %v", duplicate, err)
					}
				}
				qc.BlockHash = proposal.Block.Hash
				equivocation, err := f.nodes[byzantine].signVote(qc)
				if err != nil || leader.VerifyVote(equivocation) != nil {
					t.Fatalf("second conflicting signature is not valid: %v", err)
				}
				if actions, err := leader.OnVote(equivocation, nil, now); err == nil || len(actions) != 0 {
					t.Fatal("collector admitted a second block choice by the same voter/view")
				}
				var prepares []HotStuff2Vote
				for _, id := range order {
					if id == byzantine {
						continue
					}
					engine := f.nodes[id]
					actions, err := engine.OnProposal(proposal, now)
					if err != nil || len(actions) != 1 || actions[0].Vote == nil {
						t.Fatalf("honest prepare failed: %v", err)
					}
					prepares = append(prepares, *actions[0].Vote)
					if actions, err := engine.OnProposal(conflict, now); err == nil || len(actions) != 0 {
						t.Fatal("honest node signed two verified conflicting payloads in one view")
					}
					// A restart must retain exactly the same anti-equivocation state.
					if rng.Intn(3) == 0 {
						restarted, err := NewHotStuff2Engine(engine.config, now)
						if err != nil {
							t.Fatal(err)
						}
						if err := restarted.Restore(f.saved[id], now); err != nil {
							t.Fatal(err)
						}
						if actions, err := restarted.OnProposal(conflict, now); err == nil || len(actions) != 0 {
							t.Fatal("restored vote watermark permitted equivocation")
						}
					}
				}
				rng.Shuffle(len(prepares), func(i, j int) { prepares[i], prepares[j] = prepares[j], prepares[i] })
				var prepared *HotStuff2QC
				for index, vote := range prepares {
					actions, err := leader.OnVote(vote, nil, now)
					if err != nil {
						t.Fatal(err)
					}
					if index < 2 && len(actions) != 0 {
						t.Fatal("prepare formed with only half of committee stake")
					}
					for _, action := range actions {
						if action.Kind == "prepare" {
							prepared = action.Certificate
						}
					}
					for duplicate := 0; duplicate < rng.Intn(5); duplicate++ {
						if actions, err := leader.OnVote(vote, nil, now); err != nil || len(actions) != 0 {
							t.Fatalf("duplicate vote gained stake or produced another QC: %v", err)
						}
					}
				}
				if prepared == nil || prepared.BlockHash != proposal.Block.Hash {
					t.Fatal("three honest validators could not certify canonical block")
				}
				var commits []HotStuff2Vote
				for _, id := range order {
					if id == byzantine {
						continue
					}
					actions, err := f.nodes[id].OnPrepare(*prepared, now)
					if err != nil || len(actions) != 1 || actions[0].Vote == nil {
						t.Fatalf("honest vote2 failed: %v", err)
					}
					commits = append(commits, *actions[0].Vote)
				}
				wrongBinding := commits[0].Certificate
				wrongBinding.PreparedHash[0] ^= 1
				invalidCommit, err := f.nodes[byzantine].signVote(wrongBinding)
				if err != nil || collector.VerifyVote(invalidCommit) != nil {
					t.Fatalf("bad binding attack is not authentically signed: %v", err)
				}
				if actions, err := collector.OnVote(invalidCommit, prepared, now); err == nil || len(actions) != 0 {
					t.Fatal("vote2 detached from exact prepared block was accepted")
				}
				rng.Shuffle(len(commits), func(i, j int) { commits[i], commits[j] = commits[j], commits[i] })
				var proof *HotStuff2CommitProof
				for index, vote := range commits {
					actions, err := collector.OnVote(vote, prepared, now)
					if err != nil {
						t.Fatal(err)
					}
					if index < 2 && len(actions) != 0 {
						t.Fatal("two vote2 signers finalized without strict quorum")
					}
					for _, action := range actions {
						if action.Kind == "commit-proof" {
							proof = action.Proof
						}
					}
				}
				if proof == nil {
					t.Fatal("honest quorum did not finalize")
				}
				if err := VerifyHotStuff2CommitProof(leader.config.ChainID, leader.config.Snapshot, *proof); err != nil {
					t.Fatalf("independent verifier rejected finality: %v", err)
				}
				for _, engine := range f.nodes {
					if _, err := engine.OnCommitProof(*proof, now); err != nil {
						t.Fatal(err)
					}
					if actions, err := engine.OnCommitProof(*proof, now); err != nil || len(actions) != 0 {
						t.Fatalf("identical proof replay was not idempotent: %v", err)
					}
					if previous != nil {
						if actions, err := engine.OnCommitProof(*previous, now); err != nil || len(actions) != 0 {
							t.Fatalf("old prefix proof replay rolled back finality: %v", err)
						}
					}
					if state := engine.State(); state.Committed.Commit.BlockHash != proposal.Block.Hash || state.Committed.Commit.Height != round {
						t.Fatal("honest finality diverged or rolled back under replay")
					}
					if actions, err := engine.OnProposal(proposal, now); err == nil || len(actions) != 0 {
						t.Fatal("already-finalized old-view proposal produced another vote")
					}
				}
				previous = proof
			}
		})
	}
	t.Logf("fixed schedules=%d, finalized rounds=%d; each schedule has exactly one equal-stake equivocator, randomized honest vote order/duplicates and durable restarts", seeds, seeds*rounds)
}

func TestHotStuff2AdversarialStressAllSignerSubsets(t *testing.T) {
	for _, weights := range [][]uint64{{1, 1, 1, 1}, {2, 1, 1, 2}, {100, 1, 1, 1}} {
		t.Run(fmt.Sprint(weights), func(t *testing.T) {
			f := newHS2Fixture(t, weights...)
			engine := f.leader(1)
			qc := HotStuff2QC{Phase: HotStuff2Prepare, View: 1, Height: 1, BlockHash: f.proposal(1).Block.Hash, CommitteeRoot: engine.config.Snapshot.SnapshotStateRoot}
			// An independent arithmetic statement of >2/3, not the production
			// quorum helper. These small totals cannot overflow multiplication.
			for mask := 0; mask < 1<<len(engine.order); mask++ {
				certificate := qc
				certificate.Bitmap = []byte{byte(mask)}
				var signatures []bls.Signature
				var stake uint64
				for index, id := range engine.order {
					if mask&(1<<index) == 0 {
						continue
					}
					vote, err := f.nodes[id].signVote(qc)
					if err != nil {
						t.Fatal(err)
					}
					signatures = append(signatures, vote.Signature)
					stake += engine.validators[id].StakeLamports
				}
				certificate.Signature = []byte{0}
				if len(signatures) > 0 {
					var err error
					certificate.Signature, err = bls.Aggregate(bls.G2{}, signatures)
					if err != nil {
						t.Fatal(err)
					}
				}
				if err := engine.VerifyQC(certificate); (err == nil) != (3*stake > 2*engine.total) {
					t.Fatalf("mask=%04b stake=%d total=%d: strict stake verification=%v", mask, stake, engine.total, err)
				}
			}
		})
	}
	t.Log("verified all 48 signed quorum subsets, including exactly 2/3 stake and unequal node/stake majorities")
}

func TestHotStuff2AdversarialStressTwoOfflineCannotFinalize(t *testing.T) {
	for first := 0; first < 4; first++ {
		for second := first + 1; second < 4; second++ {
			t.Run(fmt.Sprintf("offline-%d-%d", first, second), func(t *testing.T) {
				f := newHS2Fixture(t)
				leader := f.leader(1)
				proposal, now := f.proposal(1), f.start.Add(time.Second/2)
				if err := leader.InstallBlock(proposal.Block); err != nil {
					t.Fatal(err)
				}
				for index, id := range leader.order {
					if index == first || index == second {
						continue
					}
					actions, err := f.nodes[id].OnProposal(proposal, now)
					if err != nil {
						t.Fatal(err)
					}
					for duplicate := 0; duplicate < 32; duplicate++ {
						if results, err := leader.OnVote(*actions[0].Vote, nil, now); err != nil || len(results) != 0 {
							t.Fatalf("half-online committee obtained QC via retries: %v", err)
						}
					}
				}
				for _, engine := range f.nodes {
					if engine.State().Committed != nil {
						t.Fatal("insufficient online stake finalized a block")
					}
				}
			})
		}
	}
	t.Log("all 6 two-offline subsets halted safely under 384 duplicate prepare deliveries")
}

func TestHotStuff2AdversarialStressForgedVotesAndProofs(t *testing.T) {
	f := newHS2Fixture(t)
	proof := f.round(t, f.proposal(1), f.start.Add(150*time.Millisecond))
	engine := f.leader(2)
	qc := cloneHotStuff2QC(proof.Prepare)
	qc.Bitmap, qc.Signature = nil, nil
	vote, err := engine.signVote(qc)
	if err != nil {
		t.Fatal(err)
	}
	if err := engine.VerifyVote(vote); err != nil {
		t.Fatal(err)
	}
	const schedules, voteKinds, proofKinds = 32, 12, 16
	for seed := int64(0); seed < schedules; seed++ {
		rng := rand.New(rand.NewSource(2026101650 + seed))
		for kind := 0; kind < voteKinds; kind++ {
			bad := vote
			bad.Signature = append([]byte(nil), vote.Signature...)
			bad.Certificate = cloneHotStuff2QC(vote.Certificate)
			switch kind {
			case 0:
				bad.Certificate.View += uint64(1 + rng.Intn(1000))
			case 1:
				bad.Certificate.Height += uint64(1 + rng.Intn(1000))
			case 2:
				bad.Certificate.BlockHash[rng.Intn(32)] ^= byte(1 + rng.Intn(255))
			case 3:
				bad.Certificate.CommitteeRoot[rng.Intn(32)] ^= byte(1 + rng.Intn(255))
			case 4:
				bad.VoterID = "not-in-authenticated-committee"
			case 5:
				bad.VoterID = engine.order[(int(engine.state.View)+1)%len(engine.order)]
				if bad.VoterID == vote.VoterID {
					bad.VoterID = engine.order[(int(engine.state.View)+2)%len(engine.order)]
				}
			case 6:
				bad.Signature[rng.Intn(len(bad.Signature))] ^= byte(1 + rng.Intn(255))
			case 7:
				bad.Signature = nil
			case 8:
				bad.Certificate.Phase = HotStuff2Commit
				bad.Certificate.PreparedHash = HotStuff2PreparedHash(proof.Prepare)
			case 9:
				bad.Certificate.PreparedHash[0] = 1
			case 10:
				bad.Certificate.Bitmap = []byte{1}
			case 11:
				bad.Certificate.Signature = append([]byte(nil), proof.Prepare.Signature...)
			}
			if err := engine.VerifyVote(bad); err == nil {
				t.Fatalf("forged vote accepted: seed=%d mutation=%d", seed, kind)
			}
		}
		for kind := 0; kind < proofKinds; kind++ {
			bad := cloneHotStuff2Proof(proof)
			switch kind {
			case 0:
				bad.Prepare.Phase = HotStuff2Commit
			case 1:
				bad.Commit.Phase = HotStuff2Prepare
			case 2:
				bad.Prepare.View++
			case 3:
				bad.Commit.View++
			case 4:
				bad.Prepare.View += uint64(1 + rng.Intn(1000))
				bad.Commit.View = bad.Prepare.View
				bad.Commit.PreparedHash = HotStuff2PreparedHash(bad.Prepare)
			case 5:
				bad.Prepare.Height += uint64(1 + rng.Intn(1000))
				bad.Commit.Height = bad.Prepare.Height
				bad.Commit.PreparedHash = HotStuff2PreparedHash(bad.Prepare)
			case 6:
				bad.Prepare.BlockHash[rng.Intn(32)] ^= byte(1 + rng.Intn(255))
				bad.Commit.BlockHash = bad.Prepare.BlockHash
				bad.Commit.PreparedHash = HotStuff2PreparedHash(bad.Prepare)
			case 7:
				bad.Prepare.CommitteeRoot[rng.Intn(32)] ^= byte(1 + rng.Intn(255))
				bad.Commit.CommitteeRoot = bad.Prepare.CommitteeRoot
				bad.Commit.PreparedHash = HotStuff2PreparedHash(bad.Prepare)
			case 8:
				bad.Commit.PreparedHash[rng.Intn(32)] ^= byte(1 + rng.Intn(255))
			case 9:
				bad.Prepare.PreparedHash[0] = 1
			case 10:
				bad.Commit.Bitmap[0] ^= 1 << uint(rng.Intn(8))
			case 11:
				bad.Prepare.Signature[rng.Intn(len(bad.Prepare.Signature))] ^= byte(1 + rng.Intn(255))
			case 12:
				bad.Commit.Signature[rng.Intn(len(bad.Commit.Signature))] ^= byte(1 + rng.Intn(255))
			case 13:
				bad.Prepare.Signature = nil
			case 14:
				bad.Prepare.Bitmap = nil
			case 15:
				bad.Commit.Bitmap = append(bad.Commit.Bitmap, 0)
			}
			if err := engine.VerifyCommitProof(bad); err == nil {
				t.Fatalf("forged proof accepted through cached verifier: seed=%d mutation=%d", seed, kind)
			}
			if actions, err := engine.OnCommitProof(bad, f.start.Add(time.Second)); err == nil || len(actions) != 0 {
				t.Fatalf("forged proof changed finality: seed=%d mutation=%d", seed, kind)
			}
			if engine.State().Committed.Commit.BlockHash != proof.Commit.BlockHash {
				t.Fatal("invalid finality proof changed committed hash")
			}
		}
	}
	t.Logf("fixed mutation schedules=%d, forged votes rejected=%d, forged proofs rejected=%d by both verifier and transition handler", schedules, schedules*voteKinds, schedules*proofKinds)
}
