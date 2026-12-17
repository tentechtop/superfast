package blockchain

import (
	"fmt"
	"sort"
	"superfast-node/programs/stake"
	"superfast-node/structure"
)

func buildGenesisValidatorAccount(validator GenesisValidator) (structure.AddressedAccount, error) {
	if validator.StakeLamports < stake.MinimumStakeLamports {
		return structure.AddressedAccount{}, fmt.Errorf("%w: validator stake below minimum", ErrInvalidGenesis)
	}
	stakeState := stake.ValidatorState{
		ConsensusPublicKey: validator.ConsensusPublicKey,
		BLSPublicKey:       append([]byte(nil), validator.BLSPublicKey...),
		StakerAccount:      validator.StakerAddress,
		P2PPeerID:          validator.P2PPeerID,
		CommissionBps:      validator.CommissionBps,
		ActiveStake:        validator.StakeLamports,
		Status:             stake.ValidatorStatusActive,
		ActivationEpoch:    0,
		LastEffectiveStake: validator.StakeLamports,
	}
	data, err := stakeState.MarshalBinary()
	if err != nil {
		return structure.AddressedAccount{}, fmt.Errorf("blockchain: marshal genesis validator: %w", err)
	}
	return mustAccount(validator.ValidatorAddress, validator.StakeLamports+10_000_000, structure.DefaultBuiltinProgramIDs.Stake, false, data), nil
}

func mustAccount(address structure.PublicKey, lamports uint64, owner structure.PublicKey, executable bool, data []byte) structure.AddressedAccount {
	account, err := structure.NewAccount(lamports, data, owner, executable, 0)
	if err != nil {
		panic(err)
	}
	return structure.AddressedAccount{Address: address, Account: account}
}

func mergeGenesisAccounts(accounts []structure.AddressedAccount) []structure.AddressedAccount {
	merged := make(map[structure.PublicKey]structure.Account, len(accounts))
	for _, account := range accounts {
		current := merged[account.Address]
		if current.Lamports == 0 && len(current.Data) == 0 {
			merged[account.Address] = account.Account.Clone()
			continue
		}
		current.Lamports += account.Account.Lamports
		if len(account.Account.Data) > 0 {
			current = account.Account.Clone()
		}
		merged[account.Address] = current
	}
	result := make([]structure.AddressedAccount, 0, len(merged))
	for address, account := range merged {
		result = append(result, structure.AddressedAccount{Address: address, Account: account.Clone()})
	}
	sort.Slice(result, func(left int, right int) bool {
		return result[left].Address.String() < result[right].Address.String()
	})
	return result
}
