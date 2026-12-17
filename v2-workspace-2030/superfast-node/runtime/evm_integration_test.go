package runtime_test

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"os"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"superfast-node/blockchain"
	"superfast-node/structure"
	evm "superfast-node/vm"
)

// Exercise the new standard contracts through signed native transactions too,
// including actual wire decoding, fee charging, and failure receipt semantics.
func TestEVMERC1155SignedNativeWireAndAtomicFailure(t *testing.T) {
	data, err := os.ReadFile("../vm/testdata/evm-integration/artifacts.json")
	if err != nil {
		t.Fatal(err)
	}
	var artifacts struct {
		Contracts map[string]struct {
			ABI json.RawMessage
			EVM struct{ Bytecode struct{ Object string } }
		}
	}
	if err := json.Unmarshal(data, &artifacts); err != nil {
		t.Fatal(err)
	}
	artifact := artifacts.Contracts["MultiToken"]
	parsed, err := abi.JSON(bytes.NewReader(artifact.ABI))
	if err != nil {
		t.Fatal(err)
	}
	code, err := hex.DecodeString(artifact.EVM.Bytecode.Object)
	if err != nil || len(code) == 0 {
		t.Fatal("missing ERC1155 creation code", err)
	}
	key := func() structure.SuperfastKeyPair {
		pub, private := newSimulationSigner(t)
		return structure.SuperfastKeyPair{PublicKey: pub, PrivateKey: private}
	}
	f := &evmRegressionFixture{Payer: key(), Program: key(), State: key(), Blockhash: newTestHash(216), Slot: 200}
	f.Accounts = []AddressedAccount{newSimulationAccount(t, f.Payer.PublicKey, 100_000_000_000, DefaultBuiltinProgramIDs.System, false)}
	envelope, err := evm.EncodeEVMBytecode(code, evm.Address(f.Payer.PublicKey))
	if err != nil {
		t.Fatal(err)
	}
	deploy, err := blockchain.NewDeployContractTransaction(f.Payer, f.Program, envelope, 0, f.Blockhash)
	if err != nil {
		t.Fatal(err)
	}
	f.execute(t, deploy)
	allocate, err := blockchain.NewCreateContractAccountTransaction(f.Payer, f.State, f.Program.PublicKey, 256*1024, 0, f.Blockhash)
	if err != nil {
		t.Fatal(err)
	}
	f.execute(t, allocate)
	transaction := func(operation uint8, calldata []byte) Transaction {
		t.Helper()
		payload, err := (structure.EVMInstruction{Operation: operation, GasLimit: structure.MaxComputeUnitsPerTransaction, Data: calldata}).MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		tx, err := blockchain.NewInvokeContractTransaction(f.Payer, f.Program.PublicKey, []structure.AccountMeta{{PublicKey: f.State.PublicKey, IsWritable: true}, {PublicKey: f.Payer.PublicKey, IsSigner: true, IsWritable: true}}, payload, nil, f.Blockhash)
		if err != nil {
			t.Fatal(err)
		}
		wire, err := tx.MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		decoded, err := structure.UnmarshalTransactionBinary(wire)
		if err != nil {
			t.Fatal(err)
		}
		return decoded
	}
	pack := func(method string, args ...any) []byte {
		t.Helper()
		data, err := parsed.Pack(method, args...)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	f.execute(t, transaction(structure.EVMOperationCreate, nil))
	owner := evm.EVMCallerAddress(evm.Address(f.Payer.PublicKey))
	result := f.execute(t, transaction(structure.EVMOperationCall, pack("mintBatch", owner, []*big.Int{big.NewInt(7), big.NewInt(8)}, []*big.Int{big.NewInt(50), big.NewInt(100)})))
	if len(result.EVMEvents) != 1 || result.EVMEvents[0].Realm != f.State.PublicKey || result.EVMEvents[0].Program != f.Program.PublicKey {
		t.Fatal("native event lost authenticated program/realm")
	}
	stateBefore := findWrittenAccount(t, f.Accounts, f.State.PublicKey)
	payerBefore := findWrittenAccount(t, f.Accounts, f.Payer.PublicKey)
	failed := transaction(structure.EVMOperationCall, pack("safeBatchTransferFrom", owner, common.HexToAddress("0x1234"), []*big.Int{big.NewInt(7), big.NewInt(8)}, []*big.Int{big.NewInt(1), big.NewInt(101)}, []byte{}))
	output, err := simulateWithVirtualMachine(t, f.input(t, failed))
	if err != nil || output.Status != TransactionStatusFailed || output.Error == nil || len(output.EVMEvents) != 0 {
		t.Fatalf("failed batch receipt %v %+v", err, output)
	}
	merged := mergeSimulationAccounts(f.Accounts, output.WrittenAccounts)
	stateAfter := findWrittenAccount(t, merged, f.State.PublicKey)
	payerAfter := findWrittenAccount(t, merged, f.Payer.PublicKey)
	if !bytes.Equal(stateBefore.Data, stateAfter.Data) || stateBefore.Lamports != stateAfter.Lamports || payerAfter.Lamports != payerBefore.Lamports-output.FeeDetails.TotalFee {
		t.Fatal("failed signed batch leaked state or principal beyond its fee")
	}
	forged := failed
	forged.Signatures = append([]structure.Signature(nil), failed.Signatures...)
	forged.Signatures[0][0] ^= 1
	output, err = simulateWithVirtualMachine(t, f.input(t, forged))
	if err != nil || output.Status != TransactionStatusFailed || len(output.WrittenAccounts) != 0 {
		t.Fatal("invalid signature reached EVM or charged fee", err)
	}
	query := f.execute(t, transaction(structure.EVMOperationCall, pack("balanceOf", owner, big.NewInt(7))))
	if query.ReturnData == nil || new(big.Int).SetBytes(query.ReturnData.Data).Int64() != 50 {
		t.Fatal("failed batch affected confirmed balance")
	}
}
