package runtime_test

import (
	"encoding/hex"
	"encoding/json"
	"math/big"
	"os"
	"testing"

	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/blockchain"
	"superfast-node/structure"
	ovm "superfast-node/vm"
)

func TestEVMNativeSignedDeploymentConstructorAndCall(t *testing.T) {
	payerPublic, payerPrivate := newSimulationSigner(t)
	programPublic, programPrivate := newSimulationSigner(t)
	statePublic, statePrivate := newSimulationSigner(t)
	payer := structure.SuperfastKeyPair{PublicKey: payerPublic, PrivateKey: payerPrivate}
	program := structure.SuperfastKeyPair{PublicKey: programPublic, PrivateKey: programPrivate}
	state := structure.SuperfastKeyPair{PublicKey: statePublic, PrivateKey: statePrivate}
	fixture, err := os.ReadFile("../vm/testdata/solidity.json")
	if err != nil {
		t.Fatal(err)
	}
	var compiled struct {
		Contracts map[string]struct {
			EVM struct{ Bytecode struct{ Object string } }
		}
	}
	if err := json.Unmarshal(fixture, &compiled); err != nil {
		t.Fatal(err)
	}
	code, err := hex.DecodeString(compiled.Contracts["Counter"].EVM.Bytecode.Object)
	if err != nil {
		t.Fatal(err)
	}
	argument := make([]byte, 32)
	argument[31] = 42
	envelope, err := ovm.EncodeEVMBytecode(append(code, argument...), ovm.Address(payerPublic))
	if err != nil {
		t.Fatal(err)
	}
	blockhash := newTestHash(201)
	accounts := []AddressedAccount{newSimulationAccount(t, payerPublic, 100_000_000_000, DefaultBuiltinProgramIDs.System, false)}
	execute := func(transaction structure.Transaction) structure.TransactionExecutionResult {
		t.Helper()
		result, err := simulateWithVirtualMachine(t, TransactionSimulationInput{ChainID: "superfast-evm-native-test", BlockTimestampUnix: 1800000000, Transaction: transaction, Accounts: accounts, BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 200), CurrentSlot: 200})
		if err != nil || result.Status != TransactionStatusConfirmed {
			t.Fatalf("native EVM transaction: %v, result=%+v", err, result)
		}
		for _, written := range result.WrittenAccounts {
			found := false
			for index := range accounts {
				if accounts[index].Address == written.Address {
					accounts[index] = written
					found = true
					break
				}
			}
			if !found {
				accounts = append(accounts, written)
			}
		}
		return result
	}
	deploy, err := blockchain.NewDeployContractTransaction(payer, program, envelope, 0, blockhash)
	if err != nil {
		t.Fatal(err)
	}
	execute(deploy)
	createState, err := blockchain.NewCreateContractAccountTransaction(payer, state, programPublic, 128*1024, 0, blockhash)
	if err != nil {
		t.Fatal(err)
	}
	execute(createState)
	invoke := func(instruction structure.EVMInstruction) structure.TransactionExecutionResult {
		t.Helper()
		instruction.GasLimit = structure.MaxComputeUnitsPerTransaction
		data, err := instruction.MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		transaction, err := blockchain.NewInvokeContractTransaction(payer, programPublic, []structure.AccountMeta{{PublicKey: statePublic, IsWritable: true}, {PublicKey: payerPublic, IsSigner: true, IsWritable: true}}, data, nil, blockhash)
		if err != nil {
			t.Fatal(err)
		}
		return execute(transaction)
	}
	created := invoke(structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	if created.ReturnData == nil || len(created.ReturnData.Data) != 20 {
		t.Fatal("native receipt lost EVM deployment address")
	}
	called := invoke(structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: crypto.Keccak256([]byte("value()"))[:4]})
	if called.ReturnData == nil || new(big.Int).SetBytes(called.ReturnData.Data).Uint64() != 42 {
		t.Fatal("native receipt lost ABI return value")
	}
}
