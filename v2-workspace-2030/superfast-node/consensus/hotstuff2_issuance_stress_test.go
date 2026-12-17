package consensus

import (
	"bytes"
	"fmt"
	"math"
	"math/big"
	"math/rand"
	"testing"

	"superfast-node/programs/stake"
	"superfast-node/structure"
)

// This oracle retains exact event times, independently of the implementation's
// conservative daily buckets. All transitions execute the real issuance code.
func TestHotStuff2IssuanceStressFixedSeeds(t *testing.T) {
	const seeds, steps = 24, 2048
	type event struct {
		at         int64
		mint, burn uint64
	}
	var accepted, rejected, overmintRejected, burns, zeroTime int
	for seed := int64(1); seed <= seeds; seed++ {
		rng := rand.New(rand.NewSource(0x5346415354 + seed))
		initial := []uint64{structure.StageGenesisSupplyLamports, math.MaxUint64 - 17, 100_000_019}[seed%3]
		f := newIssuancePropertyFixture(t, initial)
		var events []event
		var elapsed int64
		var epoch, oracleYear, oracleReleased uint64
		oracleBase := initial
		for step := 0; step < steps; step++ {
			beforeTime := elapsed
			switch step % 41 {
			case 0:
				elapsed = (elapsed/hotStuff2YearMillis+1)*hotStuff2YearMillis - 1
			case 1, 2:
				elapsed++ // Exercise the last millisecond, exact boundary and first millisecond.
			default:
				elapsed += []int64{0, 1, hotStuff2DayMillis - 1, hotStuff2DayMillis, 7 * hotStuff2DayMillis}[rng.Intn(5)]
			}
			if step%113 == 17 {
				elapsed += 10 * hotStuff2YearMillis // Long outages cannot accrue ten missed annual pools.
			}
			if elapsed == beforeTime {
				zeroTime++
			}
			previousEpoch := epoch
			if rng.Intn(4) != 0 {
				epoch += uint64(1 + rng.Intn(3))
			}
			burn := uint64(0)
			if step%17 == 0 {
				burn = f.state.Accounts[1].Account.Lamports / uint64(1000+rng.Intn(9000))
				f.state.Accounts[1].Account.Lamports -= burn
				burns++
			}
			beforeSupply := f.supply(t)
			input := f.input
			input.TimestampUnixMilli = input.GenesisTimestampUnixMilli + elapsed
			input.EpochID = epoch
			if step%8 == 0 {
				attack, candidate := input, f.state.clone()
				attackKind := (step / 8) % 16
				switch attackKind {
				case 0:
					attack.TimestampUnixMilli = f.last.TimestampUnixMilli - 1
				case 1:
					attack.Height--
				case 2:
					attack.Height++
				case 3:
					attack.ChainID += "-other"
				case 4:
					attack.GenesisTimestampUnixMilli--
				case 5:
					attack.Config.MonetaryPolicy.InflationDecayBpsPerYear++
				case 6:
					attack.Config.EconomicPolicy = structure.DefaultStageEconomicPolicy()
					attack.Config.EconomicPolicy.MinimumUnbondSeconds++
				case 7:
					attack.Config.VoteRewardLamportsPerCredit = 1
				case 8:
					candidate.Accounts[0].Account.Data[len(candidate.Accounts[0].Account.Data)-1] = 1
				case 9:
					attack.Height = math.MaxUint64
				case 10:
					attack.EpochID = f.clock(t).LastSettledEpoch - 1
				case 11:
					candidate.Accounts[1].Account.Lamports = math.MaxUint64
				case 12:
					candidate.Accounts[0].Account.Lamports++
				case 13:
					candidate.Accounts = append(candidate.Accounts, candidate.Accounts[0])
				case 14:
					candidate.Accounts[0].Account.Data = make([]byte, structure.HotStuff2IssuanceAccountDataSize)
				case 15:
					candidate.Accounts[0].Account.Owner = structure.DefaultBuiltinProgramIDs.System
				}
				priorData := append([]byte(nil), candidate.Accounts[0].Account.Data...)
				if _, err := beginHotStuff2Issuance(candidate, attack); err == nil {
					t.Fatalf("seed=%d step=%d accepted issuance clock/policy/account attack %d", seed, step, attackKind)
				}
				if !bytes.Equal(priorData, candidate.Accounts[0].Account.Data) {
					t.Fatalf("seed=%d step=%d rejected begin changed persisted clock", seed, step)
				}
				rejected++
			}
			budget, err := beginHotStuff2Issuance(f.state, input)
			if err != nil {
				t.Fatalf("seed=%d step=%d begin: %v", seed, step, err)
			}
			if year := uint64(elapsed / hotStuff2YearMillis); year != oracleYear {
				oracleYear, oracleBase, oracleReleased = year, beforeSupply, 0
			}
			annualRemaining := uint64(0)
			if epoch > previousEpoch {
				rate := uint64(490)
				for year := uint64(0); year < oracleYear && rate > 150; year++ {
					rate = rate * 8500 / 10_000
					if rate < 150 {
						rate = 150
					}
				}
				allowance := issuancePropertyAnnualFloor(oracleBase, elapsed%hotStuff2YearMillis, rate)
				annualRemaining, oracleReleased = allowance-oracleReleased, allowance
			}
			if budget.PoolLamports > annualRemaining || budget.PoolLamports > math.MaxUint64-beforeSupply {
				t.Fatalf("seed=%d step=%d pool exceeds independent annual or uint64 headroom", seed, step)
			}
			if step%19 == 0 && beforeSupply < math.MaxUint64 {
				candidate := f.state.clone()
				// Use a separate candidate: finish is a guard, while callers own rollback.
				candidate.Accounts[1].Account.Lamports += budget.PoolLamports + 1
				priorData := append([]byte(nil), candidate.Accounts[0].Account.Data...)
				if _, err := finishHotStuff2Issuance(&candidate, input, budget); err == nil {
					t.Fatalf("seed=%d step=%d accepted one lamport above the authorized pool", seed, step)
				}
				if !bytes.Equal(priorData, candidate.Accounts[0].Account.Data) {
					t.Fatal("rejected finish changed the protected issuance history")
				}
				overmintRejected++
			}
			actual := budget.PoolLamports
			switch rng.Intn(5) {
			case 0:
				actual = 0 // No eligible weight forfeits this entitlement.
			case 1:
				actual /= uint64(2 + rng.Intn(31)) // Rounding or a partial eligible payout.
			}
			f.state.Accounts[1].Account.Lamports += actual
			minted, err := finishHotStuff2Issuance(&f.state, input, budget)
			if err != nil || minted != actual || f.supply(t) != beforeSupply+actual {
				t.Fatalf("seed=%d step=%d finish minted=%d want=%d err=%v", seed, step, minted, actual, err)
			}
			f.input.Height++
			f.last = input
			events = append(events, event{at: elapsed, mint: minted, burn: burn})
			first := 0
			for first < len(events) && events[first].at < elapsed-hotStuff2YearMillis {
				first++
			}
			events = events[first:]
			gross, burned := new(big.Int), new(big.Int)
			for _, change := range events {
				gross.Add(gross, new(big.Int).SetUint64(change.mint))
				burned.Add(burned, new(big.Int).SetUint64(change.burn))
			}
			startSupply := new(big.Int).Sub(new(big.Int).SetUint64(f.supply(t)), gross)
			startSupply.Add(startSupply, burned)
			if new(big.Int).Mul(gross, big.NewInt(10_000)).Cmp(new(big.Int).Mul(startSupply, big.NewInt(490))) > 0 {
				t.Fatalf("seed=%d step=%d exact 365-day gross mint exceeds 4.9%%", seed, step)
			}
			accepted++
		}
	}
	t.Logf("fixed seeds=%d accepted transitions=%d invalid clock/policy attempts rejected=%d overmint attempts rejected=%d burn events=%d same-time transitions=%d", seeds, accepted, rejected, overmintRejected, burns, zeroTime)
}

// Payouts invoke actual authenticated-account eligibility and distribution, not
// a copied reward implementation. Vote credits are fixtures; proof verification
// and end-to-end issuance are exercised by their separate security tests.
func TestHotStuff2SupplyStressDelegationPayouts(t *testing.T) {
	const seeds, epochs = 16, 128
	var settlements, replayed int
	for seed := int64(1); seed <= seeds; seed++ {
		rng := rand.New(rand.NewSource(0x5041594f5554 + seed))
		weights := []uint64{1 + uint64(rng.Intn(1_000_000)), 1 + uint64(rng.Intn(1_000_000)), 1 + uint64(rng.Intn(1_000_000)), 1 + uint64(rng.Intn(1_000_000))}
		commissions := []uint16{0, 10_000, uint16(rng.Intn(10_001)), uint16(rng.Intn(10_001))}
		state, snapshot, validators := newRewardTestState(t, weights, commissions)
		for index, validator := range validators {
			s := mustStakeState(t, state, validator.AccountAddress)
			delegated := uint64(rng.Int63n(int64(s.ActiveStake)))
			first := delegated / 3
			for delegatorIndex, amount := range []uint64{first, delegated - first} {
				key := mustKeyPair(t, fmt.Sprintf("supply-stress-%d-%d-%d", seed, index, delegatorIndex)).PublicKey
				s.Delegations = append(s.Delegations, stake.DelegationState{DelegatorAccount: key, ActiveStake: amount})
				state.Accounts = append(state.Accounts, newTestAccount(t, key, 10_000_000, structure.DefaultBuiltinProgramIDs.System, false, nil))
			}
			state = replaceStakeState(t, state, validator.AccountAddress, s)
		}
		for epoch := uint64(1); epoch <= epochs; epoch++ {
			principal := make(map[structure.PublicKey]uint64)
			for _, validator := range validators {
				s := mustStakeState(t, state, validator.AccountAddress)
				principal[validator.AccountAddress] = s.ActiveStake
				for _, d := range s.Delegations {
					principal[d.DelegatorAccount] = d.ActiveStake
				}
				s.VoteCredits = uint64(rng.Intn(1000))
				if epoch%23 == 0 {
					s.VoteCredits = math.MaxUint64 // Exact weighting must not wrap.
				}
				state = replaceStakeState(t, state, validator.AccountAddress, s)
			}
			input := (BlockRewardInput{ConsensusProtocol: HotStuff2Protocol, EpochID: epoch, EpochSnapshot: snapshot, Slot: epoch + 64, Height: epoch + 64, Leader: validators[0]}).normalize()
			weight, err := totalEpochRewardWeight(state, accountIndexByAddress(state), input)
			if err != nil {
				t.Fatal(err)
			}
			pool := uint64(rng.Int63n(10_000_000_000))
			if epoch%11 == 0 {
				pool = epoch % 7 // Exercise tiny allocations and rounding to zero.
			}
			before := rewardSupplyForSecurityTest(t, state)
			var rewards []BlockReward
			settle := func() {
				for _, entry := range sortedStakeAccountEntries(state) {
					s, account, _, err := loadStakeStateByAddress(state, accountIndexByAddress(state), entry.Address)
					if err != nil {
						t.Fatal(err)
					}
					if err := settleRewardedValidator(&state, accountIndexByAddress(state), entry, account, s, input, epochRewardContext{PoolLamports: pool, TotalWeight: weight}, &rewards); err != nil {
						t.Fatalf("seed=%d epoch=%d: %v", seed, epoch, err)
					}
				}
			}
			settle()
			minted := rewardSupplyForSecurityTest(t, state) - before
			var rewardTotal uint64
			for _, reward := range rewards {
				if reward.Type == RewardTypeVotePayout || reward.Type == RewardTypeCommission {
					rewardTotal += reward.Lamports
				}
			}
			if minted > pool || rewardTotal != minted {
				t.Fatalf("seed=%d epoch=%d payout minted=%d events=%d exceeds pool=%d", seed, epoch, minted, rewardTotal, pool)
			}
			for _, validator := range validators {
				s := mustStakeState(t, state, validator.AccountAddress)
				if s.ActiveStake != principal[validator.AccountAddress] {
					t.Fatal("reward settlement changed bonded principal")
				}
				for _, d := range s.Delegations {
					if d.ActiveStake != principal[d.DelegatorAccount] {
						t.Fatal("reward settlement changed delegated principal")
					}
				}
			}
			settlements += len(validators)
			beforeReplay, eventCount := rewardSupplyForSecurityTest(t, state), len(rewards)
			settle()
			if rewardSupplyForSecurityTest(t, state) != beforeReplay || len(rewards) != eventCount {
				t.Fatal("same-epoch replay paid the reward pool twice")
			}
			replayed += len(validators)
		}
	}
	t.Logf("fixed seeds=%d epochs=%d validator settlements=%d repeated settlements=%d", seeds, seeds*epochs, settlements, replayed)
}
