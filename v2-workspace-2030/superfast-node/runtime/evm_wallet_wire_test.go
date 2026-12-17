package runtime_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"os"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"superfast-node/contracts/templates"
	"superfast-node/structure"
	evm "superfast-node/vm"
)

// The wallet generated this public fixture using synthetic identities. It contains
// signed wire transactions and public keys only, and never loads wallet secrets.
func TestWalletSolidityNativeWireExecutesWithoutTranslation(t *testing.T) {
	data, err := os.ReadFile("testdata/evm-wallet-wire.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Schema                string `json:"schema"`
		ManifestHash          string `json:"manifest_source_sha256"`
		Blockhash             string `json:"recent_blockhash"`
		Slot                  uint64 `json:"slot"`
		Payer, Program, State string
		Expected              struct {
			Owner                        string `json:"owner_evm"`
			Factory, Child, Name, Symbol string
			Document                     string `json:"document_hash"`
			Identity                     string `json:"identity_hash"`
			Supply                       string `json:"total_supply"`
			TokenID                      string `json:"owner_token_id"`
			URI                          string `json:"uri"`
		} `json:"expected"`
		Steps []struct {
			Stage string `json:"stage"`
			Wire  string `json:"wire_base64"`
		} `json:"steps"`
	}
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	if fixture.Schema != "superfast.wallet.native-evm-wire.v1" || len(fixture.Steps) != 4 {
		t.Fatal("unexpected wallet fixture schema")
	}
	digest := sha256.Sum256(templates.JSON())
	if fixture.ManifestHash != hex.EncodeToString(digest[:]) {
		t.Fatal("wallet fixture uses different pinned Solidity artifacts; regenerate both deliberately")
	}
	parseKey := func(value string) PublicKey {
		t.Helper()
		key, err := structure.PublicKeyFromBase58(value)
		if err != nil {
			t.Fatal(err)
		}
		return key
	}
	payer, program, state := parseKey(fixture.Payer), parseKey(fixture.Program), parseKey(fixture.State)
	blockhash, err := structure.HashFromBase58(fixture.Blockhash)
	if err != nil {
		t.Fatal(err)
	}
	if blockhash != newTestHash(3) {
		t.Fatal("unexpected synthetic recent hash")
	}
	if evm.EVMCallerAddress(evm.Address(payer)) != common.HexToAddress(fixture.Expected.Owner) {
		t.Fatal("wallet native-to-EVM caller mapping differs")
	}
	const initial uint64 = 1_000_000_000_000
	accounts := []AddressedAccount{newSimulationAccount(t, payer, initial, DefaultBuiltinProgramIDs.System, false)}
	var paidFees uint64
	for index, step := range fixture.Steps {
		wire, err := base64.StdEncoding.DecodeString(step.Wire)
		if err != nil {
			t.Fatal(err)
		}
		tx, err := structure.UnmarshalTransactionBinary(wire)
		if err != nil {
			t.Fatalf("%s native wire decoding: %v", step.Stage, err)
		}
		encoded, err := tx.MarshalBinary()
		if err != nil || !bytes.Equal(encoded, wire) {
			t.Fatalf("%s native wire did not round-trip exactly: %v", step.Stage, err)
		}
		if valid, err := tx.HasValidSignatures(); err != nil || !valid {
			t.Fatalf("%s wallet Ed25519 signature invalid: %v", step.Stage, err)
		}
		if tx.RecentBlockhash != blockhash {
			t.Fatal("wire recent blockhash mismatch")
		}
		input := TransactionSimulationInput{ChainID: "superfast-wallet-wire-offline-v1", BlockHeight: fixture.Slot, BlockTimestampUnix: 1_800_000_000, CurrentSlot: fixture.Slot, Transaction: tx, Accounts: accounts, BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, fixture.Slot)}
		if index == 0 {
			bad := tx.Clone()
			bad.Signatures[0][0] ^= 1
			badInput := input
			badInput.Transaction = bad
			result, err := simulateWithVirtualMachine(t, badInput)
			if err != nil || result.Status != TransactionStatusFailed || len(result.WrittenAccounts) != 0 {
				t.Fatalf("forged bootstrap was not rejected before writing: %v %+v", err, result)
			}
		}
		result, err := simulateWithVirtualMachine(t, input)
		if err != nil || result.Status != TransactionStatusConfirmed {
			t.Fatalf("wallet stage %s failed: %v, status=%d error=%v gas=%d", step.Stage, err, result.Status, result.Error, result.ComputeUnitsConsumed)
		}
		paidFees += result.FeeDetails.TotalFee
		accounts = mergeSimulationAccounts(accounts, result.WrittenAccounts)
		total := new(big.Int)
		for _, account := range accounts {
			total.Add(total, new(big.Int).SetUint64(account.Account.Lamports))
		}
		if total.Cmp(new(big.Int).SetUint64(initial-paidFees)) != 0 {
			t.Fatalf("wallet stage %s did not conserve native principal less explicit fees", step.Stage)
		}
		if step.Stage == "initialize" && (result.ReturnData == nil || !bytes.Equal(result.ReturnData.Data, common.FromHex(fixture.Expected.Factory))) {
			t.Fatal("wallet predicted Factory address differs from real CREATE receipt")
		}
		if step.Stage == "deploy_rwa_nft" && (result.ReturnData == nil || common.BytesToAddress(result.ReturnData.Data) != common.HexToAddress(fixture.Expected.Child)) {
			t.Fatal("wallet predicted child differs from actual Factory result")
		}
		t.Logf("wallet %s: %d bytes, gas=%d, fee=%d", step.Stage, len(wire), result.ComputeUnitsConsumed, result.FeeDetails.TotalFee)
	}
	programAccount, stateAccount := findWrittenAccount(t, accounts, program), findWrittenAccount(t, accounts, state)
	if !programAccount.Executable || programAccount.Owner != DefaultBuiltinProgramIDs.BPFLoader || stateAccount.Owner != program || len(stateAccount.Data) != 128*1024 {
		t.Fatal("wallet bootstrap account layout differs from native runtime")
	}
	info, err := evm.InspectEVMRealm("superfast-wallet-wire-offline-v1", evm.Address(program), evm.Address(state), stateAccount.Data)
	if err != nil || info.Root != fixture.Expected.Factory {
		t.Fatalf("persisted wallet realm identity: %v %+v", err, info)
	}
	entry, ok, err := templates.Lookup("rwa_nft")
	if err != nil || !ok {
		t.Fatal(err)
	}
	code, err := evm.EVMRealmCode("superfast-wallet-wire-offline-v1", evm.Address(program), evm.Address(state), stateAccount.Data, [20]byte(common.HexToAddress(fixture.Expected.Child)))
	if err != nil {
		t.Fatal(err)
	}
	expectedCode := common.FromHex(entry.RuntimeBytecode)
	if len(code) != len(expectedCode) {
		t.Fatal("wallet child runtime length mismatch")
	}
	for _, reference := range entry.ImmutableReferences {
		copy(code[reference.Start:reference.Start+reference.Length], expectedCode[reference.Start:reference.Start+reference.Length])
	}
	if !bytes.Equal(code, expectedCode) {
		t.Fatal("wallet child does not match trusted RWANFT bytecode")
	}
	contractABI, err := abi.JSON(bytes.NewReader(entry.ABI))
	if err != nil {
		t.Fatal(err)
	}
	read := func(method string, args ...any) []any {
		t.Helper()
		callData, err := contractABI.Pack(method, args...)
		if err != nil {
			t.Fatal(err)
		}
		instruction, err := (structure.EVMInstruction{Operation: structure.EVMOperationCall, GasLimit: 300_000, To: [20]byte(common.HexToAddress(fixture.Expected.Child)), Data: callData}).MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		rent := DefaultRentConfig
		result, err := evm.NewRuntime(evm.Address(DefaultBuiltinProgramIDs.BPFLoader)).Execute(evm.Invocation{ReadOnly: true, ChainID: "superfast-wallet-wire-offline-v1", ProgramID: evm.Address(program), ProgramAccount: evm.ProgramAccount{Address: evm.Address(program), Owner: evm.Address(programAccount.Owner), Executable: true, Data: programAccount.Data}, Accounts: []evm.Account{{Address: evm.Address(state), Owner: evm.Address(program), Lamports: stateAccount.Lamports, Data: stateAccount.Data, IsWritable: true}, {Address: evm.Address(payer), Owner: evm.Address(DefaultBuiltinProgramIDs.System), IsSigner: true}}, InstructionData: instruction, CurrentSlot: fixture.Slot, BlockHeight: fixture.Slot, ComputeLimit: 300_000, Sysvars: evm.Sysvars{Clock: evm.ClockSysvar{Slot: fixture.Slot, UnixTimestamp: 1_800_000_000}, Rent: evm.RentSysvar{LamportsPerByteYear: rent.LamportsPerByteYear, ExemptionThresholdYears: rent.ExemptionThresholdYears, AccountStorageOverheadSize: rent.AccountStorageOverheadSize}}})
		if err != nil || result.ReturnData == nil {
			t.Fatalf("wallet %s getter: %v", method, err)
		}
		if !bytes.Equal(stateAccount.Data, result.Accounts[0].Data) {
			t.Fatal("wallet getter mutated realm")
		}
		values, err := contractABI.Unpack(method, result.ReturnData.Data)
		if err != nil {
			t.Fatal(err)
		}
		return values
	}
	if read("name")[0] != fixture.Expected.Name || read("symbol")[0] != fixture.Expected.Symbol {
		t.Fatal("wallet string ABI differs")
	}
	if read("totalSupply")[0].(*big.Int).String() != fixture.Expected.Supply {
		t.Fatal("wallet initial NFT mint supply mismatch")
	}
	tokenID, ok := new(big.Int).SetString(fixture.Expected.TokenID, 10)
	if !ok {
		t.Fatal("invalid fixture token id")
	}
	if read("ownerOf", tokenID)[0].(common.Address) != common.HexToAddress(fixture.Expected.Owner) || read("tokenURI", tokenID)[0] != fixture.Expected.URI {
		t.Fatal("wallet initial NFT ownership/URI mismatch")
	}
	if read("documentHash")[0].([32]byte) != [32]byte(common.HexToHash(fixture.Expected.Document)) || read("identityHashes", common.HexToAddress(fixture.Expected.Owner))[0].([32]byte) != [32]byte(common.HexToHash(fixture.Expected.Identity)) {
		t.Fatal("wallet compliance hashes were not recorded")
	}
}
