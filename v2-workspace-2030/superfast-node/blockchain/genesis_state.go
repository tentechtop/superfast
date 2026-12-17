package blockchain

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/structure"
	"time"
)

// BuildGenesisState 构建创世状态 + 写死 treasury 并初始化启动验证者 stake account。
func BuildGenesisState(genesis GenesisConfig) (consensus.ChainState, Head, error) {
	if genesis.ChainID == "" {
		return consensus.ChainState{}, Head{}, fmt.Errorf("%w: chain id is empty", ErrInvalidGenesis)
	}
	if genesis.InitialSupplyLamports == 0 {
		genesis.InitialSupplyLamports = consensus.DefaultGenesisSupplyLamports
	}

	treasuryAddress := genesis.TreasuryAddress
	if treasuryAddress.IsZero() && genesis.EconomicPolicy != nil {
		treasuryAddress = structure.MustPublicKeyFromBase58(structure.StageGenesisTreasuryPublicKeyBase58)
	}
	if treasuryAddress.IsZero() {
		defaultTreasuryAddress, err := consensus.HardcodedGenesisTreasuryPublicKey()
		if err != nil {
			return consensus.ChainState{}, Head{}, err
		}
		treasuryAddress = defaultTreasuryAddress
	}
	if err := validateGenesisAccountAddresses(genesis, treasuryAddress); err != nil {
		return consensus.ChainState{}, Head{}, err
	}
	accounts := make([]structure.AddressedAccount, 0, len(genesis.FundedAccounts)+len(genesis.InitialValidators)*2+5)
	treasuryLamports := genesis.InitialSupplyLamports
	rewardReceiverAccounts := map[structure.PublicKey]struct{}{
		treasuryAddress: {},
	}
	for _, fundedAccount := range genesis.FundedAccounts {
		if fundedAccount.Lamports == 0 {
			return consensus.ChainState{}, Head{}, fmt.Errorf("%w: funded account has zero lamports", ErrInvalidGenesis)
		}
		if treasuryLamports < fundedAccount.Lamports {
			return consensus.ChainState{}, Head{}, fmt.Errorf("%w: funded accounts exceed supply", ErrInvalidGenesis)
		}
		treasuryLamports -= fundedAccount.Lamports
		accounts = append(accounts, mustAccount(fundedAccount.Address, fundedAccount.Lamports, structure.DefaultBuiltinProgramIDs.System, false, nil))
		rewardReceiverAccounts[fundedAccount.Address] = struct{}{}
	}
	stakerRentLamports, err := structure.MinimumBalanceForRentExemption(0)
	if err != nil {
		return consensus.ChainState{}, Head{}, fmt.Errorf("blockchain: calculate genesis staker rent: %w", err)
	}
	for _, validator := range genesis.InitialValidators {
		if validator.StakerAddress == validator.ValidatorAddress {
			continue
		}
		if _, exists := rewardReceiverAccounts[validator.StakerAddress]; exists {
			continue
		}
		if treasuryLamports < stakerRentLamports {
			return consensus.ChainState{}, Head{}, fmt.Errorf("%w: validator staker rent exceeds supply", ErrInvalidGenesis)
		}
		treasuryLamports -= stakerRentLamports
		accounts = append(accounts, mustAccount(validator.StakerAddress, stakerRentLamports, structure.DefaultBuiltinProgramIDs.System, false, nil))
		rewardReceiverAccounts[validator.StakerAddress] = struct{}{}
	}
	for _, validator := range genesis.InitialValidators {
		if validator.StakeLamports > ^uint64(0)-10_000_000 {
			return consensus.ChainState{}, Head{}, fmt.Errorf("%w: validator stake funding overflows", ErrInvalidGenesis)
		}
		validatorLamports := validator.StakeLamports + 10_000_000
		if treasuryLamports < validatorLamports {
			return consensus.ChainState{}, Head{}, fmt.Errorf("%w: validator stake exceeds supply", ErrInvalidGenesis)
		}
		treasuryLamports -= validatorLamports
		account, err := buildGenesisValidatorAccount(validator)
		if err != nil {
			return consensus.ChainState{}, Head{}, err
		}
		accounts = append(accounts, account)
	}
	builtinProgramAddresses := []structure.PublicKey{
		structure.DefaultBuiltinProgramIDs.System,
		structure.DefaultBuiltinProgramIDs.Stake,
	}
	builtinProgramFunding := uint64(len(builtinProgramAddresses)) * genesisBuiltinProgramLamports
	if treasuryLamports < builtinProgramFunding {
		return consensus.ChainState{}, Head{}, fmt.Errorf("%w: builtin program funding exceeds supply", ErrInvalidGenesis)
	}
	treasuryLamports -= builtinProgramFunding
	if genesis.HotStuff2Issuance {
		rent, err := structure.MinimumBalanceForRentExemption(structure.HotStuff2IssuanceAccountDataSize)
		if err != nil || rent > treasuryLamports {
			return consensus.ChainState{}, Head{}, fmt.Errorf("%w: issuance account funding is unavailable", ErrInvalidGenesis)
		}
		treasuryLamports -= rent
		accounts = append(accounts, mustAccount(structure.HotStuff2IssuanceAccountID, rent, structure.HotStuff2IssuanceOwnerID, false, make([]byte, structure.HotStuff2IssuanceAccountDataSize)))
	}
	if genesis.EconomicPolicy != nil {
		var err error
		accounts, treasuryLamports, err = buildEconomicGenesisAccounts(genesis, treasuryAddress, accounts, treasuryLamports)
		if err != nil {
			return consensus.ChainState{}, Head{}, err
		}
	}
	accounts = append(accounts, mustAccount(treasuryAddress, treasuryLamports, structure.DefaultBuiltinProgramIDs.System, false, nil))
	for _, programAddress := range builtinProgramAddresses {
		accounts = append(accounts, mustAccount(programAddress, genesisBuiltinProgramLamports, structure.DefaultBuiltinProgramIDs.NativeLoader, true, nil))
	}
	state := consensus.ChainState{Accounts: mergeGenesisAccounts(accounts)}
	stateRoot, err := state.RootHash()
	if err != nil {
		return consensus.ChainState{}, Head{}, fmt.Errorf("blockchain: hash genesis state: %w", err)
	}
	genesisHash, err := structure.NewHash(stateRoot[:])
	if err != nil {
		return consensus.ChainState{}, Head{}, err
	}
	head := Head{
		ChainID:       genesis.ChainID,
		Height:        0,
		Slot:          0,
		BlockHash:     genesisHash,
		QCHash:        genesisHash,
		StateRoot:     stateRoot,
		EpochID:       0,
		FinalizedHash: genesisHash,
		UpdatedAtMs:   time.Now().UnixMilli(),
	}
	return state, head, nil
}

// validateGenesisAccountAddresses 在写入创世状态前校验账户角色 + 防止保留地址被占用或 Stake 数据覆盖普通余额。
func validateGenesisAccountAddresses(genesis GenesisConfig, treasuryAddress structure.PublicKey) error {
	if err := validateGenesisUserAddress("treasury", treasuryAddress); err != nil {
		return err
	}

	fundedAddresses := make(map[structure.PublicKey]struct{}, len(genesis.FundedAccounts))
	for accountIndex, fundedAccount := range genesis.FundedAccounts {
		role := fmt.Sprintf("funded account %d", accountIndex)
		if err := validateGenesisUserAddress(role, fundedAccount.Address); err != nil {
			return err
		}
		fundedAddresses[fundedAccount.Address] = struct{}{}
	}

	validatorAddressIndexes := make(map[structure.PublicKey]int, len(genesis.InitialValidators))
	stakerAddressIndexes := make(map[structure.PublicKey][]int, len(genesis.InitialValidators))
	for validatorIndex, validator := range genesis.InitialValidators {
		stakerRole := fmt.Sprintf("validator %d staker", validatorIndex)
		if err := validateGenesisUserAddress(stakerRole, validator.StakerAddress); err != nil {
			return err
		}
		validatorRole := fmt.Sprintf("validator %d account", validatorIndex)
		if err := validateGenesisUserAddress(validatorRole, validator.ValidatorAddress); err != nil {
			return err
		}
		if previousIndex, exists := validatorAddressIndexes[validator.ValidatorAddress]; exists {
			return fmt.Errorf(
				"%w: validator accounts %d and %d use the same address",
				ErrInvalidGenesis,
				previousIndex,
				validatorIndex,
			)
		}
		validatorAddressIndexes[validator.ValidatorAddress] = validatorIndex
		stakerAddressIndexes[validator.StakerAddress] = append(stakerAddressIndexes[validator.StakerAddress], validatorIndex)
	}

	for validatorIndex, validator := range genesis.InitialValidators {
		if validator.ValidatorAddress == treasuryAddress {
			return fmt.Errorf("%w: validator %d account conflicts with treasury", ErrInvalidGenesis, validatorIndex)
		}
		if _, exists := fundedAddresses[validator.ValidatorAddress]; exists {
			return fmt.Errorf("%w: validator %d account conflicts with funded account", ErrInvalidGenesis, validatorIndex)
		}
		for _, stakerIndex := range stakerAddressIndexes[validator.ValidatorAddress] {
			if stakerIndex == validatorIndex {
				continue
			}
			return fmt.Errorf(
				"%w: validator %d account conflicts with validator %d staker",
				ErrInvalidGenesis,
				validatorIndex,
				stakerIndex,
			)
		}
	}
	return nil
}

func validateGenesisUserAddress(role string, address structure.PublicKey) error {
	if address.IsZero() {
		return fmt.Errorf("%w: %s address is empty", ErrInvalidGenesis, role)
	}
	if structure.IsConsensusReservedAddress(address) || structure.IsTreasuryBudgetAddress(address) {
		return fmt.Errorf("%w: %s uses a consensus reserved address", ErrInvalidGenesis, role)
	}
	if structure.DefaultBuiltinProgramIDs.IsBuiltinProgram(address) {
		return fmt.Errorf("%w: %s uses a builtin program address", ErrInvalidGenesis, role)
	}
	return nil
}
