package runtime_test

import (
	"reflect"
	"strings"
	"superfast-node/structure"
	"testing"

	ovm "superfast-node/vm"
)

func TestTransactionSimulatorPreservesVMLogsAndReturnData(t *testing.T) {
	f := newEVMRegressionFixture(t, 42)
	next := uint64(43)
	tx := f.transaction(t, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmRegressionCallData("set(uint256)", &next)})
	query := f.transaction(t, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmRegressionCallData("value()", nil)})
	tx.Instructions = append(tx.Instructions, query.Instructions[0])
	signed, err := tx.Sign(map[PublicKey][]byte{f.Payer.PublicKey: f.Payer.PrivateKey})
	if err != nil {
		t.Fatal(err)
	}
	result := f.execute(t, signed)
	emitted := false
	for _, entry := range result.LogMessages {
		if strings.HasPrefix(entry, "evm:") && strings.Contains(entry, "topics") {
			emitted = true
		}
	}
	if !emitted {
		t.Fatalf("Solidity Changed event missing: %v", result.LogMessages)
	}
	expected := make([]byte, 32)
	expected[31] = 43
	if result.ReturnData == nil || result.ReturnData.ProgramID != f.Program.PublicKey || !reflect.DeepEqual(result.ReturnData.Data, expected) {
		t.Fatalf("Solidity ABI return not preserved: %+v", result.ReturnData)
	}
}

func containsString(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func TestTransactionSimulatorRejectsVirtualMachineProgramByDefault(t *testing.T) {
	payerKey, payerPrivateKey := newSimulationSigner(t)
	dataKey := newTestPublicKey(151)
	programKey := newTestPublicKey(152)
	blockhash := newTestHash(153)
	instructionData := mustEVMRegressionInstructionData(t)
	programData := mustEVMStopProgramData(t, payerKey)
	payerLamports := mustMinimumBalance(t, 0) + LamportsPerSignature + 100
	dataLamports := mustMinimumBalance(t, len(instructionData))
	programLamports := mustMinimumBalance(t, len(programData))
	transaction := signedSimulationProgramTransaction(t, programKey, []AccountMeta{
		{PublicKey: payerKey, IsSigner: true, IsWritable: true},
		{PublicKey: dataKey, IsSigner: false, IsWritable: true},
		{PublicKey: programKey, IsSigner: false, IsWritable: false},
	}, []PublicKey{dataKey}, instructionData, blockhash, map[PublicKey][]byte{
		payerKey: payerPrivateKey,
	})

	result, err := simulateWithDefaultPrograms(t, TransactionSimulationInput{
		Transaction: transaction,
		Accounts: []AddressedAccount{
			newSimulationAccount(t, payerKey, payerLamports, DefaultBuiltinProgramIDs.System, false),
			newSimulationDataAccount(t, dataKey, dataLamports, programKey, false, nil),
			newSimulationDataAccount(t, programKey, programLamports, DefaultBuiltinProgramIDs.BPFLoader, true, programData),
		},
		BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 80),
		CurrentSlot:    80,
	})
	if err != nil {
		t.Fatalf("Simulate() error = %v", err)
	}
	if result.Status != TransactionStatusFailed {
		t.Fatalf("Status = %d, want failed", result.Status)
	}
	writtenDataAccount := findWrittenAccount(t, result.WrittenAccounts, dataKey)
	if len(writtenDataAccount.Data) != 0 {
		t.Fatalf("data account mutated to %q", string(writtenDataAccount.Data))
	}
}

func TestTransactionSimulatorRejectsVMReadonlyWrite(t *testing.T) {
	f := newEVMRegressionFixture(t, 42)
	next := uint64(99)
	tx := f.transaction(t, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmRegressionCallData("set(uint256)", &next)})
	for index, meta := range tx.Accounts {
		if meta.PublicKey == f.State.PublicKey {
			tx.Accounts[index].IsWritable = false
		}
	}
	signed, err := tx.Sign(map[PublicKey][]byte{f.Payer.PublicKey: f.Payer.PrivateKey})
	if err != nil {
		t.Fatal(err)
	}
	before := findWrittenAccount(t, f.Accounts, f.State.PublicKey)
	result, err := simulateWithVirtualMachine(t, f.input(t, signed))
	if err != nil || result.Status != TransactionStatusFailed || result.Error == nil || !strings.Contains(strings.ToLower(result.Error.Error()), "read") {
		t.Fatalf("EVM readonly write not rejected for permission: %v status=%d error=%v", err, result.Status, result.Error)
	}
	after := findWrittenAccount(t, mergeSimulationAccounts(f.Accounts, result.WrittenAccounts), f.State.PublicKey)
	if !reflect.DeepEqual(before, after) {
		t.Fatal("readonly EVM state changed")
	}
}

func TestTransactionSimulatorRejectsVMFallbackNonExecutableProgram(t *testing.T) {
	payerKey, payerPrivateKey := newSimulationSigner(t)
	dataKey := newTestPublicKey(157)
	programKey := newTestPublicKey(158)
	blockhash := newTestHash(159)
	programData := mustEVMStopProgramData(t, payerKey)
	transaction := signedSimulationProgramTransaction(t, programKey, []AccountMeta{
		{PublicKey: payerKey, IsSigner: true, IsWritable: true},
		{PublicKey: dataKey, IsSigner: false, IsWritable: true},
		{PublicKey: programKey, IsSigner: false, IsWritable: false},
	}, []PublicKey{dataKey}, mustEVMRegressionInstructionData(t), blockhash, map[PublicKey][]byte{
		payerKey: payerPrivateKey,
	})

	result, err := simulateWithVirtualMachine(t, TransactionSimulationInput{
		Transaction: transaction,
		Accounts: []AddressedAccount{
			newSimulationAccount(t, payerKey, mustMinimumBalance(t, 0)+LamportsPerSignature+100, DefaultBuiltinProgramIDs.System, false),
			newSimulationDataAccount(t, dataKey, mustMinimumBalance(t, 16), programKey, false, nil),
			newSimulationDataAccount(t, programKey, mustMinimumBalance(t, len(programData)), DefaultBuiltinProgramIDs.BPFLoader, false, programData),
		},
		BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 82),
		CurrentSlot:    82,
	})
	if err != nil {
		t.Fatalf("Simulate() error = %v", err)
	}
	if result.Status != TransactionStatusFailed {
		t.Fatalf("Status = %d, want failed", result.Status)
	}
	if result.Error == nil || !strings.Contains(result.Error.Error(), "not executable") {
		t.Fatalf("Error = %v, want not executable", result.Error)
	}
	writtenDataAccount := findWrittenAccount(t, result.WrittenAccounts, dataKey)
	if len(writtenDataAccount.Data) != 0 {
		t.Fatalf("data account mutated to %q", string(writtenDataAccount.Data))
	}
}

func TestTransactionSimulatorRejectsVMFallbackWrongOwner(t *testing.T) {
	payerKey, payerPrivateKey := newSimulationSigner(t)
	dataKey := newTestPublicKey(160)
	programKey := newTestPublicKey(161)
	blockhash := newTestHash(162)
	programData := mustEVMStopProgramData(t, payerKey)
	transaction := signedSimulationProgramTransaction(t, programKey, []AccountMeta{
		{PublicKey: payerKey, IsSigner: true, IsWritable: true},
		{PublicKey: dataKey, IsSigner: false, IsWritable: true},
		{PublicKey: programKey, IsSigner: false, IsWritable: false},
	}, []PublicKey{dataKey}, mustEVMRegressionInstructionData(t), blockhash, map[PublicKey][]byte{
		payerKey: payerPrivateKey,
	})

	result, err := simulateWithVirtualMachine(t, TransactionSimulationInput{
		Transaction: transaction,
		Accounts: []AddressedAccount{
			newSimulationAccount(t, payerKey, mustMinimumBalance(t, 0)+LamportsPerSignature+100, DefaultBuiltinProgramIDs.System, false),
			newSimulationDataAccount(t, dataKey, mustMinimumBalance(t, 16), programKey, false, nil),
			newSimulationDataAccount(t, programKey, mustMinimumBalance(t, len(programData)), DefaultBuiltinProgramIDs.System, true, programData),
		},
		BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 83),
		CurrentSlot:    83,
	})
	if err != nil {
		t.Fatalf("Simulate() error = %v", err)
	}
	if result.Status != TransactionStatusFailed {
		t.Fatalf("Status = %d, want failed", result.Status)
	}
	if result.Error == nil || !strings.Contains(result.Error.Error(), "owner is not bpf loader") {
		t.Fatalf("Error = %v, want owner rejection", result.Error)
	}
	writtenDataAccount := findWrittenAccount(t, result.WrittenAccounts, dataKey)
	if len(writtenDataAccount.Data) != 0 {
		t.Fatalf("data account mutated to %q", string(writtenDataAccount.Data))
	}
}

func mustVMProgramData(t *testing.T, code []byte) []byte {
	t.Helper()

	encoded, err := ovm.EncodeBytecode(code)
	if err != nil {
		t.Fatalf("EncodeBytecode() error = %v", err)
	}
	return encoded
}

func newSimulationDataAccount(t *testing.T, address PublicKey, lamports uint64, owner PublicKey, executable bool, data []byte) AddressedAccount {
	t.Helper()

	account, err := NewAccount(lamports, data, owner, executable, 0)
	if err != nil {
		t.Fatalf("NewAccount() error = %v", err)
	}
	return AddressedAccount{Address: address, Account: account}
}
