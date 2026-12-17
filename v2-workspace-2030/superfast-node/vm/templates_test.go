package vm

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"math/rand"
	"os"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/contracts/templates"
	"superfast-node/structure"
)

type templateRealm struct {
	t       *testing.T
	inv     Invocation
	factory common.Address
	entries map[string]templates.Template
	abis    map[string]abi.ABI
	actors  map[Address]Account
	initial *big.Int
}

func newTemplateRealm(t *testing.T, chain ...string) *templateRealm {
	t.Helper()
	manifest, err := templates.Load()
	if err != nil {
		t.Fatal(err)
	}
	r := &templateRealm{t: t, entries: map[string]templates.Template{}, abis: map[string]abi.ABI{}, actors: map[Address]Account{}}
	for _, entry := range manifest.Templates {
		r.entries[entry.ID] = entry
		parsed, err := abi.JSON(bytes.NewReader(entry.ABI))
		if err != nil {
			t.Fatal(err)
		}
		r.abis[entry.ID] = parsed
	}
	program, loader, storage := testAddress(180), testAddress(181), testAddress(182)
	for _, actor := range []Address{testAddress(183), testAddress(184), testAddress(185)} {
		r.actors[actor] = Account{Address: actor, Owner: Address(structure.DefaultBuiltinProgramIDs.System), IsSigner: true, IsWritable: true, Lamports: 100_000_000_000}
	}
	rent := structure.DefaultRentConfig
	minimum, err := rent.MinimumBalance(256 * 1024)
	if err != nil {
		t.Fatal(err)
	}
	code, err := hex.DecodeString(strings.TrimPrefix(r.entries["factory"].CreationBytecode, "0x"))
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := EncodeEVMBytecode(code, testAddress(183))
	if err != nil {
		t.Fatal(err)
	}
	r.inv = Invocation{ChainID: "superfast-template-offline", ProgramID: program, SystemProgramID: Address(structure.DefaultBuiltinProgramIDs.System), BlockHeight: 1, CurrentSlot: 1, ComputeLimit: MaxComputeUnitLimit, ProgramAccount: ProgramAccount{Address: program, Owner: loader, Executable: true, Data: encoded}, Accounts: []Account{{Address: storage, Owner: program, IsWritable: true, Lamports: minimum, Data: make([]byte, 256*1024)}, r.actors[testAddress(183)]}, Sysvars: Sysvars{Clock: ClockSysvar{Slot: 1, UnixTimestamp: 1800000010}, Rent: RentSysvar{LamportsPerByteYear: rent.LamportsPerByteYear, ExemptionThresholdYears: rent.ExemptionThresholdYears, AccountStorageOverheadSize: rent.AccountStorageOverheadSize}}}
	if len(chain) > 0 {
		r.inv.ChainID = chain[0]
	}
	r.initial = r.nativeSupply()
	result, err := r.execute(testAddress(183), structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	if err != nil {
		t.Fatalf("factory deployment: %v", err)
	}
	r.factory = common.BytesToAddress(result.ReturnData.Data)
	return r
}

func (r *templateRealm) nativeSupply() *big.Int {
	total := new(big.Int).SetUint64(r.inv.Accounts[0].Lamports)
	for _, actor := range r.actors {
		total.Add(total, new(big.Int).SetUint64(actor.Lamports))
	}
	return total
}

func (r *templateRealm) execute(actor Address, instruction structure.EVMInstruction) (Result, error) {
	r.t.Helper()
	r.inv.Accounts[1] = r.actors[actor]
	result, err := runEVMTestInstruction(r.t, &r.inv, instruction)
	if err == nil {
		r.actors[actor] = r.inv.Accounts[1]
	}
	if r.nativeSupply().Cmp(r.initial) != 0 {
		r.t.Fatal("template operation changed total native lamports")
	}
	return result, err
}

func (r *templateRealm) deploy(id string, value uint64, args ...any) common.Address {
	r.t.Helper()
	entry := r.entries[id]
	code, err := hex.DecodeString(strings.TrimPrefix(entry.CreationBytecode, "0x"))
	if err != nil {
		r.t.Fatal(err)
	}
	constructor, err := r.abis[id].Pack("", args...)
	if err != nil {
		r.t.Fatalf("%s constructor ABI: %v", id, err)
	}
	var kind [32]byte
	copy(kind[:], common.FromHex(entry.Kind))
	method := "deployTemplate"
	argsFactory := []any{kind, append(code, constructor...)}
	if id == "native_airdrop" {
		method = "deployTemplateAt"
		argsFactory = append(argsFactory, r.nextFactoryAddress())
	}
	data, err := r.abis["factory"].Pack(method, argsFactory...)
	if err != nil {
		r.t.Fatal(err)
	}
	result, err := r.execute(testAddress(183), structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(r.factory), Data: data, ValueLamports: value})
	if err != nil {
		r.t.Fatalf("%s real EVM deployment failed: %v gas=%d", id, err, result.UnitsConsumed)
	}
	values, err := r.abis["factory"].Unpack(method, result.ReturnData.Data)
	if err != nil {
		r.t.Fatal(err)
	}
	address := values[0].(common.Address)
	r.t.Logf("%s: deployed gas=%d address=%s", id, result.UnitsConsumed, address)
	world, _, err := decodeEVMWorld(r.inv.Accounts[0].Data)
	if err != nil {
		r.t.Fatal(err)
	}
	for _, account := range world.Accounts {
		if account.Address == address {
			r.assertCode(id, account.Code)
			return address
		}
	}
	r.t.Fatal("deployed contract missing from persisted realm")
	return common.Address{}
}

func (r *templateRealm) assertCode(id string, actual []byte) {
	r.t.Helper()
	entry := r.entries[id]
	expected := common.FromHex(entry.RuntimeBytecode)
	if len(expected) != len(actual) {
		r.t.Fatal("runtime code length differs from registered artifact")
	}
	masked := append([]byte(nil), actual...)
	for _, reference := range entry.ImmutableReferences {
		if reference.Start < 0 || reference.Length <= 0 || reference.Start+reference.Length > len(masked) {
			r.t.Fatal("invalid compiler immutable range")
		}
		copy(masked[reference.Start:reference.Start+reference.Length], expected[reference.Start:reference.Start+reference.Length])
	}
	if !bytes.Equal(expected, masked) {
		r.t.Fatalf("%s runtime code is not the trusted template", id)
	}
}

func (r *templateRealm) call(actor Address, id string, address common.Address, method string, value uint64, args ...any) ([]any, Result, error) {
	r.t.Helper()
	data, err := r.abis[id].Pack(method, args...)
	if err != nil {
		r.t.Fatalf("%s.%s ABI: %v", id, method, err)
	}
	result, err := r.execute(actor, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(address), Data: data, ValueLamports: value})
	if err != nil {
		return nil, result, err
	}
	values, err := r.abis[id].Unpack(method, result.ReturnData.Data)
	return values, result, err
}

func (r *templateRealm) must(actor Address, id string, address common.Address, method string, value uint64, args ...any) []any {
	r.t.Helper()
	values, result, err := r.call(actor, id, address, method, value, args...)
	if err != nil {
		r.t.Fatalf("%s.%s failed: %v gas=%d", id, method, err, result.UnitsConsumed)
	}
	return values
}
func (r *templateRealm) reject(actor Address, id string, address common.Address, method string, value uint64, args ...any) {
	r.t.Helper()
	before := append([]byte(nil), r.inv.Accounts[0].Data...)
	_, _, err := r.call(actor, id, address, method, value, args...)
	if err == nil {
		r.t.Fatalf("%s.%s unexpectedly succeeded", id, method)
	}
	if !bytes.Equal(before, r.inv.Accounts[0].Data) {
		r.t.Fatal("rejected template call changed persisted realm")
	}
}
func templateAmount(value int64) *big.Int { return big.NewInt(value) }

func TestSolidityTemplatesDeployWithinNativeGasAndAuthenticateRuntime(t *testing.T) {
	r := newTemplateRealm(t)
	owner := EVMCallerAddress(testAddress(183))
	beneficiary := EVMCallerAddress(testAddress(184))
	now := uint64(r.inv.Sysvars.Clock.UnixTimestamp)
	r.deploy("token", 0, "Token", "TOK", uint8(9), templateAmount(1000), templateAmount(100), owner)
	r.deploy("nft", 0, "NFT", "NFT", templateAmount(100), owner)
	r.deploy("fundraiser", 0, "Campaign", beneficiary, templateAmount(100), now+100, false, owner)
	r.deploy("stablecoin", 0, "Stable", "USD", uint8(6), templateAmount(1000), owner)
	r.deploy("rwa_share", 0, "Shares", "SHR", templateAmount(1000), crypto.Keccak256Hash([]byte("document")), owner)
	r.deploy("rwa_nft", 0, "Property", "RWA", templateAmount(100), crypto.Keccak256Hash([]byte("document")), owner)
	r.deploy("reward", 0, "Rewards", "RWD", uint8(6), templateAmount(1000), templateAmount(10), templateAmount(20), owner, owner)
	r.deploy("market", 0, owner)
	r.deploy("native_airdrop", 100, crypto.Keccak256Hash([]byte("root")), crypto.Keccak256Hash([]byte("campaign")), new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000)), now+100, owner)
	r.deploy("native_vesting", 100, beneficiary, now, uint64(12), uint64(36))
	count := r.must(testAddress(183), "factory", r.factory, "deploymentCount", 0)[0].(*big.Int)
	if count.Uint64() != 10 {
		t.Fatalf("factory registry count=%d", count.Uint64())
	}
}

func TestSolidityTokenAndNFTCapsPermissionsAndTransfers(t *testing.T) {
	r := newTemplateRealm(t)
	a, b, c := testAddress(183), testAddress(184), testAddress(185)
	owner, recipient := EVMCallerAddress(a), EVMCallerAddress(b)
	token := r.deploy("token", 0, "Token", "TOK", uint8(9), templateAmount(1000), templateAmount(100), owner)
	r.must(a, "token", token, "transfer", 0, owner, templateAmount(100))
	r.must(a, "token", token, "mint", 0, recipient, templateAmount(900))
	r.reject(a, "token", token, "mint", 0, owner, templateAmount(1))
	r.reject(b, "token", token, "mint", 0, recipient, templateAmount(1))
	r.must(a, "token", token, "approve", 0, recipient, templateAmount(20))
	r.must(b, "token", token, "transferFrom", 0, owner, recipient, templateAmount(20))
	r.reject(b, "token", token, "transferFrom", 0, owner, recipient, templateAmount(1))
	if value := r.must(a, "token", token, "totalSupply", 0)[0].(*big.Int); value.Int64() != 1000 {
		t.Fatal("token total supply changed outside capped mint")
	}
	r.must(b, "token", token, "burn", 0, templateAmount(10))
	r.must(a, "token", token, "setPaused", 0, true)
	r.reject(b, "token", token, "transfer", 0, owner, templateAmount(1))
	r.reject(c, "token", token, "setPaused", 0, false)
	nft := r.deploy("nft", 0, "Unique", "NFT", templateAmount(2), owner)
	r.must(a, "nft", nft, "mint", 0, owner, templateAmount(7), "ipfs://seven")
	r.reject(a, "nft", nft, "mint", 0, owner, templateAmount(7), "duplicate")
	r.reject(b, "nft", nft, "transferFrom", 0, owner, recipient, templateAmount(7))
	r.must(a, "nft", nft, "approve", 0, recipient, templateAmount(7))
	r.must(b, "nft", nft, "transferFrom", 0, owner, recipient, templateAmount(7))
	r.must(b, "nft", nft, "burn", 0, templateAmount(7))
	r.reject(a, "nft", nft, "mint", 0, owner, templateAmount(7), "reused")
	r.must(a, "nft", nft, "mint", 0, owner, templateAmount(8), "ipfs://eight")
	r.reject(a, "nft", nft, "mint", 0, owner, templateAmount(9), "cap")
}

func TestSolidityTokenSeededSupplyConservationBeyondUint64(t *testing.T) {
	r := newTemplateRealm(t)
	actors := []Address{testAddress(183), testAddress(184), testAddress(185)}
	addresses := []common.Address{EVMCallerAddress(actors[0]), EVMCallerAddress(actors[1]), EVMCallerAddress(actors[2])}
	cap := new(big.Int).Lsh(big.NewInt(1), 200)
	initial := new(big.Int).Lsh(big.NewInt(1), 128)
	token := r.deploy("token", 0, "Conservation", "SUM", uint8(18), cap, initial, addresses[0])
	balances := []*big.Int{new(big.Int).Set(initial), new(big.Int), new(big.Int)}
	allowances := [3][3]*big.Int{}
	for from := range allowances {
		for spender := range allowances[from] {
			allowances[from][spender] = new(big.Int)
		}
	}
	supply, minted, burned := new(big.Int).Set(initial), new(big.Int).Set(initial), new(big.Int)
	paused := false
	random := rand.New(rand.NewSource(20261016))
	for step := 0; step < 400; step++ {
		actor, from, to := random.Intn(3), random.Intn(3), random.Intn(3)
		amount := big.NewInt(int64(random.Intn(250)))
		if step%37 == 0 {
			amount = new(big.Int).Lsh(big.NewInt(1), 100)
		}
		var method string
		var args []any
		var valid bool
		switch step % 6 {
		case 0:
			method, args = "transfer", []any{addresses[to], amount}
			valid = !paused && balances[actor].Cmp(amount) >= 0
			if valid {
				balances[actor].Sub(balances[actor], amount)
				balances[to].Add(balances[to], amount)
			}
		case 1:
			method, args, valid = "approve", []any{addresses[to], amount}, true
			allowances[actor][to].Set(amount)
		case 2:
			method, args = "transferFrom", []any{addresses[from], addresses[to], amount}
			valid = !paused && balances[from].Cmp(amount) >= 0 && allowances[from][actor].Cmp(amount) >= 0
			if valid {
				allowances[from][actor].Sub(allowances[from][actor], amount)
				balances[from].Sub(balances[from], amount)
				balances[to].Add(balances[to], amount)
			}
		case 3:
			method, args = "mint", []any{addresses[to], amount}
			valid = actor == 0 && !paused && amount.Sign() > 0 && new(big.Int).Add(supply, amount).Cmp(cap) <= 0
			if valid {
				balances[to].Add(balances[to], amount)
				supply.Add(supply, amount)
				minted.Add(minted, amount)
			}
		case 4:
			method, args = "burn", []any{amount}
			valid = !paused && amount.Sign() > 0 && balances[actor].Cmp(amount) >= 0
			if valid {
				balances[actor].Sub(balances[actor], amount)
				supply.Sub(supply, amount)
				burned.Add(burned, amount)
			}
		case 5:
			next := random.Intn(2) == 1
			method, args, valid = "setPaused", []any{next}, actor == 0
			if valid {
				paused = next
			}
		}
		if valid {
			r.must(actors[actor], "token", token, method, 0, args...)
		} else {
			r.reject(actors[actor], "token", token, method, 0, args...)
		}
		total := new(big.Int)
		for index, address := range addresses {
			actual := r.must(actors[0], "token", token, "balanceOf", 0, address)[0].(*big.Int)
			if actual.Cmp(balances[index]) != 0 {
				t.Fatalf("seeded step %d %s changed account %d beyond the authorized operation", step, method, index)
			}
			total.Add(total, actual)
		}
		actualSupply := r.must(actors[0], "token", token, "totalSupply", 0)[0].(*big.Int)
		if total.Cmp(supply) != 0 || actualSupply.Cmp(supply) != 0 || total.Cmp(new(big.Int).Sub(minted, burned)) != 0 {
			t.Fatalf("seeded step %d violated minted-burned=totalBalances=totalSupply", step)
		}
	}
}

func TestSolidityConstructorFundingAndNFTMetadataBoundaries(t *testing.T) {
	r := newTemplateRealm(t)
	a := testAddress(183)
	owner := EVMCallerAddress(a)
	for _, id := range []string{"nft", "rwa_nft"} {
		args := []any{strings.Repeat("N", 31), strings.Repeat("S", 16), templateAmount(1)}
		if id == "rwa_nft" {
			args = append(args, crypto.Keccak256Hash([]byte("document")))
		}
		args = append(args, owner)
		r.deploy(id, 0, args...)
		args[0] = strings.Repeat("N", 32)
		constructor, err := r.abis[id].Pack("", args...)
		if err != nil {
			t.Fatal(err)
		}
		var kind [32]byte
		copy(kind[:], common.FromHex(r.entries[id].Kind))
		r.reject(a, "factory", r.factory, "deployTemplate", 0, kind, append(common.FromHex(r.entries[id].CreationBytecode), constructor...))
	}
	for _, id := range []string{"native_airdrop", "native_vesting"} {
		var args []any
		if id == "native_airdrop" {
			args = []any{crypto.Keccak256Hash([]byte("root")), crypto.Keccak256Hash([]byte("campaign")), big.NewInt(100_000_000_000), uint64(r.inv.Sysvars.Clock.UnixTimestamp + 100), owner}
		} else {
			args = []any{owner, uint64(r.inv.Sysvars.Clock.UnixTimestamp), uint64(0), uint64(1)}
		}
		constructor, err := r.abis[id].Pack("", args...)
		if err != nil {
			t.Fatal(err)
		}
		var kind [32]byte
		copy(kind[:], common.FromHex(r.entries[id].Kind))
		beforeCount := r.must(a, "factory", r.factory, "deploymentCount", 0)[0].(*big.Int)
		for _, value := range []uint64{0, 99, 101} {
			if id == "native_vesting" && value != 0 {
				continue
			}
			r.reject(a, "factory", r.factory, "deployTemplateAt", value, kind, append(common.FromHex(r.entries[id].CreationBytecode), constructor...), r.nextFactoryAddress())
			if r.must(a, "factory", r.factory, "deploymentCount", 0)[0].(*big.Int).Cmp(beforeCount) != 0 {
				t.Fatal("failed constructor changed registry or native principal")
			}
		}
	}
}

func TestSolidityStablecoinOrdersAndRWACompliance(t *testing.T) {
	r := newTemplateRealm(t)
	a, b := testAddress(183), testAddress(184)
	owner, recipient := EVMCallerAddress(a), EVMCallerAddress(b)
	stable := r.deploy("stablecoin", 0, "Stable", "USD", uint8(6), templateAmount(1000), owner)
	r.reject(a, "stablecoin", stable, "mint", 0, owner, templateAmount(1))
	r.must(a, "stablecoin", stable, "setDeclaredReserve", 0, templateAmount(1000))
	reference := crypto.Keccak256Hash([]byte("issuance-one"))
	r.must(a, "stablecoin", stable, "issue", 0, owner, templateAmount(100), reference)
	r.reject(a, "stablecoin", stable, "issue", 0, owner, templateAmount(100), reference)
	r.must(a, "stablecoin", stable, "transfer", 0, recipient, templateAmount(20))
	r.must(b, "stablecoin", stable, "requestRedemption", 0, templateAmount(10), crypto.Keccak256Hash([]byte("cancelled")))
	r.must(b, "stablecoin", stable, "cancelRedemption", 0, templateAmount(0))
	r.reject(b, "stablecoin", stable, "cancelRedemption", 0, templateAmount(0))
	r.must(b, "stablecoin", stable, "requestRedemption", 0, templateAmount(10), crypto.Keccak256Hash([]byte("settled")))
	r.reject(b, "stablecoin", stable, "settleRedemption", 0, templateAmount(1), true)
	r.must(a, "stablecoin", stable, "settleRedemption", 0, templateAmount(1), true)
	r.reject(a, "stablecoin", stable, "settleRedemption", 0, templateAmount(1), true)
	if value := r.must(a, "stablecoin", stable, "totalSupply", 0)[0].(*big.Int); value.Int64() != 90 {
		t.Fatal("redemption did not burn exactly its escrow")
	}
	document, identity := crypto.Keccak256Hash([]byte("document")), crypto.Keccak256Hash([]byte("identity"))
	share := r.deploy("rwa_share", 0, "Shares", "SHR", templateAmount(100), document, owner)
	r.must(a, "rwa_share", share, "mint", 0, owner, templateAmount(50))
	r.reject(a, "rwa_share", share, "transfer", 0, recipient, templateAmount(1))
	r.must(a, "rwa_share", share, "setAccount", 0, recipient, true, false, identity)
	r.must(a, "rwa_share", share, "transfer", 0, recipient, templateAmount(10))
	r.must(a, "rwa_share", share, "setAccount", 0, recipient, true, true, identity)
	r.reject(b, "rwa_share", share, "transfer", 0, owner, templateAmount(1))
	r.must(a, "rwa_share", share, "forceTransfer", 0, recipient, owner, templateAmount(10))
	r.reject(b, "rwa_share", share, "forceTransfer", 0, owner, recipient, templateAmount(1))
	nft := r.deploy("rwa_nft", 0, "Property", "RWA", templateAmount(3), document, owner)
	r.must(a, "rwa_nft", nft, "mint", 0, owner, templateAmount(1), "ipfs://deed")
	r.reject(a, "rwa_nft", nft, "transferFrom", 0, owner, recipient, templateAmount(1))
	r.must(a, "rwa_nft", nft, "setAccount", 0, recipient, true, false, identity)
	r.must(a, "rwa_nft", nft, "transferFrom", 0, owner, recipient, templateAmount(1))
	r.must(a, "rwa_nft", nft, "setAccount", 0, recipient, true, true, identity)
	r.reject(b, "rwa_nft", nft, "burn", 0, templateAmount(1))
	r.must(a, "rwa_nft", nft, "forceTransfer", 0, recipient, owner, templateAmount(1))
	if r.must(a, "rwa_share", share, "documentHash", 0)[0].([32]byte) != [32]byte(document) || r.must(a, "rwa_nft", nft, "identityHashes", 0, recipient)[0].([32]byte) != [32]byte(identity) {
		t.Fatal("document or identity hash was only displayed without chain state")
	}
}

func (r *templateRealm) receiver(reject bool) common.Address {
	r.t.Helper()
	data, err := os.ReadFile("testdata/templates-receiver.json")
	if err != nil {
		r.t.Fatal(err)
	}
	var compiled struct {
		Contracts map[string]struct {
			ABI json.RawMessage
			EVM struct {
				Bytecode         struct{ Object string }
				DeployedBytecode struct{ Object string }
			}
		}
	}
	if err := json.Unmarshal(data, &compiled); err != nil {
		r.t.Fatal(err)
	}
	artifact := compiled.Contracts["TemplatesReceiver"]
	r.entries["receiver"] = templates.Template{ID: "receiver", Kind: "0x" + strings.Repeat("00", 32), CreationBytecode: "0x" + artifact.EVM.Bytecode.Object, RuntimeBytecode: "0x" + artifact.EVM.DeployedBytecode.Object}
	parsed, err := abi.JSON(bytes.NewReader(artifact.ABI))
	if err != nil {
		r.t.Fatal(err)
	}
	r.abis["receiver"] = parsed
	return r.deploy("receiver", 0, reject)
}

func TestSolidityCallbacksCannotReenterAndFailedSellerPaymentRollsBack(t *testing.T) {
	r := newTemplateRealm(t)
	a, b := testAddress(183), testAddress(184)
	owner := EVMCallerAddress(a)
	receiver := r.receiver(false)
	donation := r.deploy("fundraiser", 0, "Callback", receiver, templateAmount(0), uint64(0), true, owner)
	callback, err := r.abis["fundraiser"].Pack("contribute")
	if err != nil {
		t.Fatal(err)
	}
	r.must(a, "receiver", receiver, "configure", 0, donation, callback, templateAmount(1))
	r.must(b, "fundraiser", donation, "contribute", 100)
	if !r.must(a, "receiver", receiver, "attempted", 0)[0].(bool) || r.must(a, "receiver", receiver, "reentered", 0)[0].(bool) {
		t.Fatal("contribution callback reentered its guarded campaign")
	}
	badSeller := r.receiver(true)
	token := r.deploy("token", 0, "Trade", "TRD", uint8(0), templateAmount(100), templateAmount(100), owner)
	market := r.deploy("market", 0, owner)
	r.must(a, "token", token, "transfer", 0, badSeller, templateAmount(10))
	approve, err := r.abis["token"].Pack("approve", market, templateAmount(10))
	if err != nil {
		t.Fatal(err)
	}
	r.must(a, "receiver", badSeller, "invoke", 0, token, approve)
	create, err := r.abis["market"].Pack("createOrder", token, templateAmount(10), new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000)))
	if err != nil {
		t.Fatal(err)
	}
	r.must(a, "receiver", badSeller, "invoke", 0, market, create)
	r.reject(b, "market", market, "buy", 100, templateAmount(0))
	if r.must(a, "token", token, "balanceOf", 0, market)[0].(*big.Int).Int64() != 10 || r.must(a, "token", token, "balanceOf", 0, EVMCallerAddress(b))[0].(*big.Int).Sign() != 0 {
		t.Fatal("seller payment failure leaked token delivery")
	}
	order := r.must(a, "market", market, "orders", 0, templateAmount(0))
	if order[5].(uint8) != 1 || order[2].(common.Address) != (common.Address{}) {
		t.Fatal("failed sale changed order status or buyer")
	}
	cancel, err := r.abis["market"].Pack("cancel", templateAmount(0))
	if err != nil {
		t.Fatal(err)
	}
	r.must(a, "receiver", badSeller, "invoke", 0, market, cancel)
}

func TestSolidityAirdropCallbackCannotDoubleClaim(t *testing.T) {
	r := newTemplateRealm(t)
	a := testAddress(183)
	owner := EVMCallerAddress(a)
	receiver := r.receiver(false)
	expiry := uint64(r.inv.Sysvars.Clock.UnixTimestamp) + 100
	campaign := crypto.Keccak256Hash([]byte("callback campaign"))
	amount := new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000))
	root := templateAirdropLeaf(r, r.nextFactoryAddress(), campaign, 0, receiver, amount, expiry)
	airdrop := r.deploy("native_airdrop", 100, root, campaign, amount, expiry, owner)
	claim, err := r.abis["native_airdrop"].Pack("claim", templateAmount(0), receiver, amount, [][32]byte{})
	if err != nil {
		t.Fatal(err)
	}
	r.must(a, "receiver", receiver, "configure", 0, airdrop, claim, templateAmount(0))
	r.must(a, "receiver", receiver, "invoke", 0, airdrop, claim)
	if !r.must(a, "receiver", receiver, "attempted", 0)[0].(bool) || r.must(a, "receiver", receiver, "reentered", 0)[0].(bool) {
		t.Fatal("claim callback reentered its guarded campaign")
	}
	if r.must(a, "native_airdrop", airdrop, "totalClaimed", 0)[0].(*big.Int).Cmp(amount) != 0 || r.evmBalance(receiver).Cmp(amount) != 0 {
		t.Fatal("callback claim spent more than fixed budget")
	}
	r.reject(a, "receiver", receiver, "invoke", 0, airdrop, claim)
}

func TestSolidityFactoryOwnerAndExpectedCreateAddressAreAtomic(t *testing.T) {
	r := newTemplateRealm(t)
	a, b := testAddress(183), testAddress(184)
	owner := EVMCallerAddress(a)
	if r.must(a, "factory", r.factory, "owner", 0)[0].(common.Address) != owner {
		t.Fatal("factory owner is not the initial native signer")
	}
	entry := r.entries["native_vesting"]
	code := common.FromHex(entry.CreationBytecode)
	args, err := r.abis["native_vesting"].Pack("", EVMCallerAddress(b), uint64(r.inv.Sysvars.Clock.UnixTimestamp), uint64(0), uint64(36))
	if err != nil {
		t.Fatal(err)
	}
	code = append(code, args...)
	var kind [32]byte
	copy(kind[:], common.FromHex(entry.Kind))
	expected := r.nextFactoryAddress()
	r.reject(b, "factory", r.factory, "deployTemplateAt", 100, kind, code, expected)
	// Another authorized owner operation wins the nonce before a prepared
	// campaign transaction arrives. Its funds and construction must roll back.
	r.deploy("token", 0, "First", "ONE", uint8(0), templateAmount(100), templateAmount(0), owner)
	beforeA := r.actors[a].Lamports
	r.reject(a, "factory", r.factory, "deployTemplateAt", 100, kind, code, expected)
	if r.actors[a].Lamports != beforeA || r.must(a, "factory", r.factory, "deploymentCount", 0)[0].(*big.Int).Int64() != 1 {
		t.Fatal("stale expected address consumed funds or an index")
	}
	actual := r.nextFactoryAddress()
	values := r.must(a, "factory", r.factory, "deployTemplateAt", 100, kind, code, actual)
	if values[0].(common.Address) != actual {
		t.Fatal("guarded create returned another address")
	}
	values = r.must(a, "factory", r.factory, "deploymentAt", 0, templateAmount(1))
	type deployment struct {
		Deployed common.Address
		Creator  common.Address
		Kind     [32]byte
		CodeHash [32]byte
	}
	info := abi.ConvertType(values[0], new(deployment)).(*deployment)
	if info.Deployed != actual || info.Creator != owner || info.Kind != kind || info.CodeHash != [32]byte(crypto.Keccak256Hash(code)) {
		t.Fatal("receipt registry does not bind creator and exact creation code")
	}
}

func TestSolidityAirdropBudgetAndClaimedBitmapWordBoundaries(t *testing.T) {
	r := newTemplateRealm(t)
	a, b, c := testAddress(183), testAddress(184), testAddress(185)
	owner := EVMCallerAddress(a)
	expiry := uint64(r.inv.Sysvars.Clock.UnixTimestamp) + 100
	campaign := crypto.Keccak256Hash([]byte("bitmap-campaign"))
	amount := new(big.Int).Mul(templateAmount(200), templateAmount(1_000_000_000))
	makeCampaign := func(budget uint64) (common.Address, common.Hash, common.Hash) {
		predicted := r.nextFactoryAddress()
		left := templateAirdropLeaf(r, predicted, campaign, 0, EVMCallerAddress(b), amount, expiry)
		right := templateAirdropLeaf(r, predicted, campaign, 256, EVMCallerAddress(c), amount, expiry)
		address := r.deploy("native_airdrop", budget, templateMerkleParent(left, right), campaign, new(big.Int).Mul(new(big.Int).SetUint64(budget), templateAmount(1_000_000_000)), expiry, owner)
		return address, left, right
	}
	limited, left, right := makeCampaign(300)
	r.must(b, "native_airdrop", limited, "claim", 0, templateAmount(0), EVMCallerAddress(b), amount, [][32]byte{right})
	r.reject(c, "native_airdrop", limited, "claim", 0, templateAmount(256), EVMCallerAddress(c), amount, [][32]byte{left})
	if r.must(c, "native_airdrop", limited, "isClaimed", 0, templateAmount(256))[0].(bool) {
		t.Fatal("failed cap claim consumed its bitmap bit")
	}
	full, left, right := makeCampaign(400)
	r.must(b, "native_airdrop", full, "claim", 0, templateAmount(0), EVMCallerAddress(b), amount, [][32]byte{right})
	r.must(c, "native_airdrop", full, "claim", 0, templateAmount(256), EVMCallerAddress(c), amount, [][32]byte{left})
	for _, word := range []int64{0, 1} {
		if r.must(a, "native_airdrop", full, "claimedBitmap", 0, templateAmount(word))[0].(*big.Int).Int64() != 1 {
			t.Fatal("claimed bitmap indexes aliased across a word boundary")
		}
	}
}

func TestSolidityRewardGrantsAreBoundAndLifetimeCapped(t *testing.T) {
	r := newTemplateRealm(t)
	a, b, c := testAddress(183), testAddress(184), testAddress(185)
	owner, recipient := EVMCallerAddress(a), EVMCallerAddress(b)
	now := uint64(r.inv.Sysvars.Clock.UnixTimestamp)
	day := now / 86400
	reward := r.deploy("reward", 0, "Rewards", "RWD", uint8(6), templateAmount(30), templateAmount(10), templateAmount(20), owner, owner)
	r.reject(b, "reward", reward, "claim", 0, day, uint8(1))
	r.reject(c, "reward", reward, "grant", 0, recipient, day, uint8(1), now+100)
	r.must(a, "reward", reward, "grant", 0, recipient, day, uint8(1), now+100)
	r.reject(c, "reward", reward, "claim", 0, day, uint8(1))
	r.must(b, "reward", reward, "claim", 0, day, uint8(1))
	r.reject(b, "reward", reward, "claim", 0, day, uint8(1))
	r.must(a, "reward", reward, "grant", 0, recipient, day, uint8(2), now+100)
	r.must(b, "reward", reward, "claim", 0, day, uint8(2))
	r.must(b, "reward", reward, "burn", 0, templateAmount(10))
	r.reject(a, "reward", reward, "mint", 0, owner, templateAmount(1))
	r.inv.Sysvars.Clock.UnixTimestamp += 86400
	day++
	r.must(a, "reward", reward, "grant", 0, recipient, day, uint8(1), now+86500)
	r.reject(b, "reward", reward, "claim", 0, day, uint8(1))
	if value := r.must(a, "reward", reward, "rewarded", 0)[0].(*big.Int); value.Int64() != 30 {
		t.Fatal("reward lifetime cap changed after burn")
	}
}

func TestSolidityFundraiserPaymentsRefundsAndWholeOrderMarket(t *testing.T) {
	r := newTemplateRealm(t)
	a, b, c := testAddress(183), testAddress(184), testAddress(185)
	owner, recipient := EVMCallerAddress(a), EVMCallerAddress(c)
	now := uint64(r.inv.Sysvars.Clock.UnixTimestamp)
	donation := r.deploy("fundraiser", 0, "Donation", recipient, templateAmount(0), uint64(0), true, owner)
	r.must(b, "fundraiser", donation, "contribute", 100)
	if r.evmBalance(recipient).Cmp(new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000))) != 0 {
		t.Fatal("donation was not paid to its fixed beneficiary")
	}
	campaign := r.deploy("fundraiser", 0, "Campaign", recipient, new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000)), now+100, false, owner)
	r.must(b, "fundraiser", campaign, "contribute", 40)
	r.reject(b, "fundraiser", campaign, "refund", 0)
	r.inv.Sysvars.Clock.UnixTimestamp += 101
	r.must(b, "fundraiser", campaign, "refund", 0)
	r.reject(b, "fundraiser", campaign, "refund", 0)
	success := r.deploy("fundraiser", 0, "Success", recipient, new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000)), now+200, false, owner)
	r.must(b, "fundraiser", success, "contribute", 100)
	r.inv.Sysvars.Clock.UnixTimestamp = int64(now + 201)
	r.must(c, "fundraiser", success, "withdraw", 0)
	r.reject(c, "fundraiser", success, "withdraw", 0)
	token := r.deploy("token", 0, "Trade", "TRD", uint8(0), templateAmount(100), templateAmount(100), owner)
	market := r.deploy("market", 0, owner)
	r.must(a, "token", token, "approve", 0, market, templateAmount(100))
	price := new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000))
	r.must(a, "market", market, "createOrder", 0, token, templateAmount(10), price)
	r.reject(b, "market", market, "buy", 99, templateAmount(0))
	r.must(b, "market", market, "buy", 100, templateAmount(0))
	r.reject(b, "market", market, "buy", 100, templateAmount(0))
	if r.must(b, "token", token, "balanceOf", 0, EVMCallerAddress(b))[0].(*big.Int).Int64() != 10 {
		t.Fatal("atomic market token delivery failed")
	}
	if r.evmBalance(owner).Cmp(price) != 0 {
		t.Fatal("atomic market payment failed")
	}
	r.must(a, "market", market, "createOrder", 0, token, templateAmount(20), price)
	r.reject(b, "market", market, "cancel", 0, templateAmount(1))
	r.must(a, "market", market, "cancel", 0, templateAmount(1))
	r.reject(a, "market", market, "cancel", 0, templateAmount(1))
	if _, err := r.execute(a, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: 100}); err != nil {
		t.Fatal(err)
	}
}

func (r *templateRealm) evmBalance(address common.Address) *big.Int {
	r.t.Helper()
	world, _, err := decodeEVMWorld(r.inv.Accounts[0].Data)
	if err != nil {
		r.t.Fatal(err)
	}
	for _, account := range world.Accounts {
		if account.Address == address {
			return new(big.Int).SetBytes(account.Balance[:])
		}
	}
	return new(big.Int)
}
func (r *templateRealm) nextFactoryAddress() common.Address {
	r.t.Helper()
	world, _, err := decodeEVMWorld(r.inv.Accounts[0].Data)
	if err != nil {
		r.t.Fatal(err)
	}
	for _, account := range world.Accounts {
		if account.Address == r.factory {
			return crypto.CreateAddress(r.factory, account.Nonce)
		}
	}
	r.t.Fatal("factory missing")
	return common.Address{}
}
func templateAirdropLeaf(r *templateRealm, contract common.Address, campaign common.Hash, index uint64, recipient common.Address, amount *big.Int, expiry uint64) common.Hash {
	var data []byte
	data = append(data, crypto.Keccak256([]byte("superfast.native.airdrop.leaf.v1"))...)
	for _, word := range [][]byte{EVMChainID(r.inv.ChainID, r.inv.ProgramID, r.inv.Accounts[0].Address).Bytes(), contract.Bytes(), campaign[:], new(big.Int).SetUint64(index).Bytes(), recipient.Bytes(), amount.Bytes(), new(big.Int).SetUint64(expiry).Bytes()} {
		data = append(data, common.LeftPadBytes(word, 32)...)
	}
	return crypto.Keccak256Hash(crypto.Keccak256(data))
}
func templateMerkleParent(a, b common.Hash) common.Hash {
	if bytes.Compare(a[:], b[:]) > 0 {
		a, b = b, a
	}
	return crypto.Keccak256Hash(a[:], b[:])
}

func TestSolidityNativeMerkleAirdropAndVestingNeverMint(t *testing.T) {
	r := newTemplateRealm(t)
	a, b, c := testAddress(183), testAddress(184), testAddress(185)
	owner, recipient, other := EVMCallerAddress(a), EVMCallerAddress(b), EVMCallerAddress(c)
	now := uint64(r.inv.Sysvars.Clock.UnixTimestamp)
	expiry := now + 100
	campaign := crypto.Keccak256Hash([]byte("fixed-campaign"))
	predicted := r.nextFactoryAddress()
	one := new(big.Int).Mul(templateAmount(100), templateAmount(1_000_000_000))
	two := new(big.Int).Mul(templateAmount(200), templateAmount(1_000_000_000))
	budget := new(big.Int).Add(new(big.Int).Set(one), two)
	leaf0 := templateAirdropLeaf(r, predicted, campaign, 0, recipient, one, expiry)
	leaf1 := templateAirdropLeaf(r, predicted, campaign, 1, other, two, expiry)
	root := templateMerkleParent(leaf0, leaf1)
	airdrop := r.deploy("native_airdrop", 300, root, campaign, budget, expiry, owner)
	if airdrop != predicted {
		t.Fatal("factory deployment address prediction failed")
	}
	r.reject(a, "native_airdrop", airdrop, "claim", 0, templateAmount(0), recipient, one, [][32]byte{leaf1})
	r.reject(b, "native_airdrop", airdrop, "claim", 0, templateAmount(0), recipient, new(big.Int).Add(one, templateAmount(1)), [][32]byte{leaf1})
	r.must(a, "native_airdrop", airdrop, "setPaused", 0, true)
	r.reject(b, "native_airdrop", airdrop, "claim", 0, templateAmount(0), recipient, one, [][32]byte{leaf1})
	r.must(a, "native_airdrop", airdrop, "setPaused", 0, false)
	r.must(b, "native_airdrop", airdrop, "claim", 0, templateAmount(0), recipient, one, [][32]byte{leaf1})
	r.reject(b, "native_airdrop", airdrop, "claim", 0, templateAmount(0), recipient, one, [][32]byte{leaf1})
	if r.evmBalance(recipient).Cmp(one) != 0 {
		t.Fatal("airdrop recipient did not receive exact native-backed wei")
	}
	clone := r.deploy("native_airdrop", 300, root, campaign, budget, expiry, owner)
	r.reject(b, "native_airdrop", clone, "claim", 0, templateAmount(0), recipient, one, [][32]byte{leaf1})
	cross := newTemplateRealm(t, "different-chain")
	foreign := cross.deploy("native_airdrop", 300, root, campaign, budget, expiry, owner)
	cross.reject(b, "native_airdrop", foreign, "claim", 0, templateAmount(0), recipient, one, [][32]byte{leaf1})
	r.inv.Sysvars.Clock.UnixTimestamp = int64(expiry + 1)
	r.reject(c, "native_airdrop", airdrop, "claim", 0, templateAmount(1), other, two, [][32]byte{leaf0})
	r.must(a, "native_airdrop", airdrop, "recoverExpired", 0, owner)
	if r.evmBalance(owner).Cmp(two) != 0 {
		t.Fatal("expired campaign recovered claimed funds or lost its remainder")
	}
	if _, err := r.execute(b, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: 100}); err != nil {
		t.Fatal(err)
	}
	start := uint64(r.inv.Sysvars.Clock.UnixTimestamp)
	vesting := r.deploy("native_vesting", 360, recipient, start, uint64(12), uint64(36))
	r.reject(c, "native_vesting", vesting, "release", 0)
	r.inv.Sysvars.Clock.UnixTimestamp = int64(start + 12)
	r.reject(c, "native_vesting", vesting, "release", 0)
	r.inv.Sysvars.Clock.UnixTimestamp = int64(start + 30)
	r.must(c, "native_vesting", vesting, "release", 0)
	r.reject(c, "native_vesting", vesting, "release", 0)
	r.inv.Sysvars.Clock.UnixTimestamp = int64(start + 48)
	r.must(a, "native_vesting", vesting, "release", 0)
	r.reject(a, "native_vesting", vesting, "release", 0)
	if r.evmBalance(recipient).Cmp(new(big.Int).Mul(templateAmount(360), templateAmount(1_000_000_000))) != 0 {
		t.Fatal("vesting paid caller or exceeded fixed allocation")
	}
	if _, err := r.execute(b, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: 360}); err != nil {
		t.Fatal(err)
	}
}
