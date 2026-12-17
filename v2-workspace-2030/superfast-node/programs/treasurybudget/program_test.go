package treasurybudget_test

import (
	"bytes"
	"math/big"
	"testing"

	"superfast-node/blockchain"
	"superfast-node/programs/treasurybudget"
	"superfast-node/runtime"
	"superfast-node/structure"
)

type budgetFixture struct {
	chainID                          string
	accounts                         map[structure.PublicKey]structure.Account
	authority, one, two, beneficiary structure.SuperfastKeyPair
	genesis                          int64
	queue                            structure.BlockhashQueue
	hash                             structure.Hash
}

func newBudgetFixture(t *testing.T) *budgetFixture {
	t.Helper()
	key := func(seed byte) structure.SuperfastKeyPair {
		k, e := structure.KeyPairFromSeed(bytes.Repeat([]byte{seed}, 32))
		if e != nil {
			t.Fatal(e)
		}
		return k
	}
	f := &budgetFixture{accounts: map[structure.PublicKey]structure.Account{}, authority: key(211), one: key(212), two: key(213), beneficiary: key(214), genesis: 1_800_000_000, hash: structure.Hash{215}, queue: structure.NewBlockhashQueue(200)}
	f.chainID = "budget-offline"
	for _, k := range []structure.SuperfastKeyPair{f.authority, f.one, f.two, f.beneficiary} {
		f.accounts[k.PublicKey] = structure.Account{Lamports: 1_000_000_000, Owner: structure.DefaultBuiltinProgramIDs.System}
	}
	policy := structure.DefaultStageEconomicPolicy()
	g := treasurybudget.GovernanceState{Version: 1, ChainHash: treasurybudget.ChainHash("budget-offline"), PolicyHash: policy.Hash(), Authority: f.authority.PublicKey}
	data, err := g.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	rent, _ := structure.MinimumBalanceForRentExemption(len(data))
	f.accounts[structure.TreasuryGovernanceAccountID] = structure.Account{Lamports: rent, Owner: structure.TreasuryBudgetProgramID, Data: data}
	for _, purpose := range []structure.TreasuryPurpose{structure.TreasuryCommunity, structure.TreasuryTeam, structure.TreasuryFounder} {
		rent, _ := structure.MinimumBalanceForRentExemption(structure.TreasuryBudgetDataSize)
		b := treasurybudget.BudgetState{Version: 1, ChainHash: g.ChainHash, Policy: policy, Purpose: purpose, GenesisUnixMilli: f.genesis * 1000, LastActionUnixMilli: f.genesis * 1000, Allocation: 1_000_000_000, RentReserve: rent}
		data, err := b.MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		f.accounts[structure.TreasuryPurposeAccountID(purpose)] = structure.Account{Lamports: rent + b.Allocation, Owner: structure.TreasuryBudgetProgramID, Data: data}
	}
	if err := f.queue.Add(structure.RecentBlockhashEntry{Blockhash: f.hash, Slot: 1, FeeCalculator: structure.DefaultFeeCalculator()}); err != nil {
		t.Fatal(err)
	}
	return f
}

func (f *budgetFixture) execute(t *testing.T, instruction treasurybudget.Instruction, when int64, signers ...structure.SuperfastKeyPair) structure.TransactionExecutionResult {
	t.Helper()
	data, err := instruction.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	metas := []structure.AccountMeta{{PublicKey: structure.TreasuryGovernanceAccountID, IsWritable: instruction.Type == treasurybudget.ConfigureGovernance}}
	if instruction.Type != treasurybudget.ConfigureGovernance {
		metas = append(metas, structure.AccountMeta{PublicKey: structure.TreasuryPurposeAccountID(instruction.Purpose), IsWritable: true}, structure.AccountMeta{PublicKey: f.beneficiary.PublicKey, IsWritable: true})
	}
	seen := map[structure.PublicKey]bool{}
	for _, m := range metas {
		seen[m.PublicKey] = true
	}
	for _, s := range signers {
		if !seen[s.PublicKey] {
			metas = append(metas, structure.AccountMeta{PublicKey: s.PublicKey, IsSigner: true})
			seen[s.PublicKey] = true
		} else {
			for i := range metas {
				if metas[i].PublicKey == s.PublicKey {
					metas[i].IsSigner = true
				}
			}
		}
	}
	tx, err := blockchain.NewInvokeContractTransaction(f.authority, structure.TreasuryBudgetProgramID, metas, data, signers, f.hash)
	if err != nil {
		t.Fatal(err)
	}
	accounts := make([]structure.AddressedAccount, 0, len(f.accounts))
	for a, v := range f.accounts {
		accounts = append(accounts, structure.AddressedAccount{Address: a, Account: v})
	}
	registry, err := runtime.NewProgramRegistry(treasurybudget.NewProgram())
	if err != nil {
		t.Fatal(err)
	}
	result, err := (runtime.TransactionSimulator{}).Simulate(runtime.TransactionSimulationInput{ChainID: f.chainID, BlockTimestampUnix: when, CurrentSlot: 1, Transaction: tx, Accounts: accounts, BlockhashQueue: f.queue, ProgramRegistry: registry})
	if err != nil {
		t.Fatal(err)
	}
	for _, write := range result.WrittenAccounts {
		f.accounts[write.Address] = write.Account
	}
	return result
}

func requireStatus(t *testing.T, result structure.TransactionExecutionResult, success bool) {
	t.Helper()
	if (result.Status == structure.TransactionStatusConfirmed) != success {
		t.Fatalf("unexpected transaction status=%v error=%v logs=%v", result.Status, result.Error, result.LogMessages)
	}
}
func (f *budgetFixture) configure(t *testing.T) {
	t.Helper()
	requireStatus(t, f.execute(t, treasurybudget.Instruction{Type: treasurybudget.ConfigureGovernance, Threshold: 2, Governors: []structure.PublicKey{f.one.PublicKey, f.two.PublicKey}}, f.genesis), true)
}
func (f *budgetFixture) state(t *testing.T, p structure.TreasuryPurpose) treasurybudget.BudgetState {
	t.Helper()
	s, e := treasurybudget.UnmarshalBudget(f.accounts[structure.TreasuryPurposeAccountID(p)].Data)
	if e != nil {
		t.Fatal(e)
	}
	return s
}

func TestTreasuryBudgetRequiresConfiguredMultisigAndExactNonce(t *testing.T) {
	f := newBudgetFixture(t)
	i := treasurybudget.Instruction{Type: treasurybudget.ReleaseBudget, Purpose: structure.TreasuryCommunity, Amount: 10_000_000}
	before := f.accounts[structure.TreasuryPurposeAccountID(i.Purpose)].Clone()
	requireStatus(t, f.execute(t, i, f.genesis, f.one, f.two), false)
	f.configure(t)
	requireStatus(t, f.execute(t, i, f.genesis, f.one), false)
	if !bytes.Equal(before.Data, f.accounts[structure.TreasuryPurposeAccountID(i.Purpose)].Data) {
		t.Fatal("failed authorization changed purpose budget")
	}
	start := f.accounts[f.beneficiary.PublicKey].Lamports
	requireStatus(t, f.execute(t, i, f.genesis, f.one, f.two), true)
	if f.accounts[f.beneficiary.PublicKey].Lamports != start+i.Amount || f.state(t, i.Purpose).Spent != i.Amount {
		t.Fatal("authorized transfer was not exactly backed")
	}
	requireStatus(t, f.execute(t, i, f.genesis, f.one, f.two), false)
	requireStatus(t, f.execute(t, treasurybudget.Instruction{Type: treasurybudget.ConfigureGovernance, Threshold: 2, Governors: []structure.PublicKey{f.authority.PublicKey, f.two.PublicKey}}, f.genesis), false)
}

func TestTreasuryTeamAndFounderWaitThenVestWithoutDuplicateClaims(t *testing.T) {
	for _, p := range []structure.TreasuryPurpose{structure.TreasuryTeam, structure.TreasuryFounder} {
		t.Run(string(rune('0'+p)), func(t *testing.T) {
			f := newBudgetFixture(t)
			f.configure(t)
			requireStatus(t, f.execute(t, treasurybudget.Instruction{Type: treasurybudget.AssignBeneficiary, Purpose: p, Beneficiary: f.beneficiary.PublicKey}, f.genesis, f.one), false)
			requireStatus(t, f.execute(t, treasurybudget.Instruction{Type: treasurybudget.AssignBeneficiary, Purpose: p, Beneficiary: f.beneficiary.PublicKey}, f.genesis, f.one, f.two), true)
			release := treasurybudget.Instruction{Type: treasurybudget.ReleaseBudget, Purpose: p, Nonce: 1, Amount: 1}
			requireStatus(t, f.execute(t, release, f.genesis, f.one, f.two), false)
			claim := treasurybudget.Instruction{Type: treasurybudget.ClaimVested, Purpose: p, Nonce: 1, Amount: 1}
			cliff := f.genesis + int64(structure.EconomicYearSeconds)
			requireStatus(t, f.execute(t, claim, cliff, f.beneficiary), false)
			mid := cliff + int64(3*structure.EconomicYearSeconds/2)
			claim.Amount = 500_000_001
			requireStatus(t, f.execute(t, claim, mid, f.beneficiary), false)
			claim.Amount = 500_000_000
			requireStatus(t, f.execute(t, claim, mid, f.beneficiary), true)
			requireStatus(t, f.execute(t, claim, mid, f.beneficiary), false)
			claim.Nonce = 2
			claim.Amount = 1
			requireStatus(t, f.execute(t, claim, mid, f.beneficiary), false)
			claim.Amount = 500_000_000
			requireStatus(t, f.execute(t, claim, cliff+int64(3*structure.EconomicYearSeconds), f.beneficiary), true)
			state := f.state(t, p)
			account := f.accounts[structure.TreasuryPurposeAccountID(p)]
			if state.Spent != state.Allocation || account.Lamports != state.RentReserve {
				t.Fatal("vesting entitlement or prepaid rent changed")
			}
		})
	}
}

func TestTreasuryTransferPreservesPrincipalSupplyAndChargesOnlyFee(t *testing.T) {
	f := newBudgetFixture(t)
	f.configure(t)
	sum := func() *big.Int {
		n := new(big.Int)
		for _, a := range f.accounts {
			n.Add(n, new(big.Int).SetUint64(a.Lamports))
		}
		return n
	}
	before := sum()
	r := f.execute(t, treasurybudget.Instruction{Type: treasurybudget.ReleaseBudget, Purpose: structure.TreasuryCommunity, Amount: 1_000_000}, f.genesis, f.one, f.two)
	requireStatus(t, r, true)
	debit := new(big.Int).Sub(before, sum())
	if debit.Cmp(new(big.Int).SetUint64(r.FeeDetails.TotalFee)) != 0 {
		t.Fatalf("treasury movement changed supply outside fee: delta=%s fee=%d", debit, r.FeeDetails.TotalFee)
	}
}

func TestTreasuryBudgetRejectsCrossChainClockRollbackAndOverdraft(t *testing.T) {
	f := newBudgetFixture(t)
	requireStatus(t, f.execute(t, treasurybudget.Instruction{Type: treasurybudget.ConfigureGovernance, Threshold: 1, Governors: []structure.PublicKey{f.one.PublicKey, f.two.PublicKey}}, f.genesis), false)
	f.configure(t)
	p := structure.TreasuryCommunity
	before := f.accounts[structure.TreasuryPurposeAccountID(p)].Clone()
	i := treasurybudget.Instruction{Type: treasurybudget.ReleaseBudget, Purpose: p, Amount: 1}
	f.chainID = "another-chain"
	requireStatus(t, f.execute(t, i, f.genesis, f.one, f.two), false)
	f.chainID = "budget-offline"
	requireStatus(t, f.execute(t, i, f.genesis-1, f.one, f.two), false)
	i.Amount = f.state(t, p).Allocation + 1
	requireStatus(t, f.execute(t, i, f.genesis, f.one, f.two), false)
	if !bytes.Equal(before.Data, f.accounts[structure.TreasuryPurposeAccountID(p)].Data) || before.Lamports != f.accounts[structure.TreasuryPurposeAccountID(p)].Lamports {
		t.Fatal("rejected attack changed locked principal or receipt")
	}
}
