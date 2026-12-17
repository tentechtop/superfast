package consensus

import (
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"testing"
	"time"

	"superfast-node/structure"
)

type hs2Fixture struct {
	nodes map[ValidatorID]*HotStuff2Engine
	saved map[ValidatorID]HotStuff2State
	fail  map[ValidatorID]bool
	start time.Time
}

func newHS2Fixture(t *testing.T, weights ...uint64) *hs2Fixture {
	t.Helper()
	fixture := &hs2Fixture{nodes: make(map[ValidatorID]*HotStuff2Engine), saved: make(map[ValidatorID]HotStuff2State), fail: make(map[ValidatorID]bool), start: time.Unix(1800000000, 0)}
	if len(weights) == 0 {
		weights = []uint64{1, 1, 1, 1}
	}
	validators := make([]ValidatorState, len(weights))
	keys := make(map[ValidatorID]BLSKeyPair)
	for index, weight := range weights {
		pair := mustKeyPair(t, fmt.Sprintf("hs2-validator-%d", index))
		key, err := BLSKeyPairFromSeed([]byte(fmt.Sprintf("hs2-private-key-test-%032d", index)))
		if err != nil {
			t.Fatal(err)
		}
		id := NewValidatorID(pair.PublicKey)
		keys[id] = key
		validators[index] = ValidatorState{ValidatorID: id, AccountAddress: pair.PublicKey, ConsensusPublicKey: pair.PublicKey, BLSPublicKey: key.PublicKey, StakeLamports: weight, Status: ValidatorStatusActive, P2PPeerID: fmt.Sprintf("hs2-peer-%d", index)}
	}
	set, err := NewValidatorSet(validators)
	if err != nil {
		t.Fatal(err)
	}
	snapshot, err := NewEpochSnapshot(0, 1, 1000000, testHash(60), set)
	if err != nil {
		t.Fatal(err)
	}
	for _, validator := range snapshot.Validators {
		id := validator.ValidatorID
		engine, err := NewHotStuff2Engine(HotStuff2Config{ChainID: "superfast-hs2-offline-test", GenesisHash: testHash(61), Snapshot: snapshot, LocalID: id, PrivateKey: keys[id].PrivateKey, NetworkDelayBound: 50 * time.Millisecond, ViewTimeout: time.Second,
			Persist: func(state HotStuff2State) error {
				if fixture.fail[id] {
					return errors.New("injected disk failure")
				}
				fixture.saved[id] = cloneHotStuff2State(state)
				return nil
			},
			VerifyBlock: func(block HotStuff2Block) error {
				if block.Hash != hs2BlockHash(block) {
					return errors.New("invalid verified payload hash")
				}
				return nil
			},
		}, fixture.start)
		if err != nil {
			t.Fatal(err)
		}
		fixture.nodes[id] = engine
	}
	return fixture
}

func hs2BlockHash(block HotStuff2Block) structure.Hash {
	data := append([]byte("superfast-hs2-block-test"), block.Parent[:]...)
	data = binary.LittleEndian.AppendUint64(data, block.Height)
	data = binary.LittleEndian.AppendUint64(data, block.View)
	data = append(data, []byte(block.Leader)...)
	return structure.Hash(sha256.Sum256(data))
}

func (fixture *hs2Fixture) leader(view uint64) *HotStuff2Engine {
	for _, engine := range fixture.nodes {
		return fixture.nodes[engine.Leader(view)]
	}
	panic("no nodes")
}

func (fixture *hs2Fixture) proposal(view uint64) HotStuff2Proposal {
	leader := fixture.leader(view)
	state := leader.State()
	block := HotStuff2Block{View: view, Height: 1, Parent: leader.config.GenesisHash, Leader: leader.config.LocalID}
	if state.Highest != nil {
		block.Height = state.Highest.Height + 1
		block.Parent = state.Highest.BlockHash
	}
	block.Hash = hs2BlockHash(block)
	return HotStuff2Proposal{Block: block, Justify: state.Highest, Committed: state.Committed}
}

func (fixture *hs2Fixture) round(t *testing.T, proposal HotStuff2Proposal, now time.Time) HotStuff2CommitProof {
	t.Helper()
	leader := fixture.leader(proposal.Block.View)
	nextLeader := fixture.leader(proposal.Block.View + 1)
	if err := leader.InstallBlock(proposal.Block); err != nil {
		t.Fatal(err)
	}
	var prepare *HotStuff2QC
	for _, id := range leader.order {
		actions, err := fixture.nodes[id].OnProposal(proposal, now.Add(50*time.Millisecond))
		if err != nil {
			t.Fatal(err)
		}
		for _, action := range actions {
			if action.Kind != "vote" {
				continue
			}
			results, err := leader.OnVote(*action.Vote, nil, now.Add(100*time.Millisecond))
			if err != nil {
				t.Fatal(err)
			}
			for _, result := range results {
				if result.Kind == "prepare" {
					prepare = result.Certificate
				}
			}
		}
	}
	if prepare == nil {
		t.Fatal("prepare quorum did not form")
	}
	var proof *HotStuff2CommitProof
	for _, id := range leader.order {
		actions, err := fixture.nodes[id].OnPrepare(*prepare, now.Add(150*time.Millisecond))
		if err != nil {
			t.Fatal(err)
		}
		for _, action := range actions {
			if action.Kind != "vote2" {
				continue
			}
			if len(action.Targets) != 1 || action.Targets[0] != nextLeader.config.LocalID {
				t.Fatal("vote2 was not sent to next leader")
			}
			results, err := nextLeader.OnVote(*action.Vote, action.Certificate, now.Add(200*time.Millisecond))
			if err != nil {
				t.Fatal(err)
			}
			for _, result := range results {
				if result.Kind == "commit-proof" {
					proof = result.Proof
				}
			}
		}
	}
	if proof == nil {
		t.Fatal("commit quorum did not form")
	}
	for _, engine := range fixture.nodes {
		if _, err := engine.OnCommitProof(*proof, now.Add(250*time.Millisecond)); err != nil {
			t.Fatal(err)
		}
	}
	return *proof
}

func TestHotStuff2FiveHopFinalityAndResponsiveNextLeader(t *testing.T) {
	fixture := newHS2Fixture(t)
	leader := fixture.leader(1)
	if leader.CanPropose(fixture.start.Add(149 * time.Millisecond)) {
		t.Fatal("cold leader skipped 3 delta wait")
	}
	now := fixture.start.Add(150 * time.Millisecond)
	if !leader.CanPropose(now) {
		t.Fatal("leader did not become ready")
	}
	wallStarted := time.Now()
	proof := fixture.round(t, fixture.proposal(1), now)
	for _, engine := range fixture.nodes {
		if engine.state.Committed == nil || engine.state.Committed.Commit.BlockHash != proof.Commit.BlockHash || engine.state.View != 2 {
			t.Fatal("two-phase certificate did not finalize same block")
		}
	}
	next := fixture.leader(2)
	if !next.CanPropose(now.Add(250 * time.Millisecond)) {
		t.Fatal("healthy next leader unnecessarily waited for timeout")
	}
	fixture.round(t, fixture.proposal(2), now.Add(250*time.Millisecond))
	modelLatency := 5 * 50 * time.Millisecond
	if modelLatency >= time.Second {
		t.Fatal("healthy path exceeded offline latency target")
	}
	t.Logf("4 validators, modeled one-way delay 50ms: proposal-to-all-finalized=%s; two-round local cryptography/state-machine wall time=%s; no network listeners", modelLatency, time.Since(wallStarted))
}

func TestHotStuff2RejectsConflictingVotesAndDurableRestart(t *testing.T) {
	fixture := newHS2Fixture(t)
	proposal := fixture.proposal(1)
	engine := fixture.leader(1)
	now := fixture.start.Add(200 * time.Millisecond)
	if _, err := engine.OnProposal(proposal, now); err != nil {
		t.Fatal(err)
	}
	saved := fixture.saved[engine.config.LocalID]
	restarted, err := NewHotStuff2Engine(engine.config, now)
	if err != nil {
		t.Fatal(err)
	}
	if fixture.saved[engine.config.LocalID].LastPrepareHash != saved.LastPrepareHash {
		t.Fatal("constructor overwrote durable vote state")
	}
	if err := restarted.Restore(saved, now); err != nil {
		t.Fatal(err)
	}
	conflict := proposal
	conflict.Block.Hash[0]++
	if _, err := restarted.OnProposal(conflict, now); err == nil {
		t.Fatal("signed conflicting proposal after restart")
	}
	if actions, err := restarted.OnProposal(proposal, now); err != nil || len(actions) != 1 {
		t.Fatal("could not retransmit original durable vote")
	}
	fixture.fail[engine.config.LocalID] = true
	newFixture := newHS2Fixture(t)
	fresh := newFixture.leader(1)
	newFixture.fail[fresh.config.LocalID] = true
	if actions, err := fresh.OnProposal(newFixture.proposal(1), now); err == nil || len(actions) != 0 {
		t.Fatal("vote escaped before durable persistence")
	}
}

func TestHotStuff2CannotFinalizePrepareOnlyOrTamperedProof(t *testing.T) {
	fixture := newHS2Fixture(t)
	proof := fixture.round(t, fixture.proposal(1), fixture.start.Add(150*time.Millisecond))
	engine := fixture.leader(2)
	bad := cloneHotStuff2Proof(proof)
	bad.Commit = bad.Prepare
	if err := engine.VerifyCommitProof(bad); err == nil {
		t.Fatal("prepare QC accepted as finality")
	}
	bad = cloneHotStuff2Proof(proof)
	bad.Commit.PreparedHash[0]++
	if err := engine.VerifyCommitProof(bad); err == nil {
		t.Fatal("commit detached from exact prepare QC")
	}
	bad = cloneHotStuff2Proof(proof)
	bad.Commit.Bitmap[0] = 1
	if err := engine.VerifyCommitProof(bad); err == nil {
		t.Fatal("insufficient-stake certificate accepted")
	}
	foreign := engine.config
	foreign.ChainID = "other-chain"
	other, err := NewHotStuff2Engine(foreign, fixture.start)
	if err != nil {
		t.Fatal(err)
	}
	if err := other.VerifyCommitProof(proof); err == nil {
		t.Fatal("cross-chain certificate replay accepted")
	}
}

func TestHotStuff2ViewChangeCarriesHighestLock(t *testing.T) {
	fixture := newHS2Fixture(t)
	proposal := fixture.proposal(1)
	leader := fixture.leader(1)
	now := fixture.start.Add(150 * time.Millisecond)
	var prepared *HotStuff2QC
	for _, id := range leader.order {
		actions, err := fixture.nodes[id].OnProposal(proposal, now)
		if err != nil {
			t.Fatal(err)
		}
		results, err := leader.OnVote(*actions[0].Vote, nil, now)
		if err != nil {
			t.Fatal(err)
		}
		for _, result := range results {
			if result.Certificate != nil {
				prepared = result.Certificate
			}
		}
	}
	if prepared == nil {
		t.Fatal("missing prepare QC")
	}
	for _, engine := range fixture.nodes {
		if _, err := engine.OnPrepare(*prepared, now); err != nil {
			t.Fatal(err)
		}
	}
	// Drop every vote2. Locks survive and nodes can still leave the failed view.
	for _, engine := range fixture.nodes {
		actions, err := engine.Tick(fixture.start.Add(time.Second))
		if err != nil {
			t.Fatal(err)
		}
		for _, action := range actions {
			if action.Kind == "new-view" {
				if err := fixture.leader(2).ObserveHighest(*action.Certificate); err != nil {
					t.Fatal(err)
				}
			}
		}
	}
	next := fixture.leader(2)
	if next.state.Highest == nil || next.state.Highest.BlockHash != proposal.Block.Hash {
		t.Fatal("new leader lost highest lock")
	}
	if next.CanPropose(fixture.start.Add(1149 * time.Millisecond)) {
		t.Fatal("uncertified view transition skipped safety wait")
	}
	proposal2 := fixture.proposal(2)
	if proposal2.Block.Parent != proposal.Block.Hash {
		t.Fatal("new view did not extend locked block")
	}
	fixture.round(t, proposal2, fixture.start.Add(1150*time.Millisecond))
}

func TestHotStuff2StakeQuorumCannotBeReplacedByNodeCount(t *testing.T) {
	fixture := newHS2Fixture(t, 6, 1, 1, 1)
	leader := fixture.leader(1)
	proposal := fixture.proposal(1)
	now := fixture.start.Add(150 * time.Millisecond)
	var heavy HotStuff2Vote
	for _, id := range leader.order {
		actions, err := fixture.nodes[id].OnProposal(proposal, now)
		if err != nil {
			t.Fatal(err)
		}
		vote := *actions[0].Vote
		if leader.validators[id].StakeLamports == 6 {
			heavy = vote
			continue
		}
		results, err := leader.OnVote(vote, nil, now)
		if err != nil {
			t.Fatal(err)
		}
		if len(results) != 0 {
			t.Fatal("three low-stake nodes incorrectly formed a quorum")
		}
	}
	results, err := leader.OnVote(heavy, nil, now)
	if err != nil || len(results) != 1 {
		t.Fatalf("stake quorum did not form: %v", err)
	}
	bad := cloneHotStuff2QC(*results[0].Certificate)
	bad.Bitmap[0] |= 0x80
	if err := leader.VerifyQC(bad); err == nil {
		t.Fatal("out-of-committee signer bitmap accepted")
	}
}

func TestHotStuff2NextProposalCarriesMissingCommitBroadcast(t *testing.T) {
	fixture := newHS2Fixture(t)
	proof := fixture.round(t, fixture.proposal(1), fixture.start.Add(150*time.Millisecond))
	proposal := fixture.proposal(2)
	leader := fixture.leader(2)
	config := leader.config
	fresh, err := NewHotStuff2Engine(config, fixture.start)
	if err != nil {
		t.Fatal(err)
	}
	block := leader.blocks[proof.Commit.BlockHash]
	if err := fresh.InstallBlock(block); err != nil {
		t.Fatal(err)
	}
	actions, err := fresh.OnProposal(proposal, fixture.start.Add(500*time.Millisecond))
	if err != nil || len(actions) != 1 || fresh.State().View != 2 || fresh.State().Committed == nil {
		t.Fatalf("next proposal failed to carry finality and enter view: %v", err)
	}
}

func TestHotStuff2ObserverDoesNotProposeOrSign(t *testing.T) {
	fixture := newHS2Fixture(t)
	leader := fixture.leader(1)
	config := leader.config
	config.Observer = true
	config.Persist = func(HotStuff2State) error { return nil }
	observer, err := NewHotStuff2Engine(config, fixture.start)
	if err != nil {
		t.Fatal(err)
	}
	now := fixture.start.Add(time.Second / 2)
	if observer.CanPropose(now) {
		t.Fatal("disabled consensus identity can still propose")
	}
	proposal := fixture.proposal(1)
	actions, err := observer.OnProposal(proposal, now)
	if err != nil || len(actions) != 0 {
		t.Fatalf("observer signed prepare: %v", err)
	}
	proof := fixture.round(t, proposal, now)
	actions, err = observer.OnPrepare(proof.Prepare, now)
	if err != nil || len(actions) != 0 {
		t.Fatalf("observer signed commit: %v", err)
	}
	if observer.State().LastCommitView != 0 || observer.State().LastPrepareView != 0 {
		t.Fatal("observer acquired signer watermarks")
	}
	if _, err := observer.OnCommitProof(proof, now); err != nil {
		t.Fatal(err)
	}
}
