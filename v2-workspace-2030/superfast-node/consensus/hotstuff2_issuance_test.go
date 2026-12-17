package consensus

import (
	"encoding/json"
	"testing"

	"superfast-node/structure"
)

func prepaidHotStuff2IssuanceForTest(t *testing.T, state ChainState) ChainState {
	t.Helper()
	state = state.clone()
	rent, err := structure.DefaultRentConfig.MinimumBalance(structure.HotStuff2IssuanceAccountDataSize)
	if err != nil {
		t.Fatal(err)
	}
	funded := false
	for index, entry := range state.Accounts {
		if entry.Address == structure.HotStuff2IssuanceAccountID {
			t.Fatal("fixture already contains issuance account")
		}
		if !funded && entry.Account.Owner == structure.DefaultBuiltinProgramIDs.System && entry.Account.Lamports > rent+1_000_000 {
			state.Accounts[index].Account.Lamports -= rent
			funded = true
		}
	}
	if !funded {
		t.Fatal("fixture cannot prepay issuance account rent")
	}
	account, err := structure.NewAccount(rent, make([]byte, structure.HotStuff2IssuanceAccountDataSize), structure.HotStuff2IssuanceOwnerID, false, 0)
	if err != nil {
		t.Fatal(err)
	}
	state.Accounts = append(state.Accounts, structure.AddressedAccount{Address: structure.HotStuff2IssuanceAccountID, Account: account})
	return state
}

func TestHotStuff2IssuanceApplyUsesTimeForfeitsUnusedAndPersists(t *testing.T) {
	state, _, validators := newRewardTestState(t, []uint64{1}, []uint16{0})
	state = prepaidHotStuff2IssuanceForTest(t, state)
	supply := rewardSupplyForSecurityTest(t, state)
	set, err := NewValidatorSet(validators)
	if err != nil {
		t.Fatal(err)
	}
	genesis := int64(1_800_000_000_000)
	var snapshots []EpochSnapshot
	var previous *HotStuff2CommitProof
	apply := func(height, epoch uint64, timestamp int64) uint64 {
		t.Helper()
		snapshot := mustEpochSnapshot(t, epoch, height, 1, testHash(byte(height)), set)
		if len(snapshots) > 0 && snapshots[len(snapshots)-1].EpochID == epoch {
			snapshot = snapshots[len(snapshots)-1]
		} else {
			snapshots = append(snapshots, snapshot)
		}
		input := BlockRewardInput{ChainID: "issuance-real-reward-test", ConsensusProtocol: HotStuff2Protocol, TimestampUnixMilli: timestamp, GenesisTimestampUnixMilli: genesis, Slot: height, Height: height, EpochID: epoch, EpochSnapshot: snapshot, ProofSnapshots: snapshots, Leader: snapshot.Validators[0]}
		if previous != nil {
			input.HotStuff2Rewards = []HotStuff2CommitProof{*previous}
		}
		before := rewardSupplyForSecurityTest(t, state)
		next, _, err := ApplyBlockRewards(state, input)
		if err != nil {
			t.Fatal(err)
		}
		state = next
		proof := hotStuff2RewardProofForChainTestAt(t, snapshot, height, height, input.ChainID)
		previous = &proof
		return rewardSupplyForSecurityTest(t, state) - before
	}
	if minted := apply(1, 0, genesis); minted != 0 {
		t.Fatal("epoch zero minted inflation")
	}
	if minted := apply(2, 1, genesis+hotStuff2DayMillis); minted == 0 {
		t.Fatal("elapsed annual budget was not released")
	}
	firstMint := rewardSupplyForSecurityTest(t, state) - supply
	if minted := apply(3, 2, genesis+hotStuff2DayMillis); minted != 0 {
		t.Fatal("same timestamp/another epoch minted twice")
	}
	if minted := apply(4, 2, genesis+2*hotStuff2DayMillis); minted != 0 {
		t.Fatal("same stake epoch released twice")
	}
	if minted := apply(5, 3, genesis+2*hotStuff2DayMillis); minted == 0 {
		t.Fatal("next stake epoch could not release newly elapsed time")
	}
	account := mustFindAccount(t, state, structure.HotStuff2IssuanceAccountID).Account
	stored, err := unmarshalHotStuff2Issuance(account.Data)
	if err != nil {
		t.Fatal(err)
	}
	allowance, err := hotStuff2AnnualAllowance(hotStuff2IssuanceState{GenesisMs: genesis, YearBase: supply}, structure.DefaultMonetaryPolicy(), genesis+2*hotStuff2DayMillis)
	if err != nil {
		t.Fatal(err)
	}
	if minted := rewardSupplyForSecurityTest(t, state) - supply; minted != allowance || stored.YearReleased != allowance || stored.Buckets[1].Amount != firstMint {
		t.Fatalf("elapsed-time issuance mismatch mint=%d allowance=%d state=%+v", minted, allowance, stored)
	}
	beforeYear := rewardSupplyForSecurityTest(t, state)
	if minted := apply(6, 4, genesis+hotStuff2YearMillis); minted != 0 {
		t.Fatal("new-year boundary caught up unallocated prior-year budget")
	}
	encoded, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(encoded, &state); err != nil {
		t.Fatal(err)
	}
	if minted := apply(7, 5, genesis+hotStuff2YearMillis+hotStuff2DayMillis); minted == 0 {
		t.Fatal("restart lost valid new-year allowance")
	}
	stored, err = unmarshalHotStuff2Issuance(mustFindAccount(t, state, structure.HotStuff2IssuanceAccountID).Account.Data)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Year != 1 || stored.YearBase != beforeYear || stored.LastHeight != 7 {
		t.Fatal("persisted year base/height did not survive restart")
	}
}

func TestHotStuff2IssuanceRejectsMissingCorruptReplayAndPolicyChangeAtomically(t *testing.T) {
	state, snapshot, validators := newRewardTestState(t, []uint64{1}, []uint16{0})
	genesis := int64(1_800_000_000_000)
	input := BlockRewardInput{ChainID: "issuance-rejection-test", ConsensusProtocol: HotStuff2Protocol, TimestampUnixMilli: genesis, GenesisTimestampUnixMilli: genesis, Slot: 1, Height: 1, EpochID: 0, EpochSnapshot: snapshot, Leader: validators[0]}
	if _, _, err := ApplyBlockRewards(state, input); err == nil {
		t.Fatal("missing prepaid issuance account accepted")
	}
	state = prepaidHotStuff2IssuanceForTest(t, state)
	initialized, _, err := ApplyBlockRewards(state, input)
	if err != nil {
		t.Fatal(err)
	}
	input.Height, input.Slot = 2, 2
	for _, name := range []string{"same-height", "height-gap", "time-backward", "genesis-change", "policy-change", "economic-policy-change", "chain-change", "blank-state", "padding", "fixed-credit", "legacy-ratio"} {
		t.Run(name, func(t *testing.T) {
			candidate := initialized.clone()
			attack := input
			switch name {
			case "same-height":
				attack.Height = 1
			case "height-gap":
				attack.Height = 3
			case "time-backward":
				attack.TimestampUnixMilli--
			case "genesis-change":
				attack.GenesisTimestampUnixMilli--
				attack.TimestampUnixMilli++
			case "policy-change":
				attack.Config.MonetaryPolicy = structure.DefaultMonetaryPolicy()
				attack.Config.MonetaryPolicy.InflationDecayBpsPerYear++
			case "economic-policy-change":
				attack.Config.EconomicPolicy = structure.DefaultStageEconomicPolicy()
				attack.Config.EconomicPolicy.MinimumUnbondSeconds *= 2
			case "chain-change":
				attack.ChainID = "other-chain"
			case "blank-state":
				for index, entry := range candidate.Accounts {
					if entry.Address == structure.HotStuff2IssuanceAccountID {
						candidate.Accounts[index].Account.Data = make([]byte, structure.HotStuff2IssuanceAccountDataSize)
					}
				}
			case "padding":
				for index, entry := range candidate.Accounts {
					if entry.Address == structure.HotStuff2IssuanceAccountID {
						candidate.Accounts[index].Account.Data[len(entry.Account.Data)-1] = 1
					}
				}
			case "fixed-credit":
				attack.Config.VoteRewardLamportsPerCredit = 1000
			case "legacy-ratio":
				attack.Config.ExactStakePayoutActivationEpoch = 32
			}
			before, err := candidate.RootHash()
			if err != nil {
				t.Fatal(err)
			}
			if _, _, err := ApplyBlockRewards(candidate, attack); err == nil {
				t.Fatal("invalid issuance transition accepted")
			}
			after, err := candidate.RootHash()
			if err != nil || after != before {
				t.Fatal("rejected issuance changed caller state")
			}
		})
	}
}
