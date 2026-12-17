package runtime_test

import (
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/blockchain"
	"superfast-node/structure"
	evm "superfast-node/vm"
)

func mustEVMStopProgramData(t *testing.T, deployer PublicKey) []byte {
	t.Helper()
	code := []byte{0x60, 0x01, 0x60, 0x0c, 0x60, 0x00, 0x39, 0x60, 0x01, 0x60, 0x00, 0xf3, 0x00}
	data, err := evm.EncodeEVMBytecode(code, evm.Address(deployer))
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func mustEVMRegressionInstructionData(t *testing.T) []byte {
	t.Helper()
	data, err := (structure.EVMInstruction{Operation: structure.EVMOperationCall, GasLimit: 200_000}).MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func mustEVMCounterProgramData(t *testing.T, deployer PublicKey, initial uint64) []byte {
	t.Helper()
	data, err := os.ReadFile("../vm/testdata/solidity.json")
	if err != nil {
		t.Fatal(err)
	}
	var compiled struct {
		Contracts map[string]struct {
			EVM struct{ Bytecode struct{ Object string } }
		}
	}
	if err := json.Unmarshal(data, &compiled); err != nil {
		t.Fatal(err)
	}
	code, err := hex.DecodeString(compiled.Contracts["Counter"].EVM.Bytecode.Object)
	if err != nil {
		t.Fatal(err)
	}
	argument := make([]byte, 32)
	binary.BigEndian.PutUint64(argument[24:], initial)
	envelope, err := evm.EncodeEVMBytecode(append(code, argument...), evm.Address(deployer))
	if err != nil {
		t.Fatal(err)
	}
	return envelope
}

type evmRegressionFixture struct {
	Payer, Program, State structure.SuperfastKeyPair
	Accounts              []AddressedAccount
	Blockhash             Blockhash
	Slot                  uint64
}

func newEVMRegressionFixture(t *testing.T, initial uint64) *evmRegressionFixture {
	t.Helper()
	key := func() structure.SuperfastKeyPair {
		pub, private := newSimulationSigner(t)
		return structure.SuperfastKeyPair{PublicKey: pub, PrivateKey: private}
	}
	f := &evmRegressionFixture{Payer: key(), Program: key(), State: key(), Blockhash: newTestHash(205), Slot: 200}
	f.Accounts = []AddressedAccount{newSimulationAccount(t, f.Payer.PublicKey, 100_000_000_000, DefaultBuiltinProgramIDs.System, false)}
	deploy, err := blockchain.NewDeployContractTransaction(f.Payer, f.Program, mustEVMCounterProgramData(t, f.Payer.PublicKey, initial), 0, f.Blockhash)
	if err != nil {
		t.Fatal(err)
	}
	f.execute(t, deploy)
	allocate, err := blockchain.NewCreateContractAccountTransaction(f.Payer, f.State, f.Program.PublicKey, 128*1024, 0, f.Blockhash)
	if err != nil {
		t.Fatal(err)
	}
	f.execute(t, allocate)
	f.execute(t, f.transaction(t, structure.EVMInstruction{Operation: structure.EVMOperationCreate}))
	return f
}

func (f *evmRegressionFixture) transaction(t *testing.T, instruction structure.EVMInstruction) Transaction {
	t.Helper()
	instruction.GasLimit = 500_000
	data, err := instruction.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	tx, err := blockchain.NewInvokeContractTransaction(f.Payer, f.Program.PublicKey, []structure.AccountMeta{{PublicKey: f.State.PublicKey, IsWritable: true}, {PublicKey: f.Payer.PublicKey, IsSigner: true, IsWritable: true}}, data, nil, f.Blockhash)
	if err != nil {
		t.Fatal(err)
	}
	return tx
}

func (f *evmRegressionFixture) input(t *testing.T, tx Transaction) TransactionSimulationInput {
	t.Helper()
	return TransactionSimulationInput{ChainID: "runtime-evm-regression", BlockTimestampUnix: 1_800_000_000, BlockHeight: 200, Transaction: tx, Accounts: f.Accounts, BlockhashQueue: newSimulationBlockhashQueue(t, f.Blockhash, f.Slot), CurrentSlot: f.Slot}
}

func (f *evmRegressionFixture) execute(t *testing.T, tx Transaction) TransactionExecutionResult {
	t.Helper()
	result, err := simulateWithVirtualMachine(t, f.input(t, tx))
	if err != nil || result.Status != TransactionStatusConfirmed {
		t.Fatalf("native EVM execution failed: %v status=%d error=%v", err, result.Status, result.Error)
	}
	f.Accounts = mergeSimulationAccounts(f.Accounts, result.WrittenAccounts)
	return result
}

func evmRegressionCallData(signature string, value *uint64) []byte {
	data := append([]byte(nil), crypto.Keccak256([]byte(signature))[:4]...)
	if value != nil {
		word := make([]byte, 32)
		binary.BigEndian.PutUint64(word[24:], *value)
		data = append(data, word...)
	}
	return data
}

func assertRemovedAssetTemplateDeploymentRejected(t *testing.T, programData []byte) {
	t.Helper()
	payerPublic, payerPrivate := newSimulationSigner(t)
	programPublic, programPrivate := newSimulationSigner(t)
	payer := structure.SuperfastKeyPair{PublicKey: payerPublic, PrivateKey: payerPrivate}
	program := structure.SuperfastKeyPair{PublicKey: programPublic, PrivateKey: programPrivate}
	blockhash := newTestHash(211)
	tx, err := blockchain.NewDeployContractTransaction(payer, program, programData, 777, blockhash)
	if err != nil {
		t.Fatal(err)
	}
	const balance = uint64(100_000_000_000)
	accounts := []AddressedAccount{newSimulationAccount(t, payerPublic, balance, DefaultBuiltinProgramIDs.System, false)}
	result, err := simulateWithVirtualMachine(t, TransactionSimulationInput{Transaction: tx, Accounts: accounts, BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 211), CurrentSlot: 211})
	if err != nil || result.Status != TransactionStatusFailed || result.Error == nil || !strings.Contains(result.Error.Error(), "only EVM1") {
		t.Fatalf("removed template entered production loader: %v status=%d error=%v", err, result.Status, result.Error)
	}
	if payerAccount := findWrittenAccount(t, result.WrittenAccounts, payerPublic); payerAccount.Lamports != balance-result.FeeDetails.TotalFee {
		t.Fatal("rejected deployment lost principal beyond fee")
	}
	for _, entry := range result.WrittenAccounts {
		if entry.Address == programPublic && (entry.Account.Lamports != 0 || len(entry.Account.Data) != 0 || entry.Account.Executable) {
			t.Fatal("rejected deployment retained program allocation/deposit")
		}
	}
}
