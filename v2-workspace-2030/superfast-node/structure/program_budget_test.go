package structure

import "testing"

func budgetReviewTransaction(program PublicKey, data []byte) Transaction {
	return Transaction{Accounts: []AccountMeta{{PublicKey: newTestPublicKey(220), IsSigner: true, IsWritable: true}, {PublicKey: program}}, Instructions: []CompiledInstruction{{ProgramIDIndex: 1, Data: data}}, RecentBlockhash: newTestHash(221)}
}

func TestContractFeeClassificationUsesProgramAccount(t *testing.T) {
	program := newTestPublicKey(222)
	data, err := (EVMInstruction{Operation: EVMOperationCall, GasLimit: 1_000_000}).MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	for _, malformed := range []bool{false, true} {
		if malformed {
			data[8] = 0xff
		}
		tx := budgetReviewTransaction(program, data)
		legacy := NewProgramBudgetResolver([]AddressedAccount{{Address: program, Account: Account{Executable: true, Data: []byte("OVM1")}}})
		for _, resolver := range []ProgramBudgetResolver{nil, legacy} {
			budget, err := EstimateTransactionComputeBudgetWithProgramResolver(tx, DefaultBuiltinProgramIDs, resolver)
			if err != nil || budget.MaxComputeUnits != DefaultContractCallComputeUnits {
				t.Fatalf("legacy payload reinterpreted: budget=%+v err=%v", budget, err)
			}
		}
		evm := NewProgramBudgetResolver([]AddressedAccount{{Address: program, Account: Account{Executable: true, Data: []byte("EVM1")}}})
		budget, err := EstimateTransactionComputeBudgetWithProgramResolver(tx, DefaultBuiltinProgramIDs, evm)
		if malformed {
			if err == nil {
				t.Fatal("invalid EVM operation accepted")
			}
		} else if err != nil || budget.MaxComputeUnits != 1_000_000 {
			t.Fatalf("EVM gas not prepaid: %+v %v", budget, err)
		}
	}
}

func TestUnknownProgramsReserveCapacityWithoutChangingExecutionFee(t *testing.T) {
	program := newTestPublicKey(224)
	tx := budgetReviewTransaction(program, []byte(EVMInstructionMagic))
	for _, accounts := range [][]AddressedAccount{nil, {{Address: program, Account: Account{Data: []byte("EVM1")}}}} {
		resolver := NewProgramBudgetResolver(accounts)
		units, _, err := EstimateTransactionResourceDemandForAdmission(tx, DefaultBuiltinProgramIDs, resolver)
		if err != nil || units != MaxComputeUnitsPerTransaction {
			t.Fatalf("unresolved program not reserved: %d %v", units, err)
		}
		budget, err := EstimateTransactionComputeBudgetWithProgramResolver(tx, DefaultBuiltinProgramIDs, resolver)
		if err != nil || budget.MaxComputeUnits != DefaultContractCallComputeUnits {
			t.Fatalf("admission altered unknown execution fee: %+v %v", budget, err)
		}
	}
}

func TestAdmissionReservesForSameBlockProgramUpgrade(t *testing.T) {
	program := newTestPublicKey(226)
	accounts := []AddressedAccount{{Address: program, Account: Account{Executable: true, Data: []byte("OVM1")}}}
	upgrade := Transaction{Accounts: []AccountMeta{{PublicKey: newTestPublicKey(227), IsSigner: true, IsWritable: true}, {PublicKey: program, IsWritable: true}, {PublicKey: DefaultBuiltinProgramIDs.BPFLoader}}, Instructions: []CompiledInstruction{{ProgramIDIndex: 2, AccountIndexes: []uint8{1}, Data: []byte{3, 0, 0, 0}}}, RecentBlockhash: newTestHash(228)}
	call := budgetReviewTransaction(program, []byte("app data"))
	resolver := NewAdmissionProgramBudgetResolver(accounts, []Transaction{upgrade, call}, DefaultBuiltinProgramIDs)
	units, _, err := EstimateTransactionResourceDemandForAdmission(call, DefaultBuiltinProgramIDs, resolver)
	if err != nil || units != MaxComputeUnitsPerTransaction {
		t.Fatalf("same-block code update was underestimated: %d %v", units, err)
	}
}
