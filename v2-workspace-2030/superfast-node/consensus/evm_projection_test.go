package consensus

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"github.com/ethereum/go-ethereum/crypto"
	"math/big"
	"os"
	vmprogram "superfast-node/programs/vm"
	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
	"superfast-node/vm"
	"testing"
)

func TestProjectedEVMCallsMatchFullStateExecutionAndRevert(t *testing.T) {
	input := throughputInput(t, 1, 64, false)
	payer, program, realm := throughputKey(t, 0), throughputKey(t, 1), throughputKey(t, 2)
	fixture, err := os.ReadFile("../vm/testdata/solidity.json")
	if err != nil {
		t.Fatal(err)
	}
	var compiled struct {
		Contracts map[string]struct {
			EVM struct{ Bytecode struct{ Object string } }
		}
	}
	if err = json.Unmarshal(fixture, &compiled); err != nil {
		t.Fatal(err)
	}
	code, err := hex.DecodeString(compiled.Contracts["Counter"].EVM.Bytecode.Object)
	if err != nil {
		t.Fatal(err)
	}
	code = append(code, make([]byte, 32)...)
	envelope, err := vm.EncodeEVMBytecode(code, vm.Address(payer.PublicKey))
	if err != nil {
		t.Fatal(err)
	}
	minimum, err := structure.DefaultRentConfig.MinimumBalance(128 * 1024)
	if err != nil {
		t.Fatal(err)
	}
	rent := structure.DefaultRentConfig
	initial, err := (structure.EVMInstruction{Operation: structure.EVMOperationCreate, GasLimit: 1_400_000}).MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	created, err := vm.NewRuntime(vm.Address(structure.DefaultBuiltinProgramIDs.BPFLoader)).Execute(vm.Invocation{ChainID: input.ChainID, ProgramID: vm.Address(program.PublicKey), SystemProgramID: vm.Address(structure.DefaultBuiltinProgramIDs.System), ProgramAccount: vm.ProgramAccount{Address: vm.Address(program.PublicKey), Owner: vm.Address(structure.DefaultBuiltinProgramIDs.BPFLoader), Executable: true, Data: envelope}, Accounts: []vm.Account{{Address: vm.Address(realm.PublicKey), Owner: vm.Address(program.PublicKey), IsWritable: true, Data: make([]byte, 128*1024), Lamports: minimum}, {Address: vm.Address(payer.PublicKey), Owner: vm.Address(structure.DefaultBuiltinProgramIDs.System), IsSigner: true, IsWritable: true, Lamports: 10_000_000_000}}, InstructionData: initial, ComputeLimit: 1_400_000, CurrentSlot: 10, BlockHeight: 7, Sysvars: vm.Sysvars{Clock: vm.ClockSysvar{Slot: 10, UnixTimestamp: 1_800_000_000}, Rent: vm.RentSysvar{LamportsPerByteYear: rent.LamportsPerByteYear, ExemptionThresholdYears: rent.ExemptionThresholdYears, AccountStorageOverheadSize: rent.AccountStorageOverheadSize}}})
	if err != nil {
		t.Fatal(err)
	}
	input.State.Accounts[0].Account.Lamports = 10_000_000_000
	input.State.Accounts[1].Account = structure.Account{Owner: structure.DefaultBuiltinProgramIDs.BPFLoader, Executable: true, Data: envelope, Lamports: minimum}
	input.State.Accounts[2].Account = structure.Account{Owner: program.PublicKey, Data: created.Accounts[0].Data, Lamports: minimum}
	executor := input.Executor.(runtimepkg.FixedExecutor)
	fallback := vmprogram.NewProgram(structure.DefaultBuiltinProgramIDs.BPFLoader, vm.NewRuntime(vm.Address(structure.DefaultBuiltinProgramIDs.BPFLoader)))
	if err = executor.SetFallbackProgramHandler(fallback.Execute); err != nil {
		t.Fatal(err)
	}
	input.Executor = executor
	hash := input.Transactions[0].RecentBlockhash
	input.Transactions = nil
	for i := 0; i < 16; i++ {
		data := append([]byte(nil), crypto.Keccak256([]byte("set(uint256)"))[:4]...)
		data = append(data, new(big.Int).SetInt64(int64(i+1)).FillBytes(make([]byte, 32))...)
		if i == 7 {
			data = []byte{0xde, 0xad, 0xbe, 0xef}
		}
		instruction, e := (structure.EVMInstruction{Operation: structure.EVMOperationCall, GasLimit: 120000, Data: data}).MarshalBinary()
		if e != nil {
			t.Fatal(e)
		}
		tx := structure.Transaction{RecentBlockhash: hash, Accounts: []structure.AccountMeta{{PublicKey: payer.PublicKey, IsSigner: true, IsWritable: true}, {PublicKey: realm.PublicKey, IsWritable: true}, {PublicKey: program.PublicKey}}, Instructions: []structure.CompiledInstruction{{ProgramIDIndex: 2, AccountIndexes: []uint8{1, 0}, Data: instruction}}}
		tx, e = tx.Sign(map[structure.PublicKey][]byte{payer.PublicKey: payer.PrivateKey})
		if e != nil {
			t.Fatal(e)
		}
		input.Transactions = append(input.Transactions, tx)
	}
	input.BlockHeight = 7
	input.BlockTimestampUnix = 1_800_000_000
	input.MaxIncludedCount = len(input.Transactions)
	input.RejectFailed = false
	input.StrictValidatorRegistration = true
	reference := input.State.clone()
	before, _ := input.State.RootHash()
	processed := map[string]struct{}{}
	receipts := make([]structure.Hash, 0, len(input.Transactions))
	for i, tx := range input.Transactions {
		result, e := executor.ExecuteTransaction(context.Background(), runtimepkg.TransactionRequest{ChainID: input.ChainID, Slot: input.Slot, Mode: input.ExecutionMode, Simulation: runtimepkg.TransactionSimulationInput{Transaction: tx, Accounts: reference.Accounts, BlockhashQueue: input.BlockhashQueue, ProcessedTxIDs: processed, StrictValidatorRegistration: true, BlockHeight: 7, BlockTimestampUnix: input.BlockTimestampUnix}})
		if e != nil {
			t.Fatal(e)
		}
		if (i == 7) != (result.Execution.Status == structure.TransactionStatusFailed) {
			t.Fatalf("unexpected EVM status at %d: %v", i, result.Execution.Error)
		}
		// Production omits failed candidates entirely. Their local runtime fee
		// debit must not be applied to a block that does not contain the call.
		if i == 7 {
			continue
		}
		id, _ := tx.TxIDString()
		processed[id] = struct{}{}
		reference = reference.applyWrites(result.Execution.WrittenAccounts)
		receiptHash, e := structure.NewExecutionReceipt(id, input.ChainID, result.Execution).Hash()
		if e != nil {
			t.Fatal(e)
		}
		receipts = append(receipts, receiptHash)
	}
	index, err := indexExecutionAccounts(input.State)
	if err != nil {
		t.Fatal(err)
	}
	if len(transferExecutionAccounts(input.Transactions[0], input.State, index)) != 3 {
		t.Fatal("EVM did not use declared account projection")
	}
	output, err := executeTransactionsParallel(context.Background(), input)
	if err != nil {
		t.Fatal(err)
	}
	if len(output.RejectedTransactions) != 1 || len(output.Outcomes) != 15 {
		t.Fatal("failed EVM candidate was not omitted")
	}
	got, _ := output.State.RootHash()
	want, _ := reference.RootHash()
	if got != want {
		t.Fatal("projected EVM state differs from full-state sequential runtime")
	}
	for i, receipt := range output.Outcomes {
		h, e := receipt.Receipt.Hash()
		if e != nil || h != receipts[i] {
			t.Fatalf("EVM canonical receipt mismatch %d %v", i, e)
		}
	}
	unchanged, _ := input.State.RootHash()
	if unchanged != before {
		t.Fatal("EVM projection mutated parent snapshot")
	}
}
