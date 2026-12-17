package runtime_test

import (
	"math/big"
	"math/rand"
	"strings"
	"testing"

	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

// Exercise signed transactions against the actual simulator. Supply is counted
// once per address in arbitrary precision, including totals above uint64.
func TestSupplyRandomizedSystemTransfersAndFailedRollback(t *testing.T) {
	for seed := int64(1); seed <= 12; seed++ {
		rng := rand.New(rand.NewSource(seed))
		keys := make([]PublicKey, 8)
		secrets := make(map[PublicKey][]byte)
		states := make(map[PublicKey]structure.Account)
		for index := range keys {
			key, secret := newSimulationSigner(t)
			keys[index], secrets[key] = key, secret
			account := newSimulationAccount(t, keys[index], 3_000_000_000_000_000_000, DefaultBuiltinProgramIDs.System, false)
			states[account.Address] = account.Account
		}
		program := newSimulationAccount(t, DefaultBuiltinProgramIDs.System, mustMinimumBalance(t, 0), DefaultBuiltinProgramIDs.NativeLoader, true)
		states[program.Address] = program.Account
		expected := sequenceSupplyTotal(states)
		if expected.IsUint64() {
			t.Fatal("fixture must exceed uint64 aggregate supply")
		}
		blockhash := newTestHash(byte(seed))
		for step := 0; step < 96; step++ {
			source, destination := keys[rng.Intn(len(keys))], keys[rng.Intn(len(keys))]
			amount := uint64(rng.Int63n(100_000_000))
			if step%7 == 0 {
				amount = ^uint64(0)
			} // Valid signature, insufficient principal.
			instruction, err := NewTransferInstruction(TransferParams{Lamports: amount})
			data := mustSystemInstructionBytes(t, instruction, err)
			metas := []AccountMeta{{PublicKey: source, IsSigner: true, IsWritable: true}}
			if destination != source {
				metas = append(metas, AccountMeta{PublicKey: destination, IsWritable: step%11 != 0})
			}
			metas = append(metas, AccountMeta{PublicKey: DefaultBuiltinProgramIDs.System})
			tx := signedSimulationTransaction(t, metas, []PublicKey{source, destination}, data, blockhash, map[PublicKey][]byte{source: secrets[source]})
			inputAccounts := make([]AddressedAccount, 0, len(states))
			for address, account := range states {
				inputAccounts = append(inputAccounts, AddressedAccount{Address: address, Account: account})
			}
			beforeSource, beforeDestination := states[source].Lamports, states[destination].Lamports
			result, err := simulateWithDefaultPrograms(t, TransactionSimulationInput{
				Transaction: tx, Accounts: inputAccounts, BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 1), CurrentSlot: 1,
			})
			if err != nil {
				t.Fatalf("seed=%d step=%d: %v", seed, step, err)
			}
			if result.FeeDetails.TotalFee == 0 {
				t.Fatalf("seed=%d step=%d: signed attempt escaped fee", seed, step)
			}
			if result.FeeDetails.TotalFee != result.FeeDetails.BurnedFee+result.FeeDetails.ValidatorFee {
				t.Fatal("fee split changed supply")
			}
			for _, written := range result.WrittenAccounts {
				states[written.Address] = written.Account
			}
			// Validator fees leave this transaction's accounts and are distributed by
			// consensus separately; no transaction program may replace them by minting.
			expected.Sub(expected, new(big.Int).SetUint64(result.FeeDetails.TotalFee))
			if actual := sequenceSupplyTotal(states); actual.Cmp(expected) != 0 {
				t.Fatalf("seed=%d step=%d: supply=%s want=%s, tx status=%v", seed, step, actual, expected, result.Status)
			}
			if result.Status == TransactionStatusFailed {
				if states[source].Lamports != beforeSource-result.FeeDetails.TotalFee {
					t.Fatal("failed instruction did not roll back principal")
				}
				if source != destination && states[destination].Lamports != beforeDestination {
					t.Fatal("failed instruction changed destination")
				}
			}
		}
	}
}

func sequenceSupplyTotal(accounts map[PublicKey]structure.Account) *big.Int {
	total := new(big.Int)
	for _, account := range accounts {
		total.Add(total, new(big.Int).SetUint64(account.Lamports))
	}
	return total
}

type supplyChangingProgram struct {
	id, target structure.PublicKey
	debit      bool
}

func (program supplyChangingProgram) ProgramID() structure.PublicKey { return program.id }
func (program supplyChangingProgram) Execute(context runtimepkg.InstructionContext) error {
	account := context.Accounts[program.target]
	if program.debit {
		account.Lamports--
	} else {
		account.Lamports++
	}
	context.Accounts[program.target] = account
	return nil
}

func TestSupplyRuntimeRejectsUnbalancedProgramWrites(t *testing.T) {
	for _, debit := range []bool{false, true} {
		payer, secret := newSimulationSigner(t)
		target, program := newTestPublicKey(216), newTestPublicKey(217)
		blockhash := newTestHash(218)
		tx := signedSimulationProgramTransaction(t, program,
			[]AccountMeta{{PublicKey: payer, IsSigner: true, IsWritable: true}, {PublicKey: target, IsWritable: true}, {PublicKey: program}},
			[]PublicKey{target}, nil, blockhash, map[PublicKey][]byte{payer: secret})
		input := simulationAccountsWithPrograms(t, payer, 100_000_000, program)
		input = append(input, newSimulationAccount(t, target, 100_000_000, program, false))
		result, err := (runtimepkg.TransactionSimulator{}).Simulate(runtimepkg.TransactionSimulationInput{
			Transaction: tx, Accounts: input, BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 1), CurrentSlot: 1,
			Programs: []runtimepkg.Program{supplyChangingProgram{id: program, target: target, debit: debit}},
		})
		if err != nil {
			t.Fatal(err)
		}
		if result.Status != TransactionStatusFailed || result.Error == nil || !strings.Contains(result.Error.Error(), "lamport conservation") {
			t.Fatalf("debit=%v: unbalanced program committed: status=%v error=%v", debit, result.Status, result.Error)
		}
		if findWrittenAccount(t, result.WrittenAccounts, target).Lamports != 100_000_000 {
			t.Fatal("rejected program changed principal")
		}
		if findWrittenAccount(t, result.WrittenAccounts, payer).Lamports != 100_000_000-result.FeeDetails.TotalFee {
			t.Fatal("rejected program escaped its fee")
		}
	}
}
