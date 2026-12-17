package airdrop

import (
	"bytes"
	"encoding/json"
	"math/big"
	"strconv"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"superfast-node/contracts/templates"
	"superfast-node/structure"
	"superfast-node/vm"
)

// This executes the published wallet vectors against the real pinned EVM code,
// including the odd promoted node in a three-leaf tree and native withdrawal.
func TestWalletAndManifestProofsExecuteInRealSolidityEVM(t *testing.T) {
	for _, vector := range walletVectors(t) {
		t.Run(vector.Name, func(t *testing.T) {
			manifest, err := Build(vector.Request, vector.Inputs)
			if err != nil {
				t.Fatal(err)
			}
			program, _ := parseNativeAddress(manifest.Program, false)
			state, _ := parseNativeAddress(manifest.State, false)
			actors := map[vm.Address]vm.Account{}
			for _, entry := range vector.Inputs {
				native, err := parseNativeAddress(entry.Owner, true)
				if err != nil {
					t.Fatal(err)
				}
				actors[vm.Address(native)] = vm.Account{Address: vm.Address(native), Owner: vm.Address(structure.DefaultBuiltinProgramIDs.System), Lamports: 1_000_000_000, IsSigner: true, IsWritable: true}
			}
			ownerKey, _ := parseNativeAddress(vector.Inputs[0].Owner, true)
			owner := vm.Address(ownerKey)
			ownerEVM := vm.EVMCallerAddress(owner)
			loadTemplate := func(id string) (templates.Template, abi.ABI) {
				t.Helper()
				entry, found, err := templates.Lookup(id)
				if err != nil || !found {
					t.Fatal(err)
				}
				parsed, err := abi.JSON(bytes.NewReader(entry.ABI))
				if err != nil {
					t.Fatal(err)
				}
				return entry, parsed
			}
			factoryEntry, factoryABI := loadTemplate("factory")
			airdropEntry, airdropABI := loadTemplate("native_airdrop")
			code, err := vm.EncodeEVMBytecode(common.FromHex(factoryEntry.CreationBytecode), owner)
			if err != nil {
				t.Fatal(err)
			}
			rent := structure.DefaultRentConfig
			minimum, err := rent.MinimumBalance(128 * 1024)
			if err != nil {
				t.Fatal(err)
			}
			inv := vm.Invocation{ChainID: manifest.NativeChainID, ProgramID: vm.Address(program), SystemProgramID: vm.Address(structure.DefaultBuiltinProgramIDs.System), ProgramAccount: vm.ProgramAccount{Address: vm.Address(program), Owner: vm.Address(structure.DefaultBuiltinProgramIDs.BPFLoader), Executable: true, Data: code}, Accounts: []vm.Account{{Address: vm.Address(state), Owner: vm.Address(program), Lamports: minimum, Data: make([]byte, 128*1024), IsWritable: true}, actors[owner]}, CurrentSlot: 42, BlockHeight: 42, ComputeLimit: vm.MaxComputeUnitLimit, Sysvars: vm.Sysvars{Clock: vm.ClockSysvar{Slot: 42, UnixTimestamp: 1_800_000_010}, Rent: vm.RentSysvar{LamportsPerByteYear: rent.LamportsPerByteYear, ExemptionThresholdYears: rent.ExemptionThresholdYears, AccountStorageOverheadSize: rent.AccountStorageOverheadSize}}}
			totalNative := func() *big.Int {
				total := new(big.Int).SetUint64(inv.Accounts[0].Lamports)
				for _, actor := range actors {
					total.Add(total, new(big.Int).SetUint64(actor.Lamports))
				}
				return total
			}
			initial := totalNative()
			execute := func(actor vm.Address, instruction structure.EVMInstruction) (vm.Result, error) {
				t.Helper()
				instruction.GasLimit = vm.MaxComputeUnitLimit
				data, err := instruction.MarshalBinary()
				if err != nil {
					t.Fatal(err)
				}
				inv.InstructionData = data
				inv.Accounts[1] = actors[actor]
				result, err := vm.NewRuntime(inv.ProgramAccount.Owner).Execute(inv)
				if err == nil {
					inv.Accounts = result.Accounts
					actors[actor] = result.Accounts[1]
				}
				if totalNative().Cmp(initial) != 0 {
					t.Fatal("public manifest operation minted/lost native principal")
				}
				return result, err
			}
			created, err := execute(owner, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
			if err != nil || created.ReturnData == nil {
				t.Fatalf("Factory initialization: %v", err)
			}
			factory := common.BytesToAddress(created.ReturnData.Data)
			if factory != common.HexToAddress(vector.Expected.Factory) {
				t.Fatal("wallet expected Factory address does not match real EVM")
			}
			budget, _ := strconv.ParseUint(manifest.BudgetLamports, 10, 64)
			expiry, _ := strconv.ParseUint(manifest.Expiry, 10, 64)
			budgetWei, _ := new(big.Int).SetString(manifest.BudgetWei, 10)
			constructor, err := airdropABI.Pack("", common.HexToHash(manifest.Root), common.HexToHash(manifest.Campaign), budgetWei, expiry, ownerEVM)
			if err != nil {
				t.Fatal(err)
			}
			var kind [32]byte
			copy(kind[:], common.FromHex(airdropEntry.Kind))
			data, err := factoryABI.Pack("deployTemplateAt", kind, append(common.FromHex(airdropEntry.CreationBytecode), constructor...), common.HexToAddress(manifest.Contract))
			if err != nil {
				t.Fatal(err)
			}
			deployed, err := execute(owner, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(factory), Data: data, ValueLamports: budget})
			if err != nil || deployed.ReturnData == nil || common.BytesToAddress(deployed.ReturnData.Data) != common.HexToAddress(manifest.Contract) {
				t.Fatalf("FactoryAt deployment of public root failed: %v", err)
			}
			call := func(actor vm.Address, method string, args ...any) (vm.Result, error) {
				t.Helper()
				data, err := airdropABI.Pack(method, args...)
				if err != nil {
					t.Fatal(err)
				}
				return execute(actor, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(common.HexToAddress(manifest.Contract)), Data: data})
			}
			for index, allocation := range manifest.Allocations {
				key, _ := parseNativeAddress(allocation.Owner, true)
				actor := vm.Address(key)
				recipient := vm.EVMCallerAddress(actor)
				amount, _ := strconv.ParseUint(allocation.AmountLamports, 10, 64)
				amountWei := new(big.Int).Mul(new(big.Int).SetUint64(amount), big.NewInt(1_000_000_000))
				proof := make([][32]byte, len(allocation.Proof))
				for i, text := range allocation.Proof {
					proof[i] = [32]byte(common.HexToHash(text))
				}
				leaf, err := call(owner, "leafHash", new(big.Int).SetUint64(uint64(index)), recipient, amountWei)
				if err != nil || leaf.ReturnData == nil || common.BytesToHash(leaf.ReturnData.Data) != common.HexToHash(vector.Expected.Leaves[index]) {
					t.Fatalf("Solidity leaf differs from wallet and Go: %v", err)
				}
				before := append([]byte(nil), inv.Accounts[0].Data...)
				if _, err := call(actor, "claim", new(big.Int).SetUint64(uint64(index)), recipient, new(big.Int).Add(amountWei, big.NewInt(1)), proof); err == nil || !bytes.Equal(before, inv.Accounts[0].Data) {
					t.Fatal("tampered public allocation was accepted or changed realm")
				}
				if _, err := call(actor, "claim", new(big.Int).SetUint64(uint64(index)), recipient, amountWei, proof); err != nil {
					t.Fatalf("actual Solidity rejected public Go/wallet proof %d: %v", index, err)
				}
				if _, err := call(actor, "claim", new(big.Int).SetUint64(uint64(index)), recipient, amountWei, proof); err == nil {
					t.Fatal("public proof replay accepted")
				}
				beforeNative := actors[actor].Lamports
				if _, err := execute(actor, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: amount}); err != nil || actors[actor].Lamports != beforeNative+amount {
					t.Fatalf("native withdraw of published allocation: %v", err)
				}
			}
			claimed, err := call(owner, "totalClaimed")
			if err != nil || claimed.ReturnData == nil || new(big.Int).SetBytes(claimed.ReturnData.Data).Cmp(budgetWei) != 0 {
				t.Fatal("public claims did not exhaust exactly their funded budget")
			}
			info, err := vm.InspectEVMRealm(manifest.NativeChainID, vm.Address(program), vm.Address(state), inv.Accounts[0].Data)
			if err != nil || info.BackingLamports != 0 {
				t.Fatal("withdrawals left unexplained native backing")
			}
			encoded, _ := json.Marshal(manifest.ClaimPayloads)
			if bytes.Contains(encoded, []byte("private")) || bytes.Contains(encoded, []byte("rpc")) {
				t.Fatal("claim payload contains non-public or endpoint data")
			}
		})
	}
}
