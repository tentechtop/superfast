package consensus

import (
	"context"
	"encoding/json"
	"math/big"
	"testing"

	"superfast-node/programs/stake"
	"superfast-node/runtime"
	"superfast-node/structure"
)

func rewardSupplyForSecurityTest(t *testing.T, state ChainState) uint64 {
	t.Helper()
	supply, err := totalStateLamports(state)
	if err != nil {
		t.Fatal(err)
	}
	return supply
}

func TestHotStuff2SupplySettlementWatermarkSurvivesSerializedReplay(t *testing.T) {
	state, snapshot, validators := newRewardTestState(t, []uint64{1}, []uint16{0})
	v := validators[0]
	s := mustStakeState(t, state, v.AccountAddress)
	s.VoteCredits = 10
	state = replaceStakeState(t, state, v.AccountAddress, s)
	input := (BlockRewardInput{ConsensusProtocol: HotStuff2Protocol, EpochID: 1, EpochSnapshot: snapshot, Slot: 65, Height: 65, Leader: v}).normalize()
	weight, err := totalEpochRewardWeight(state, accountIndexByAddress(state), input)
	if err != nil {
		t.Fatal(err)
	}
	budget := epochRewardContext{PoolLamports: 10_001, TotalWeight: weight}
	before := rewardSupplyForSecurityTest(t, state)
	settle := func(current *ChainState) []BlockReward {
		t.Helper()
		entry := sortedStakeAccountEntries(*current)[0]
		s, account, _, err := loadStakeStateByAddress(*current, accountIndexByAddress(*current), entry.Address)
		if err != nil {
			t.Fatal(err)
		}
		var rewards []BlockReward
		if err := settleRewardedValidator(current, accountIndexByAddress(*current), entry, account, s, input, budget, &rewards); err != nil {
			t.Fatal(err)
		}
		return rewards
	}
	if len(settle(&state)) == 0 {
		t.Fatal("first authorized settlement produced no reward")
	}
	encoded, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	var restored ChainState
	if err := json.Unmarshal(encoded, &restored); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 8; i++ {
		if len(settle(&restored)) != 0 {
			t.Fatal("same-epoch settlement emitted a repeated reward")
		}
	}
	if minted := rewardSupplyForSecurityTest(t, restored) - before; minted != budget.PoolLamports {
		t.Fatalf("replayed settlement changed supply: %d", minted)
	}
}

func TestHotStuff2SupplyExecutedTransferPaysLeaderAndBurnsExactlyFee(t *testing.T) {
	f := newPoSTestFixture(t)
	f.state = prepaidHotStuff2IssuanceForTest(t, f.state)
	executor := newPoSTestExecutor(t)
	snapshot := mustEpochSnapshot(t, 0, 1, 64, testHash(91), f.validatorSetFromGenesis(t))
	tx := f.transferTransaction(t, 1_000_000)
	before := rewardSupplyForSecurityTest(t, f.state)
	output, err := executeTransactionsParallel(context.Background(), parallelExecutionInput{StrictValidatorRegistration: true, ChainID: "supply-fee-security", Slot: 1, Epoch: 0, Transactions: []structure.Transaction{tx}, State: f.state, BlockhashQueue: f.blockhashQueue, ProcessedTxIDs: map[string]struct{}{}, Executor: executor, MaxIncludedCount: 1, WorkerCount: 1, RejectFailed: true, MarkIncluded: true, ExecutionMode: runtime.ExecutionModeFixedInstruction})
	if err != nil {
		t.Fatal(err)
	}
	if len(output.FeeDetails) != 1 || len(output.Transactions) != 1 {
		t.Fatal("real signed transfer did not execute")
	}
	leader := snapshot.Validators[0]
	input := BlockRewardInput{ChainID: "supply-fee-security", ConsensusProtocol: HotStuff2Protocol, TimestampUnixMilli: 1_800_000_000_001, GenesisTimestampUnixMilli: 1_800_000_000_000, EpochID: 0, EpochSnapshot: snapshot, Slot: 1, Height: 1, Leader: leader, FeeDetails: output.FeeDetails}
	next, rewards, err := ApplyBlockRewards(output.State, input)
	if err != nil {
		t.Fatal(err)
	}
	fee := output.FeeDetails[0]
	if got := rewardSupplyForSecurityTest(t, next); got != before-fee.BurnedFee {
		t.Fatalf("fee supply conservation failed: before=%d after=%d burn=%d", before, got, fee.BurnedFee)
	}
	var credited uint64
	for _, reward := range rewards {
		if reward.Type == RewardTypeLeaderFee {
			credited += reward.Lamports
		}
	}
	if credited != fee.ValidatorFee || fee.ValidatorFee+fee.BurnedFee != fee.TotalFee {
		t.Fatalf("fee split differs from actual debit: %+v credited=%d", fee, credited)
	}
}

func TestHotStuff2RewardEligibilityCannotWrapHeightOrFutureView(t *testing.T) {
	input := (BlockRewardInput{ConsensusProtocol: HotStuff2Protocol, Height: 65, Slot: 65}).normalize()
	for _, qc := range []QuorumCertificate{{BlockHeight: ^uint64(0), Slot: 64}, {BlockHeight: 64, Slot: ^uint64(0)}, {BlockHeight: 64, Slot: 65}, {BlockHeight: 65, Slot: 64}} {
		if isRewardEligibleQC(qc, input) {
			t.Fatalf("future/overflow reward proof became eligible: %+v", qc)
		}
	}
	if !isRewardEligibleQC(QuorumCertificate{BlockHeight: 64, Slot: 64}, input) {
		t.Fatal("eligible parent certificate rejected")
	}
}

func TestHotStuff2SupplyOldCommitteeClaimsOnceAcrossEpochAndRestore(t *testing.T) {
	state, _, validators := newRewardTestState(t, []uint64{1, 1}, []uint16{0, 0})
	oldSet, err := NewValidatorSet([]ValidatorState{validators[0]})
	if err != nil {
		t.Fatal(err)
	}
	newSet, err := NewValidatorSet([]ValidatorState{validators[1]})
	if err != nil {
		t.Fatal(err)
	}
	old := mustEpochSnapshot(t, 0, 1, 64, testHash(71), oldSet)
	current := mustEpochSnapshot(t, 1, 65, 64, testHash(72), newSet)
	proof := hotStuff2RewardProofForTest(t, old)
	input := (BlockRewardInput{ChainID: "review-reward-chain", ConsensusProtocol: HotStuff2Protocol, EpochID: 1, EpochSnapshot: current, ProofSnapshots: []EpochSnapshot{old}, Slot: 65, Height: 65, Leader: current.Validators[0], HotStuff2Rewards: []HotStuff2CommitProof{proof}}).normalize()
	before := rewardSupplyForSecurityTest(t, state)
	var rewards []BlockReward
	if err := applyFinalizedVoteCredits(&state, accountIndexByAddress(state), input, &rewards); err != nil {
		t.Fatal(err)
	}
	weight, err := totalEpochRewardWeight(state, accountIndexByAddress(state), input)
	if err != nil {
		t.Fatal(err)
	}
	budget := epochRewardContext{PoolLamports: 10_001, TotalWeight: weight}
	for _, entry := range sortedStakeAccountEntries(state) {
		s, account, _, err := loadStakeStateByAddress(state, accountIndexByAddress(state), entry.Address)
		if err != nil {
			t.Fatal(err)
		}
		if err := settleRewardedValidator(&state, accountIndexByAddress(state), entry, account, s, input, budget, &rewards); err != nil {
			t.Fatal(err)
		}
	}
	if got := mustStakeState(t, state, old.Validators[0].AccountAddress); got.RewardLamports != budget.PoolLamports {
		t.Fatalf("certified old account did not receive allocation: %+v", got)
	}
	if got := mustStakeState(t, state, current.Validators[0].AccountAddress); got.RewardLamports != 0 || got.MissedVoteCount != 0 {
		t.Fatalf("new committee inherited old reward/duty: %+v", got)
	}
	encoded, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	var restored ChainState
	if err := json.Unmarshal(encoded, &restored); err != nil {
		t.Fatal(err)
	}
	input.EpochID = 2
	input.Slot, input.Height = 66, 66
	var repeated []BlockReward
	if err := applyFinalizedVoteCredits(&restored, accountIndexByAddress(restored), input, &repeated); err != nil {
		t.Fatal(err)
	}
	weight, err = totalEpochRewardWeight(restored, accountIndexByAddress(restored), input)
	if err != nil {
		t.Fatal(err)
	}
	if weight.Sign() != 0 || len(repeated) != 0 {
		t.Fatal("old certificate recovered reward weight after later-epoch restart")
	}
	for _, entry := range sortedStakeAccountEntries(restored) {
		s, account, _, err := loadStakeStateByAddress(restored, accountIndexByAddress(restored), entry.Address)
		if err != nil {
			t.Fatal(err)
		}
		if err := settleRewardedValidator(&restored, accountIndexByAddress(restored), entry, account, s, input, epochRewardContext{PoolLamports: budget.PoolLamports, TotalWeight: weight}, &repeated); err != nil {
			t.Fatal(err)
		}
	}
	if minted := rewardSupplyForSecurityTest(t, restored) - before; minted != budget.PoolLamports {
		t.Fatalf("cross-epoch replay minted repeated allocation: %d", minted)
	}
}

func TestHotStuff2SupplyPerformanceJailFloorCannotSpendExcludedWeight(t *testing.T) {
	state, snapshot, validators := newRewardTestState(t, []uint64{1, 1}, []uint16{0, 0})
	for i, v := range validators {
		s := mustStakeState(t, state, v.AccountAddress)
		s.VoteCredits = 10
		if i == 0 {
			s.MissedVoteCount = DefaultMissedVoteJailThreshold
		}
		state = replaceStakeState(t, state, v.AccountAddress, s)
	}
	input := (BlockRewardInput{ConsensusProtocol: HotStuff2Protocol, EpochID: 1, EpochSnapshot: snapshot, Slot: 65, Height: 65, Leader: validators[1]}).normalize()
	weight, err := totalEpochRewardWeight(state, accountIndexByAddress(state), input)
	if err != nil {
		t.Fatal(err)
	}
	context := epochRewardContext{PoolLamports: 10_000, TotalWeight: weight}
	before := rewardSupplyForSecurityTest(t, state)
	var rewards []BlockReward
	// Both validators remain active because the performance jail must preserve
	// two participants. Remaining active does not restore excluded reward weight.
	for _, entry := range sortedStakeAccountEntries(state) {
		s, account, _, err := loadStakeStateByAddress(state, accountIndexByAddress(state), entry.Address)
		if err != nil {
			t.Fatal(err)
		}
		if err := settleRewardedValidator(&state, accountIndexByAddress(state), entry, account, s, input, context, &rewards); err != nil {
			t.Fatal(err)
		}
	}
	minted := rewardSupplyForSecurityTest(t, state) - before
	if minted != context.PoolLamports {
		t.Fatalf("excluded validator spent outside pool: minted=%d authorized=%d", minted, context.PoolLamports)
	}
	if got := mustStakeState(t, state, validators[0].AccountAddress).RewardLamports; got != 0 {
		t.Fatalf("performance-excluded validator minted %d", got)
	}
}

func TestHotStuff2SupplyDelegationAndCommissionEqualAuthorizedAllocation(t *testing.T) {
	for _, pool := range []uint64{0, 1, 2, 7, 999, 1001, 10_000_000_001} {
		t.Run(new(big.Int).SetUint64(pool).String(), func(t *testing.T) {
			state, snapshot, validators := newRewardTestState(t, []uint64{100}, []uint16{1375})
			v := validators[0]
			s := mustStakeState(t, state, v.AccountAddress)
			s.VoteCredits = 3
			d1 := mustKeyPair(t, "supply-security-delegator-a")
			d2 := mustKeyPair(t, "supply-security-delegator-b")
			s.Delegations = []stake.DelegationState{{DelegatorAccount: d1.PublicKey, ActiveStake: 30 * stake.MinimumStakeLamports}, {DelegatorAccount: d2.PublicKey, ActiveStake: 50 * stake.MinimumStakeLamports}}
			state = replaceStakeState(t, state, v.AccountAddress, s)
			state.Accounts = append(state.Accounts, newTestAccount(t, d1.PublicKey, 10_000_000, structure.DefaultBuiltinProgramIDs.System, false, nil), newTestAccount(t, d2.PublicKey, 10_000_000, structure.DefaultBuiltinProgramIDs.System, false, nil))
			input := (BlockRewardInput{ConsensusProtocol: HotStuff2Protocol, EpochID: 1, EpochSnapshot: snapshot, Slot: 65, Height: 65, Leader: v}).normalize()
			weight, err := totalEpochRewardWeight(state, accountIndexByAddress(state), input)
			if err != nil {
				t.Fatal(err)
			}
			context := epochRewardContext{PoolLamports: pool, TotalWeight: weight}
			before := rewardSupplyForSecurityTest(t, state)
			var rewards []BlockReward
			entry := sortedStakeAccountEntries(state)[0]
			current, account, _, err := loadStakeStateByAddress(state, accountIndexByAddress(state), entry.Address)
			if err != nil {
				t.Fatal(err)
			}
			if err := settleRewardedValidator(&state, accountIndexByAddress(state), entry, account, current, input, context, &rewards); err != nil {
				t.Fatal(err)
			}
			var events uint64
			for _, reward := range rewards {
				if reward.Type == RewardTypeVotePayout || reward.Type == RewardTypeCommission {
					events += reward.Lamports
				}
			}
			minted := rewardSupplyForSecurityTest(t, state) - before
			if minted != pool || events != minted {
				t.Fatalf("allocation conservation failed pool=%d minted=%d events=%d", pool, minted, events)
			}
		})
	}
}

func TestHotStuff2RewardProofReplaySurvivesAccountSerialization(t *testing.T) {
	state, snapshot, validators := newRewardTestState(t, []uint64{1}, []uint16{0})
	proof := hotStuff2RewardProofForTest(t, snapshot)
	input := (BlockRewardInput{ChainID: "review-reward-chain", ConsensusProtocol: HotStuff2Protocol, EpochID: 0, EpochSnapshot: snapshot, Slot: 65, Height: 65, Leader: validators[0], HotStuff2Rewards: []HotStuff2CommitProof{proof}}).normalize()
	before := rewardSupplyForSecurityTest(t, state)
	var first []BlockReward
	if err := applyFinalizedVoteCredits(&state, accountIndexByAddress(state), input, &first); err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	var restored ChainState
	if err := json.Unmarshal(data, &restored); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 8; i++ {
		var repeated []BlockReward
		if err := applyFinalizedVoteCredits(&restored, accountIndexByAddress(restored), input, &repeated); err != nil {
			t.Fatal(err)
		}
		if len(repeated) != 0 {
			t.Fatal("same proof minted replay credits after serialized restore")
		}
	}
	if s := mustStakeState(t, restored, validators[0].AccountAddress); s.VoteCredits != 1 || s.LastRewardedSlot != 64 {
		t.Fatalf("replay watermark or credit changed: %+v", s)
	}
	if rewardSupplyForSecurityTest(t, restored) != before {
		t.Fatal("vote credits themselves changed native supply")
	}
	input.HotStuff2Rewards = []HotStuff2CommitProof{proof, proof}
	if _, err := hotStuff2RewardQCs(input); err == nil {
		t.Fatal("same-view duplicate reward proof accepted")
	}
}
