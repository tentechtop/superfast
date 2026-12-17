package consensus

import (
	"math/big"
	"testing"

	"superfast-node/programs/stake"
	"superfast-node/structure"
)

func TestHotStuff2HistoricalCommitteeGetsItsOwnVoteCredits(t *testing.T) {
	state, _, validators := newRewardTestState(t, []uint64{1, 1}, []uint16{0, 0})
	oldSet, err := NewValidatorSet([]ValidatorState{validators[0]})
	if err != nil {
		t.Fatal(err)
	}
	newSet, err := NewValidatorSet([]ValidatorState{validators[1]})
	if err != nil {
		t.Fatal(err)
	}
	old := mustEpochSnapshot(t, 0, 1, 64, testHash(11), oldSet)
	current := mustEpochSnapshot(t, 1, 65, 64, testHash(12), newSet)
	proof := hotStuff2RewardProofForTest(t, old)
	input := (BlockRewardInput{ChainID: "review-reward-chain", ConsensusProtocol: HotStuff2Protocol, Slot: 65, Height: 65, EpochID: 1, EpochSnapshot: current, ProofSnapshots: []EpochSnapshot{old}, HotStuff2Rewards: []HotStuff2CommitProof{proof}}).normalize()
	var rewards []BlockReward
	if err := applyFinalizedVoteCredits(&state, accountIndexByAddress(state), input, &rewards); err != nil {
		t.Fatal(err)
	}
	previous := mustStakeState(t, state, old.Validators[0].AccountAddress)
	newcomer := mustStakeState(t, state, current.Validators[0].AccountAddress)
	if previous.VoteCredits != 1 || newcomer.MissedVoteCount != 0 {
		t.Fatalf("historical voter credits=%d; new member missed votes=%d (must be 1 and 0)", previous.VoteCredits, newcomer.MissedVoteCount)
	}
}

func hotStuff2RewardProofForTest(t *testing.T, old EpochSnapshot) HotStuff2CommitProof {
	return hotStuff2RewardProofForTestAt(t, old, 64, 64)
}

func hotStuff2RewardProofForTestAt(t *testing.T, old EpochSnapshot, view, height uint64) HotStuff2CommitProof {
	return hotStuff2RewardProofForChainTestAt(t, old, view, height, "review-reward-chain")
}

func hotStuff2RewardProofForChainTestAt(t *testing.T, old EpochSnapshot, view, height uint64, chainID string) HotStuff2CommitProof {
	t.Helper()
	voter := old.Validators[0]
	engine := &HotStuff2Engine{config: HotStuff2Config{ChainID: chainID, Snapshot: old, LocalID: voter.ValidatorID, PrivateKey: testBLSKeyPair(t, voter.ConsensusPublicKey).PrivateKey}, validators: map[ValidatorID]ValidatorState{voter.ValidatorID: voter}, order: []ValidatorID{voter.ValidatorID}, threshold: voter.StakeLamports, votes: map[string]map[ValidatorID]HotStuff2Vote{}, formed: map[string]bool{}, choices: map[hotStuff2ChoiceKey]structure.Hash{}}
	base := HotStuff2QC{Phase: HotStuff2Prepare, View: view, Height: height, BlockHash: testHash(14), CommitteeRoot: old.SnapshotStateRoot}
	vote, err := engine.signVote(base)
	if err != nil {
		t.Fatal(err)
	}
	prepare, formed, err := engine.collect(vote)
	if err != nil || !formed {
		t.Fatalf("prepare: %v formed=%t", err, formed)
	}
	base.Phase, base.PreparedHash = HotStuff2Commit, HotStuff2PreparedHash(prepare)
	vote, err = engine.signVote(base)
	if err != nil {
		t.Fatal(err)
	}
	commit, formed, err := engine.collect(vote)
	if err != nil || !formed {
		t.Fatalf("commit: %v formed=%t", err, formed)
	}
	return HotStuff2CommitProof{Prepare: prepare, Commit: commit}
}

func TestHotStuff2FilteredDuplicateIdentityCannotClaimAuthenticatedAccountRewards(t *testing.T) {
	// Swap the genuine member so the attack cannot depend on account ordering.
	for _, legitimateIndex := range []int{0, 1} {
		t.Run(string(rune('a'+legitimateIndex)), func(t *testing.T) {
			state, _, validators := newRewardTestState(t, []uint64{1, 1}, []uint16{0, 0})
			genuine := validators[legitimateIndex]
			impostor := validators[1-legitimateIndex]
			genuineState := mustStakeState(t, state, genuine.AccountAddress)
			genuineState.VoteCredits = 2
			state = replaceStakeState(t, state, genuine.AccountAddress, genuineState)
			impostorState := mustStakeState(t, state, impostor.AccountAddress)
			impostorState.ConsensusPublicKey = genuine.ConsensusPublicKey
			impostorState.BLSPublicKey = append([]byte(nil), genuine.BLSPublicKey...)
			// Even stale credits on a filtered historical account cannot dilute the
			// reward pool or impersonate the certified member's stake account.
			impostorState.VoteCredits = 999
			state = replaceStakeState(t, state, impostor.AccountAddress, impostorState)
			set, err := NewValidatorSet([]ValidatorState{genuine})
			if err != nil {
				t.Fatal(err)
			}
			old := mustEpochSnapshot(t, 0, 1, 64, testHash(31), set)
			current := mustEpochSnapshot(t, 1, 65, 64, testHash(32), set)
			proof := hotStuff2RewardProofForTest(t, old)
			input := (BlockRewardInput{ChainID: "review-reward-chain", ConsensusProtocol: HotStuff2Protocol, Slot: 65, Height: 65, EpochID: 1, EpochSnapshot: current, ProofSnapshots: []EpochSnapshot{old}, HotStuff2Rewards: []HotStuff2CommitProof{proof}, Leader: genuine}).normalize()
			weight, err := totalEpochRewardWeight(state, accountIndexByAddress(state), input.normalize())
			if err != nil || weight.Cmp(new(big.Int).SetUint64(2*stake.MinimumStakeLamports)) != 0 {
				t.Fatalf("duplicate identity affected certified reward weight: %v %v", weight, err)
			}
			genuineBefore := mustFindAccount(t, state, genuineState.StakerAccount).Account.Lamports
			impostorBefore := mustFindAccount(t, state, impostorState.StakerAccount).Account.Lamports
			next := state.clone()
			var rewards []BlockReward
			if err := applyFinalizedVoteCredits(&next, accountIndexByAddress(next), input, &rewards); err != nil {
				t.Fatal(err)
			}
			weight, err = totalEpochRewardWeight(next, accountIndexByAddress(next), input)
			if err != nil {
				t.Fatal(err)
			}
			for _, entry := range sortedStakeAccountEntries(next) {
				s, account, _, err := loadStakeStateByAddress(next, accountIndexByAddress(next), entry.Address)
				if err != nil {
					t.Fatal(err)
				}
				if err := settleRewardedValidator(&next, accountIndexByAddress(next), entry, account, s, input, epochRewardContext{PoolLamports: 3000, TotalWeight: weight}, &rewards); err != nil {
					t.Fatal(err)
				}
			}
			paid := mustStakeState(t, next, genuine.AccountAddress)
			unpaid := mustStakeState(t, next, impostor.AccountAddress)
			if paid.RewardLamports != 3000 || mustFindAccount(t, next, genuineState.StakerAccount).Account.Lamports != genuineBefore+3000 {
				t.Fatalf("genuine certified account lost reward: %+v", paid)
			}
			if unpaid.RewardLamports != 0 || unpaid.LastRewardedSlot != 0 || mustFindAccount(t, next, impostorState.StakerAccount).Account.Lamports != impostorBefore {
				t.Fatalf("duplicate identity received another account's proof reward: %+v", unpaid)
			}
		})
	}
}
