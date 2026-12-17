package vm

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"os"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/structure"
)

func solidityCreationCode(t *testing.T, name string) []byte {
	t.Helper()
	data, err := os.ReadFile("testdata/solidity.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Contracts map[string]struct {
			EVM struct{ Bytecode struct{ Object string } }
		}
	}
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	code, err := hex.DecodeString(fixture.Contracts[name].EVM.Bytecode.Object)
	if err != nil || len(code) == 0 {
		t.Fatalf("Solidity fixture: %v", err)
	}
	return code
}

func evmABI(signature string, values ...*big.Int) []byte {
	data := append([]byte(nil), crypto.Keccak256([]byte(signature))[:4]...)
	for _, value := range values {
		word := make([]byte, 32)
		value.FillBytes(word)
		data = append(data, word...)
	}
	return data
}

func newEVMTestInvocation(t *testing.T, contract string, args ...*big.Int) Invocation {
	t.Helper()
	var program, loader, caller, storage Address
	program[0], loader[0], caller[0], storage[0] = 11, 12, 13, 14
	code := solidityCreationCode(t, contract)
	for _, arg := range args {
		word := make([]byte, 32)
		arg.FillBytes(word)
		code = append(code, word...)
	}
	data, err := EncodeEVMBytecode(code, caller)
	if err != nil {
		t.Fatal(err)
	}
	rent := structure.DefaultRentConfig
	minimum, err := rent.MinimumBalance(128 * 1024)
	if err != nil {
		t.Fatal(err)
	}
	return Invocation{ChainID: "superfast-evm-unit-test", ProgramID: program, CurrentSlot: 10, BlockHeight: 7, ComputeLimit: MaxComputeUnitLimit,
		ProgramAccount: ProgramAccount{Address: program, Owner: loader, Executable: true, Data: data},
		Accounts: []Account{
			{Address: storage, Owner: program, IsWritable: true, Data: make([]byte, 128*1024), Lamports: minimum},
			{Address: caller, IsSigner: true, IsWritable: true, Lamports: 10_000_000_000},
		},
		Sysvars: Sysvars{Clock: ClockSysvar{Slot: 10, UnixTimestamp: 1800000010}, Rent: RentSysvar{LamportsPerByteYear: rent.LamportsPerByteYear, ExemptionThresholdYears: rent.ExemptionThresholdYears, AccountStorageOverheadSize: rent.AccountStorageOverheadSize}},
	}
}

func runEVMTestInstruction(t *testing.T, invocation *Invocation, instruction structure.EVMInstruction) (Result, error) {
	t.Helper()
	if instruction.GasLimit == 0 {
		instruction.GasLimit = MaxComputeUnitLimit
	}
	data, err := instruction.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	invocation.InstructionData = data
	runtime := NewRuntime(invocation.ProgramAccount.Owner)
	result, err := runtime.Execute(*invocation)
	if err == nil {
		invocation.Accounts = cloneAccounts(result.Accounts)
	}
	return result, err
}

func mustEVMInstruction(t *testing.T, invocation *Invocation, instruction structure.EVMInstruction) Result {
	t.Helper()
	result, err := runEVMTestInstruction(t, invocation, instruction)
	if err != nil {
		t.Fatalf("EVM execution: %v (gas %d)", err, result.UnitsConsumed)
	}
	return result
}

func TestSolidityConstructorStorageABIEventsAndReload(t *testing.T) {
	invocation := newEVMTestInvocation(t, "Counter", big.NewInt(42))
	previous := structure.Hash{0x42}
	invocation.BlockHashes = map[uint64]structure.Hash{6: previous}
	created := mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	if len(created.ReturnData.Data) != 20 || created.UnitsConsumed <= 53000 {
		t.Fatalf("creation result: %+v", created)
	}
	value := mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("value()")})
	if new(big.Int).SetBytes(value.ReturnData.Data).Uint64() != 42 {
		t.Fatal("constructor state was not persisted")
	}
	result := mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("set(uint256)", big.NewInt(99))})
	if len(result.Logs) != 1 || !bytes.Contains([]byte(result.Logs[0]), []byte("evm:")) {
		t.Fatalf("missing Solidity event: %v", result.Logs)
	}
	// A fresh Runtime and Geth StateDB are created on every invocation.
	value = mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("value()")})
	if new(big.Int).SetBytes(value.ReturnData.Data).Uint64() != 99 {
		t.Fatal("SSTORE/SLOAD did not survive reload")
	}
	environment := mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("environment()")}).ReturnData.Data
	if len(environment) != 96 || new(big.Int).SetBytes(environment[:32]).Cmp(EVMChainID(invocation.ChainID, invocation.ProgramID, invocation.Accounts[0].Address)) != 0 || new(big.Int).SetBytes(environment[32:64]).Uint64() != 7 || new(big.Int).SetBytes(environment[64:]).Uint64() != 1800000010 {
		t.Fatalf("incorrect block context: %x", environment)
	}
	previousResult := mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("previousBlockHash()")})
	if !bytes.Equal(previousResult.ReturnData.Data, previous[:]) {
		t.Fatal("BLOCKHASH did not read authenticated block ancestry")
	}
}

func TestSolidityRevertAndOutOfGasRollback(t *testing.T) {
	invocation := newEVMTestInvocation(t, "Counter", big.NewInt(42))
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	before := cloneAccounts(invocation.Accounts)
	result, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("fail(uint256)", big.NewInt(99)), ValueLamports: 5})
	if !errors.Is(err, ErrExecutionFailed) || len(result.Accounts) != 0 || result.UnitsConsumed == 0 {
		t.Fatalf("revert result: %v %+v", err, result)
	}
	if !bytes.Equal(invocation.Accounts[0].Data, before[0].Data) || invocation.Accounts[1].Lamports != before[1].Lamports {
		t.Fatal("revert mutated native state")
	}
	result, err = runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("set(uint256)", big.NewInt(99)), GasLimit: 30000})
	if !errors.Is(err, ErrComputeExceeded) || result.UnitsConsumed != 30000 || len(result.Accounts) != 0 {
		t.Fatalf("gas failure: %v, %+v", err, result)
	}
	if !bytes.Equal(invocation.Accounts[0].Data, before[0].Data) {
		t.Fatal("out of gas mutated storage")
	}
}

func TestSolidityFactoryCreateAndCrossContractCall(t *testing.T) {
	invocation := newEVMTestInvocation(t, "CounterFactory")
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	created := mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("create(uint256)", big.NewInt(7))})
	child := common.BytesToAddress(created.ReturnData.Data)
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("setOn(address,uint256)", new(big.Int).SetBytes(child[:]), big.NewInt(88))})
	result := mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: child, Data: evmABI("value()")})
	if new(big.Int).SetBytes(result.ReturnData.Data).Uint64() != 88 {
		t.Fatal("nested CREATE/CALL did not persist")
	}
}

func TestSolidityNativeValueBackingAndWithdrawal(t *testing.T) {
	invocation := newEVMTestInvocation(t, "Counter", big.NewInt(42))
	originalCaller := invocation.Accounts[1].Lamports
	originalState := invocation.Accounts[0].Lamports
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate, ValueLamports: 1000})
	caller := EVMCallerAddress(invocation.Accounts[1].Address)
	amount := new(big.Int).Mul(big.NewInt(500), big.NewInt(1_000_000_000))
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("pay(address,uint256)", new(big.Int).SetBytes(caller[:]), amount)})
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: 500})
	if invocation.Accounts[1].Lamports != originalCaller-500 || invocation.Accounts[0].Lamports != originalState+500 {
		t.Fatal("native backing conservation failed")
	}
	before := cloneAccounts(invocation.Accounts)
	if _, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: 1}); err == nil {
		t.Fatal("withdrew another account's balance")
	}
	if !bytes.Equal(before[0].Data, invocation.Accounts[0].Data) {
		t.Fatal("invalid withdrawal mutated state")
	}
}

func TestEVMRejectsMissingSignatureWrongOwnerAndRealmReplay(t *testing.T) {
	for _, mutation := range []func(*Invocation){
		func(i *Invocation) { i.Accounts[1].IsSigner = false },
		func(i *Invocation) { i.Accounts[0].IsWritable = false },
		func(i *Invocation) { i.Accounts[0].Owner[0]++ },
		func(i *Invocation) { i.Accounts[1].Address[0]++ },
	} {
		invocation := newEVMTestInvocation(t, "Counter", big.NewInt(1))
		mutation(&invocation)
		if _, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate}); err == nil {
			t.Fatal("accepted unauthorized EVM execution")
		}
	}
	invocation := newEVMTestInvocation(t, "Counter", big.NewInt(1))
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	invocation.ChainID = "another-chain"
	if _, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall}); err == nil {
		t.Fatal("accepted cross-chain EVM state")
	}
}

func TestEVMStateAndReplayAreDeterministic(t *testing.T) {
	first := newEVMTestInvocation(t, "Counter", big.NewInt(42))
	second := newEVMTestInvocation(t, "Counter", big.NewInt(42))
	for _, instruction := range []structure.EVMInstruction{{Operation: structure.EVMOperationCreate}, {Operation: structure.EVMOperationCall, Data: evmABI("set(uint256)", big.NewInt(321))}} {
		left := mustEVMInstruction(t, &first, instruction)
		right := mustEVMInstruction(t, &second, instruction)
		if left.UnitsConsumed != right.UnitsConsumed || !bytes.Equal(left.Accounts[0].Data, right.Accounts[0].Data) {
			t.Fatal("EVM state replay diverged")
		}
	}
}
