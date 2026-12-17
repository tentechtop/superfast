package consensus

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"math/big"

	"superfast-node/structure"
)

const (
	hotStuff2DayMillis        = int64(24 * 60 * 60 * 1000)
	hotStuff2YearMillis       = int64(365) * hotStuff2DayMillis
	hotStuff2IssuanceBuckets  = 366
	hotStuff2MaximumAnnualBps = uint64(490)
	hotStuff2IssuanceVersion  = uint32(1)
)

var hotStuff2IssuanceMagic = []byte("SFISU001")

type hotStuff2IssuanceBucket struct{ Day, Amount uint64 }

type hotStuff2IssuanceState struct {
	ChainHash, PolicyHash                                      structure.Hash
	GenesisMs, LastTimeMs                                      int64
	LastHeight, Year, YearBase, YearReleased, LastSettledEpoch uint64
	Buckets                                                    [hotStuff2IssuanceBuckets]hotStuff2IssuanceBucket
}

type hotStuff2IssuanceBudget struct {
	State                      hotStuff2IssuanceState
	AccountIndex               int
	SupplyBefore, PoolLamports uint64
	accountBefore              structure.Account
}

func hotStuff2PolicyHash(policy structure.MonetaryPolicy, economic ...structure.StageEconomicPolicy) structure.Hash {
	policy = policy.Normalize()
	data := []byte("superfast.hotstuff2.issuance-policy.v1\x00" + structure.HotStuff2IssuanceRuleID)
	for _, value := range []uint64{uint64(hotStuff2IssuanceVersion), hotStuff2MaximumAnnualBps, uint64(hotStuff2DayMillis), uint64(hotStuff2YearMillis), hotStuff2IssuanceBuckets, policy.GenesisSupplyLamports, uint64(policy.InitialInflationBps), uint64(policy.TerminalInflationBps), uint64(policy.InflationDecayBpsPerYear), policy.SlotsPerYear, policy.SlotsPerEpoch} {
		data = binary.LittleEndian.AppendUint64(data, value)
	}
	economicPolicy := structure.DefaultStageEconomicPolicy()
	if len(economic) > 0 {
		economicPolicy = economic[0].Normalize()
	}
	economicHash := economicPolicy.Hash()
	data = append(data, economicHash[:]...)
	return structure.Hash(sha256.Sum256(data))
}

func hotStuff2AnnualRateBps(policy structure.MonetaryPolicy, year uint64) (uint64, error) {
	policy = policy.Normalize()
	if err := policy.Validate(); err != nil {
		return 0, err
	}
	rate := uint64(policy.InitialInflationBps)
	if rate > hotStuff2MaximumAnnualBps {
		rate = hotStuff2MaximumAnnualBps
	}
	terminal := uint64(policy.TerminalInflationBps)
	if terminal > rate {
		return 0, fmt.Errorf("hotstuff2: terminal inflation exceeds the effective initial rate")
	}
	// Once the floor is reached the loop ends, even after a very long outage.
	for elapsed := uint64(0); elapsed < year && rate > terminal; elapsed++ {
		rate = rate * (10_000 - uint64(policy.InflationDecayBpsPerYear)) / 10_000
		if rate < terminal {
			rate = terminal
		}
	}
	return rate, nil
}

func hotStuff2AnnualAllowance(state hotStuff2IssuanceState, policy structure.MonetaryPolicy, timestamp int64) (uint64, error) {
	rate, err := hotStuff2AnnualRateBps(policy, state.Year)
	if err != nil {
		return 0, err
	}
	elapsed := uint64(timestamp-state.GenesisMs) % uint64(hotStuff2YearMillis)
	numerator := new(big.Int).SetUint64(state.YearBase)
	numerator.Mul(numerator, new(big.Int).SetUint64(rate))
	numerator.Mul(numerator, new(big.Int).SetUint64(elapsed))
	numerator.Div(numerator, new(big.Int).SetUint64(10_000*uint64(hotStuff2YearMillis)))
	if !numerator.IsUint64() {
		return 0, fmt.Errorf("hotstuff2: annual issuance allowance overflow")
	}
	return numerator.Uint64(), nil
}

func marshalHotStuff2Issuance(state hotStuff2IssuanceState) []byte {
	data := make([]byte, structure.HotStuff2IssuanceAccountDataSize)
	copy(data, hotStuff2IssuanceMagic)
	binary.LittleEndian.PutUint32(data[8:12], hotStuff2IssuanceVersion)
	copy(data[12:44], state.ChainHash[:])
	copy(data[44:76], state.PolicyHash[:])
	offset := 76
	put := func(value uint64) { binary.LittleEndian.PutUint64(data[offset:offset+8], value); offset += 8 }
	for _, value := range []uint64{uint64(state.GenesisMs), uint64(state.LastTimeMs), state.LastHeight, state.Year, state.YearBase, state.YearReleased, state.LastSettledEpoch} {
		put(value)
	}
	for _, bucket := range state.Buckets {
		put(bucket.Day)
		put(bucket.Amount)
	}
	return data
}

func unmarshalHotStuff2Issuance(data []byte) (hotStuff2IssuanceState, error) {
	var state hotStuff2IssuanceState
	if len(data) != structure.HotStuff2IssuanceAccountDataSize || !bytes.Equal(data[:8], hotStuff2IssuanceMagic) || binary.LittleEndian.Uint32(data[8:12]) != hotStuff2IssuanceVersion {
		return state, fmt.Errorf("hotstuff2: malformed issuance account header")
	}
	copy(state.ChainHash[:], data[12:44])
	copy(state.PolicyHash[:], data[44:76])
	offset := 76
	get := func() uint64 { value := binary.LittleEndian.Uint64(data[offset : offset+8]); offset += 8; return value }
	genesis, lastTime := get(), get()
	if genesis > uint64(^uint64(0)>>1) || lastTime > uint64(^uint64(0)>>1) {
		return state, fmt.Errorf("hotstuff2: issuance time overflow")
	}
	state.GenesisMs, state.LastTimeMs = int64(genesis), int64(lastTime)
	state.LastHeight, state.Year, state.YearBase, state.YearReleased, state.LastSettledEpoch = get(), get(), get(), get(), get()
	for index := range state.Buckets {
		state.Buckets[index] = hotStuff2IssuanceBucket{Day: get(), Amount: get()}
	}
	for _, value := range data[offset:] {
		if value != 0 {
			return state, fmt.Errorf("hotstuff2: noncanonical issuance padding")
		}
	}
	return state, nil
}

func beginHotStuff2Issuance(chainState ChainState, input BlockRewardInput) (*hotStuff2IssuanceBudget, error) {
	if input.ChainID == "" || input.Height == 0 || input.GenesisTimestampUnixMilli <= 0 || input.TimestampUnixMilli < input.GenesisTimestampUnixMilli {
		return nil, fmt.Errorf("hotstuff2: issuance requires chain, height and explicit valid genesis/block times")
	}
	if input.Config.VoteRewardLamportsPerCredit != 0 {
		return nil, fmt.Errorf("hotstuff2: fixed per-credit rewards cannot bypass the annual issuance budget")
	}
	if input.Config.ExactStakePayoutActivationEpoch != 0 {
		return nil, fmt.Errorf("hotstuff2: exact stake payout ratios must apply from genesis")
	}
	policy := input.Config.MonetaryPolicy.Normalize()
	economicPolicy := input.Config.EconomicPolicy.Normalize()
	if err := economicPolicy.Validate(); err != nil {
		return nil, err
	}
	effectiveInitial := policy.InitialInflationBps
	if effectiveInitial > uint16(hotStuff2MaximumAnnualBps) {
		effectiveInitial = uint16(hotStuff2MaximumAnnualBps)
	}
	if effectiveInitial != economicPolicy.InitialInflationBps {
		return nil, fmt.Errorf("hotstuff2: issuance target differs from the network economic policy")
	}
	if _, err := hotStuff2AnnualRateBps(policy, 0); err != nil {
		return nil, err
	}
	accountIndex := -1
	for index, account := range chainState.Accounts {
		if account.Address == structure.HotStuff2IssuanceAccountID {
			if accountIndex >= 0 {
				return nil, fmt.Errorf("hotstuff2: duplicate issuance account")
			}
			accountIndex = index
		}
	}
	if accountIndex < 0 {
		return nil, fmt.Errorf("hotstuff2: prepaid genesis issuance account is missing")
	}
	account := chainState.Accounts[accountIndex].Account
	rent, err := structure.DefaultRentConfig.MinimumBalance(structure.HotStuff2IssuanceAccountDataSize)
	if err != nil {
		return nil, err
	}
	if account.Owner != structure.HotStuff2IssuanceOwnerID || account.Executable || len(account.Data) != structure.HotStuff2IssuanceAccountDataSize || account.Lamports != rent {
		return nil, fmt.Errorf("hotstuff2: issuance account owner, allocation or prepaid rent changed")
	}
	supply, err := totalStateLamports(chainState)
	if err != nil {
		return nil, err
	}
	chainHash := structure.Hash(sha256.Sum256([]byte(input.ChainID)))
	policyHash := hotStuff2PolicyHash(policy, economicPolicy)
	elapsed := uint64(input.TimestampUnixMilli - input.GenesisTimestampUnixMilli)
	currentYear, currentDay := elapsed/uint64(hotStuff2YearMillis), elapsed/uint64(hotStuff2DayMillis)
	var state hotStuff2IssuanceState
	blank := true
	for _, value := range account.Data {
		if value != 0 {
			blank = false
			break
		}
	}
	if blank {
		if input.Height != 1 {
			return nil, fmt.Errorf("hotstuff2: issuance initialization is only allowed at height one")
		}
		state = hotStuff2IssuanceState{ChainHash: chainHash, PolicyHash: policyHash, GenesisMs: input.GenesisTimestampUnixMilli, LastTimeMs: input.GenesisTimestampUnixMilli, Year: currentYear, YearBase: supply}
	} else {
		state, err = unmarshalHotStuff2Issuance(account.Data)
		if err != nil {
			return nil, err
		}
		if state.ChainHash != chainHash || state.PolicyHash != policyHash || state.GenesisMs != input.GenesisTimestampUnixMilli {
			return nil, fmt.Errorf("hotstuff2: issuance chain, policy or genesis changed")
		}
		if state.LastHeight == 0 || state.LastHeight == ^uint64(0) || input.Height != state.LastHeight+1 || state.LastTimeMs < state.GenesisMs || input.TimestampUnixMilli < state.LastTimeMs || input.EpochID < state.LastSettledEpoch {
			return nil, fmt.Errorf("hotstuff2: issuance height, epoch or time is not monotonic")
		}
		previousElapsed := uint64(state.LastTimeMs - state.GenesisMs)
		if state.Year != previousElapsed/uint64(hotStuff2YearMillis) {
			return nil, fmt.Errorf("hotstuff2: issuance year disagrees with persisted time")
		}
		priorAllowance, err := hotStuff2AnnualAllowance(state, policy, state.LastTimeMs)
		if err != nil || state.YearReleased > priorAllowance {
			return nil, fmt.Errorf("hotstuff2: persisted annual issuance watermark is invalid")
		}
		previousDay := previousElapsed / uint64(hotStuff2DayMillis)
		for index, bucket := range state.Buckets {
			if bucket.Amount == 0 {
				if bucket.Day != 0 {
					return nil, fmt.Errorf("hotstuff2: noncanonical empty issuance bucket")
				}
				continue
			}
			if bucket.Day > previousDay || bucket.Day%hotStuff2IssuanceBuckets != uint64(index) || previousDay-bucket.Day > 365 {
				return nil, fmt.Errorf("hotstuff2: malformed rolling issuance bucket")
			}
		}
		if currentYear != state.Year {
			state.Year = currentYear
			state.YearBase = supply
			state.YearReleased = 0
		}
	}
	var retained uint64
	for index, bucket := range state.Buckets {
		if bucket.Amount != 0 && currentDay-bucket.Day > 365 {
			state.Buckets[index] = hotStuff2IssuanceBucket{}
			continue
		}
		if bucket.Amount > ^uint64(0)-retained {
			return nil, fmt.Errorf("hotstuff2: rolling issuance amount overflow")
		}
		retained += bucket.Amount
	}
	pool := uint64(0)
	if input.EpochID > state.LastSettledEpoch {
		allowance, err := hotStuff2AnnualAllowance(state, policy, input.TimestampUnixMilli)
		if err != nil {
			return nil, err
		}
		if allowance < state.YearReleased {
			return nil, fmt.Errorf("hotstuff2: annual issuance allowance decreased")
		}
		pool = allowance - state.YearReleased
		// The whole elapsed entitlement is released or forfeited now. Rounding,
		// no eligible stake, or the rolling cap never creates a later catch-up.
		state.YearReleased = allowance
		state.LastSettledEpoch = input.EpochID
		rolling := new(big.Int).Mul(new(big.Int).SetUint64(supply), new(big.Int).SetUint64(hotStuff2MaximumAnnualBps))
		rolling.Sub(rolling, new(big.Int).Mul(new(big.Int).SetUint64(retained), big.NewInt(10_000+int64(hotStuff2MaximumAnnualBps))))
		if rolling.Sign() <= 0 {
			pool = 0
		} else {
			rolling.Div(rolling, big.NewInt(10_000))
			if rolling.IsUint64() && rolling.Uint64() < pool {
				pool = rolling.Uint64()
			}
		}
		if headroom := ^uint64(0) - supply; pool > headroom {
			pool = headroom
		}
	}
	state.LastHeight, state.LastTimeMs = input.Height, input.TimestampUnixMilli
	return &hotStuff2IssuanceBudget{State: state, AccountIndex: accountIndex, SupplyBefore: supply, PoolLamports: pool, accountBefore: account.Clone()}, nil
}

func finishHotStuff2Issuance(chainState *ChainState, input BlockRewardInput, budget *hotStuff2IssuanceBudget) (uint64, error) {
	if budget == nil || budget.AccountIndex < 0 || budget.AccountIndex >= len(chainState.Accounts) {
		return 0, fmt.Errorf("hotstuff2: missing issuance budget")
	}
	entry := chainState.Accounts[budget.AccountIndex]
	prior := budget.accountBefore
	if entry.Address != structure.HotStuff2IssuanceAccountID || entry.Account.Owner != prior.Owner || entry.Account.Lamports != prior.Lamports || entry.Account.Executable != prior.Executable || entry.Account.RentEpoch != prior.RentEpoch || !bytes.Equal(entry.Account.Data, prior.Data) {
		return 0, fmt.Errorf("hotstuff2: rewards attempted to change the protected issuance account")
	}
	supply, err := totalStateLamports(*chainState)
	if err != nil {
		return 0, err
	}
	if supply < budget.SupplyBefore || supply-budget.SupplyBefore > budget.PoolLamports {
		return 0, fmt.Errorf("hotstuff2: actual mint exceeds the authorized annual/rolling budget")
	}
	minted := supply - budget.SupplyBefore
	if minted > 0 {
		day := uint64(input.TimestampUnixMilli-input.GenesisTimestampUnixMilli) / uint64(hotStuff2DayMillis)
		index := day % hotStuff2IssuanceBuckets
		bucket := &budget.State.Buckets[index]
		if bucket.Amount != 0 && bucket.Day != day {
			return 0, fmt.Errorf("hotstuff2: rolling issuance bucket collision")
		}
		if bucket.Amount > ^uint64(0)-minted {
			return 0, fmt.Errorf("hotstuff2: daily issuance bucket overflow")
		}
		bucket.Day, bucket.Amount = day, bucket.Amount+minted
	}
	entry.Account.Data = marshalHotStuff2Issuance(budget.State)
	chainState.Accounts[budget.AccountIndex] = entry
	return minted, nil
}
