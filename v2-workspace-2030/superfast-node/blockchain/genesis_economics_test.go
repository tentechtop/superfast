package blockchain

import (
	"math/big"
	"testing"

	"superfast-node/programs/treasurybudget"
	"superfast-node/structure"
)

func economicGenesisForTest() GenesisConfig {
	policy := structure.DefaultStageEconomicPolicy()
	return GenesisConfig{ChainID: "superfast-economic-genesis-offline", InitialSupplyLamports: structure.StageGenesisSupplyLamports, HotStuff2Issuance: true, EconomicPolicy: &policy, GenesisTimestampUnixMilli: 1_800_000_000_123, FundedAccounts: []GenesisAccount{{Address: structure.PublicKey{241}, Lamports: 100_000_000}}}
}

func TestStageGenesisPurposeBudgetsAreFundedLockedAndConserveSupply(t *testing.T) {
	genesis := economicGenesisForTest()
	state, head, err := BuildGenesisState(genesis)
	if err != nil {
		t.Fatal(err)
	}
	total := new(big.Int)
	found := map[structure.PublicKey]structure.Account{}
	for _, entry := range state.Accounts {
		if _, exists := found[entry.Address]; exists {
			t.Fatal("duplicate genesis account")
		}
		found[entry.Address] = entry.Account
		total.Add(total, new(big.Int).SetUint64(entry.Account.Lamports))
	}
	if total.Cmp(new(big.Int).SetUint64(structure.StageGenesisSupplyLamports)) != 0 {
		t.Fatalf("genesis supply changed: %s", total)
	}
	governance, err := treasurybudget.UnmarshalGovernance(found[structure.TreasuryGovernanceAccountID].Data)
	if err != nil {
		t.Fatal(err)
	}
	if governance.Authority != structure.MustPublicKeyFromBase58("9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP") || len(governance.Governors) != 0 || governance.Threshold != 0 {
		t.Fatal("governance was assigned to an invented beneficiary")
	}
	var allocated uint64
	for purpose := structure.TreasuryCommunity; purpose <= structure.TreasuryAirdrop; purpose++ {
		account := found[structure.TreasuryPurposeAccountID(purpose)]
		budget, err := treasurybudget.UnmarshalBudget(account.Data)
		if err != nil {
			t.Fatal(err)
		}
		expected := new(big.Int).Mul(new(big.Int).SetUint64(structure.StageGenesisSupplyLamports), new(big.Int).SetUint64(purpose.BasisPoints()))
		expected.Div(expected, big.NewInt(10000))
		if budget.Allocation != expected.Uint64() || account.Lamports != budget.Allocation-budget.Spent+budget.RentReserve || account.Owner != structure.TreasuryBudgetProgramID || account.Executable || !budget.Beneficiary.IsZero() {
			t.Fatalf("purpose %d is not exactly funded and locked", purpose)
		}
		if purpose != structure.TreasuryOperations && budget.Spent != 0 {
			t.Fatal("non-operations budget was consumed without node bootstrap")
		}
		allocated += budget.Allocation
	}
	if allocated != structure.StageGenesisSupplyLamports {
		t.Fatal("purpose allocation does not sum to the initial supply")
	}
	_, secondHead, err := BuildGenesisState(genesis)
	if err != nil || secondHead.StateRoot != head.StateRoot {
		t.Fatal("economic genesis is nondeterministic")
	}
	changed := genesis
	changed.GenesisTimestampUnixMilli++
	_, changedHead, err := BuildGenesisState(changed)
	if err != nil || changedHead.StateRoot == head.StateRoot {
		t.Fatal("vesting genesis clock is not bound to genesis identity")
	}
}

func TestStageGenesisRejectsOverspendingReplacementTreasuryAndReservedRoles(t *testing.T) {
	for _, mutate := range []func(*GenesisConfig){
		func(g *GenesisConfig) { g.InitialSupplyLamports-- },
		func(g *GenesisConfig) { g.TreasuryAddress = structure.PublicKey{242} },
		func(g *GenesisConfig) { g.GenesisTimestampUnixMilli = 0 },
		func(g *GenesisConfig) { g.FundedAccounts[0].Lamports = 2_000_000_000_000_000_000 },
		func(g *GenesisConfig) {
			g.FundedAccounts[0].Address = structure.TreasuryPurposeAccountID(structure.TreasuryCommunity)
		},
		func(g *GenesisConfig) { g.HotStuff2Issuance = false },
	} {
		genesis := economicGenesisForTest()
		mutate(&genesis)
		if _, _, err := BuildGenesisState(genesis); err == nil {
			t.Fatal("invalid economic genesis was accepted")
		}
	}
}

func TestStageGenesisNodeBootstrapDebitsNetworkBudget(t *testing.T) {
	genesis := economicGenesisForTest()
	genesis.InitialValidators = testGenesis(t).InitialValidators
	state, _, err := BuildGenesisState(genesis)
	if err != nil {
		t.Fatal(err)
	}
	var network treasurybudget.BudgetState
	for _, entry := range state.Accounts {
		if entry.Address == structure.TreasuryPurposeAccountID(structure.TreasuryNetwork) {
			network, err = treasurybudget.UnmarshalBudget(entry.Account.Data)
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	if network.Spent != genesis.InitialValidators[0].StakeLamports+10_000_000 {
		t.Fatal("bootstrap stake was taken from the wrong purpose allocation")
	}
	genesis.InitialValidators[0].StakeLamports = 2_000_000_000_000_000_000
	if _, _, err := BuildGenesisState(genesis); err == nil {
		t.Fatal("bootstrap stake exceeded its dedicated network budget")
	}
}

func TestStageGenesisColdStartHasBudgetedGovernanceGas(t *testing.T) {
	genesis := economicGenesisForTest()
	genesis.FundedAccounts = nil
	state, _, err := BuildGenesisState(genesis)
	if err != nil {
		t.Fatal(err)
	}
	treasury := structure.MustPublicKeyFromBase58(structure.StageGenesisTreasuryPublicKeyBase58)
	rent, err := structure.MinimumBalanceForRentExemption(0)
	if err != nil {
		t.Fatal(err)
	}
	total := new(big.Int)
	var gas uint64
	var operations treasurybudget.BudgetState
	for _, entry := range state.Accounts {
		total.Add(total, new(big.Int).SetUint64(entry.Account.Lamports))
		if entry.Address == treasury {
			if entry.Account.Owner != structure.DefaultBuiltinProgramIDs.System || entry.Account.Executable {
				t.Fatal("bootstrap fee payer is not the existing treasury system account")
			}
			gas = entry.Account.Lamports - rent
		}
		if entry.Address == structure.TreasuryPurposeAccountID(structure.TreasuryOperations) {
			operations, err = treasurybudget.UnmarshalBudget(entry.Account.Data)
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	if gas != structure.StageGenesisBootstrapGasLamports || operations.Spent < gas {
		t.Fatal("cold-start governance gas is unavailable or not charged to operations")
	}
	if total.Cmp(new(big.Int).SetUint64(structure.StageGenesisSupplyLamports)) != 0 {
		t.Fatal("bootstrap gas minted extra native supply")
	}
	genesis.FundedAccounts = []GenesisAccount{{Address: structure.PublicKey{241}, Lamports: 100_000_000}}
	funded, _, err := BuildGenesisState(genesis)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range funded.Accounts {
		if entry.Address == structure.TreasuryPurposeAccountID(structure.TreasuryOperations) {
			updated, err := treasurybudget.UnmarshalBudget(entry.Account.Data)
			if err != nil || updated.Spent != operations.Spent+100_000_000 {
				t.Fatal("additional funded wallets must be charged separately from bootstrap gas")
			}
		}
	}
}
