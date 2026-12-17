package blockchain

import (
	"fmt"
	"math"
	"math/big"

	"superfast-node/programs/treasurybudget"
	"superfast-node/structure"
)

// Build real program-owned purpose escrows. Beneficiaries and governance keys
// deliberately remain unconfigured; no guessed recipient controls a budget.
func buildEconomicGenesisAccounts(genesis GenesisConfig, treasury structure.PublicKey, accounts []structure.AddressedAccount, remaining uint64) ([]structure.AddressedAccount, uint64, error) {
	policy := genesis.EconomicPolicy.Normalize()
	if err := policy.Validate(); err != nil {
		return nil, 0, fmt.Errorf("%w: %v", ErrInvalidGenesis, err)
	}
	originalTreasury := structure.MustPublicKeyFromBase58(structure.StageGenesisTreasuryPublicKeyBase58)
	if !genesis.HotStuff2Issuance || genesis.GenesisTimestampUnixMilli <= 0 || genesis.InitialSupplyLamports != structure.StageGenesisSupplyLamports || treasury != originalTreasury {
		return nil, 0, fmt.Errorf("%w: stage economics requires isolated HotStuff-2, explicit genesis time, 10-billion SFAST supply and original treasury", ErrInvalidGenesis)
	}
	allocation := func(purpose structure.TreasuryPurpose) uint64 {
		amount := new(big.Int).SetUint64(genesis.InitialSupplyLamports)
		amount.Mul(amount, new(big.Int).SetUint64(purpose.BasisPoints()))
		amount.Div(amount, big.NewInt(10000))
		return amount.Uint64()
	}
	var networkSpent uint64
	for _, validator := range genesis.InitialValidators {
		if validator.StakeLamports > math.MaxUint64-10_000_000 || networkSpent > math.MaxUint64-(validator.StakeLamports+10_000_000) {
			return nil, 0, fmt.Errorf("%w: node bootstrap allocation overflow", ErrInvalidGenesis)
		}
		networkSpent += validator.StakeLamports + 10_000_000
	}
	if networkSpent > allocation(structure.TreasuryNetwork) || remaining > genesis.InitialSupplyLamports || genesis.InitialSupplyLamports-remaining < networkSpent {
		return nil, 0, fmt.Errorf("%w: network bootstrap exceeds its 20 percent budget", ErrInvalidGenesis)
	}
	governanceRent, err := structure.MinimumBalanceForRentExemption(structure.TreasuryGovernanceDataSize)
	if err != nil {
		return nil, 0, err
	}
	budgetRent, err := structure.MinimumBalanceForRentExemption(structure.TreasuryBudgetDataSize)
	if err != nil {
		return nil, 0, err
	}
	treasuryRent, err := structure.MinimumBalanceForRentExemption(0)
	if err != nil {
		return nil, 0, err
	}
	internalFunding := governanceRent + uint64(structure.TreasuryAirdrop)*budgetRent + treasuryRent + genesisBuiltinProgramLamports + structure.StageGenesisBootstrapGasLamports
	existingOperationsSpent := genesis.InitialSupplyLamports - remaining - networkSpent
	if existingOperationsSpent > math.MaxUint64-internalFunding {
		return nil, 0, fmt.Errorf("%w: operations bootstrap overflow", ErrInvalidGenesis)
	}
	operationsSpent := existingOperationsSpent + internalFunding
	if operationsSpent > allocation(structure.TreasuryOperations) {
		return nil, 0, fmt.Errorf("%w: funded wallets and internal rent exceed the 15 percent operations budget", ErrInvalidGenesis)
	}
	governance := treasurybudget.GovernanceState{Version: 1, ChainHash: treasurybudget.ChainHash(genesis.ChainID), PolicyHash: policy.Hash(), Authority: treasury}
	governanceData, err := governance.MarshalBinary()
	if err != nil {
		return nil, 0, err
	}
	accounts = append(accounts, mustAccount(structure.TreasuryGovernanceAccountID, governanceRent, structure.TreasuryBudgetProgramID, false, governanceData))
	for purpose := structure.TreasuryCommunity; purpose <= structure.TreasuryAirdrop; purpose++ {
		spent := uint64(0)
		if purpose == structure.TreasuryNetwork {
			spent = networkSpent
		}
		if purpose == structure.TreasuryOperations {
			spent = operationsSpent
		}
		state := treasurybudget.BudgetState{Version: 1, ChainHash: governance.ChainHash, Policy: policy, Purpose: purpose, GenesisUnixMilli: genesis.GenesisTimestampUnixMilli, LastActionUnixMilli: genesis.GenesisTimestampUnixMilli, Allocation: allocation(purpose), Spent: spent, RentReserve: budgetRent}
		data, err := state.MarshalBinary()
		if err != nil {
			return nil, 0, err
		}
		accounts = append(accounts, mustAccount(structure.TreasuryPurposeAccountID(purpose), state.Allocation-state.Spent+budgetRent, structure.TreasuryBudgetProgramID, false, data))
	}
	accounts = append(accounts, mustAccount(structure.TreasuryBudgetProgramID, genesisBuiltinProgramLamports, structure.DefaultBuiltinProgramIDs.NativeLoader, true, nil))
	return accounts, treasuryRent + structure.StageGenesisBootstrapGasLamports, nil
}
