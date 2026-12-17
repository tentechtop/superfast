package vm

import (
	"bytes"
	"math/big"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/structure"
)

func TestEVMERC1155OpenZeppelin(t *testing.T) {
	r := newIntegrationRealm(t)
	a, b, c := testAddress(183), testAddress(184), testAddress(185)
	owner, bob, operator := EVMCallerAddress(a), EVMCallerAddress(b), EVMCallerAddress(c)
	token := r.deployFixture("MultiToken")
	receiver := r.deployFixture("MultiReceiver")
	id, other := big.NewInt(1), big.NewInt(2)
	r.subtest("interfaces_and_metadata", func(t *testing.T) {
		for _, id := range [][4]byte{{0x01, 0xff, 0xc9, 0xa7}, {0xd9, 0xb6, 0x7a, 0x26}, {0x0e, 0x89, 0x34, 0x1c}} {
			if !r.must(a, "MultiToken", token, "supportsInterface", 0, id)[0].(bool) {
				t.Fatal("missing ERC1155 interface")
			}
		}
		if r.must(a, "MultiToken", token, "supportsInterface", 0, [4]byte{0xff, 0xff, 0xff, 0xff})[0].(bool) {
			t.Fatal("invalid ERC165 interface")
		}
		if r.must(a, "MultiToken", token, "uri", 0, id)[0].(string) != "ipfs://superfast-test/{id}.json" {
			t.Fatal("metadata")
		}
	})
	r.subtest("mint_batch_balances_and_events", func(t *testing.T) {
		_, result, err := r.call(a, "MultiToken", token, "mintBatch", 0, owner, []*big.Int{id, other}, []*big.Int{big.NewInt(100), big.NewInt(200)})
		if err != nil || len(result.EVMEvents) != 1 {
			t.Fatalf("mintBatch %v %+v", err, result)
		}
		event := result.EVMEvents[0]
		if common.Hash(event.Topics[0]) != crypto.Keccak256Hash([]byte("TransferBatch(address,address,address,uint256[],uint256[])")) || event.Address != [20]byte(token) {
			t.Fatal("batch log identity")
		}
		values, err := r.abis["MultiToken"].Events["TransferBatch"].Inputs.NonIndexed().Unpack(event.Data)
		if err != nil || len(values[0].([]*big.Int)) != 2 || values[1].([]*big.Int)[1].Int64() != 200 {
			t.Fatal("batch event ABI", err)
		}
		balances := r.must(a, "MultiToken", token, "balanceOfBatch", 0, []common.Address{owner, owner}, []*big.Int{id, other})[0].([]*big.Int)
		requireNumber(t, balances[0], 100)
		requireNumber(t, balances[1], 200)
		r.rejectFixture(b, "MultiToken", token, "mint", bob, id, big.NewInt(1))
		r.rejectFixture(a, "MultiToken", token, "mintBatch", owner, []*big.Int{id}, []*big.Int{})
	})
	r.subtest("operator_approval_revoke_and_atomic_batch", func(t *testing.T) {
		r.rejectFixture(c, "MultiToken", token, "safeTransferFrom", owner, bob, id, big.NewInt(10), []byte{})
		r.must(a, "MultiToken", token, "setApprovalForAll", 0, operator, true)
		r.must(c, "MultiToken", token, "safeBatchTransferFrom", 0, owner, bob, []*big.Int{id, other}, []*big.Int{big.NewInt(10), big.NewInt(20)}, []byte("batch"))
		requireNumber(t, r.number("MultiToken", token, "balanceOf", bob, id), 10)
		r.rejectFixture(c, "MultiToken", token, "safeBatchTransferFrom", owner, bob, []*big.Int{id, other}, []*big.Int{big.NewInt(1), big.NewInt(9999)}, []byte{})
		r.rejectFixture(c, "MultiToken", token, "safeBatchTransferFrom", owner, bob, []*big.Int{id}, []*big.Int{}, []byte{})
		r.must(a, "MultiToken", token, "setApprovalForAll", 0, operator, false)
		r.rejectFixture(c, "MultiToken", token, "burn", owner, id, big.NewInt(1))
		r.rejectFixture(a, "MultiToken", token, "safeTransferFrom", owner, common.Address{}, id, big.NewInt(1), []byte{})
	})
	r.subtest("receiver_acceptance_rejection_and_callback_state", func(t *testing.T) {
		for _, mode := range []uint8{1, 2} {
			r.must(a, "MultiReceiver", receiver, "configure", 0, mode)
			r.rejectFixture(a, "MultiToken", token, "safeTransferFrom", owner, receiver, id, big.NewInt(3), []byte{})
			r.rejectFixture(a, "MultiToken", token, "safeBatchTransferFrom", owner, receiver, []*big.Int{id, other}, []*big.Int{big.NewInt(3), big.NewInt(4)}, []byte{})
			requireNumber(t, r.number("MultiReceiver", receiver, "received"), 0)
		}
		r.rejectFixture(a, "MultiToken", token, "safeTransferFrom", owner, token, id, big.NewInt(1), []byte{})
		r.must(a, "MultiReceiver", receiver, "configure", 0, uint8(0))
		r.must(a, "MultiToken", token, "safeTransferFrom", 0, owner, receiver, id, big.NewInt(3), []byte("callback"))
		requireNumber(t, r.number("MultiReceiver", receiver, "seenBalance"), 3)
		if r.must(a, "MultiReceiver", receiver, "operator", 0)[0].(common.Address) != owner {
			t.Fatal("callback operator")
		}
		if r.must(a, "MultiReceiver", receiver, "dataHash", 0)[0].([32]byte) != [32]byte(crypto.Keccak256Hash([]byte("callback"))) {
			t.Fatal("callback data")
		}
		r.must(a, "MultiToken", token, "safeBatchTransferFrom", 0, owner, receiver, []*big.Int{id, other}, []*big.Int{big.NewInt(2), big.NewInt(4)}, []byte{})
		requireNumber(t, r.number("MultiReceiver", receiver, "received"), 9)
		r.must(a, "MultiReceiver", receiver, "configure", 0, uint8(3))
		r.must(a, "MultiToken", token, "safeTransferFrom", 0, owner, receiver, id, big.NewInt(7), []byte{})
		requireNumber(t, r.number("MultiToken", token, "balanceOf", receiver, id), 5)
		r.must(b, "MultiToken", token, "burn", 0, bob, id, big.NewInt(4))
		requireNumber(t, r.number("MultiToken", token, "totalSupply0", id), 96)
	})
}

func TestEVMUUPSProxyUpgradeAndDelegatecall(t *testing.T) {
	r := newIntegrationRealm(t)
	a, b := testAddress(183), testAddress(184)
	v1 := r.deployFixture("UpgradeV1")
	v2 := r.deployFixture("UpgradeV2")
	wrong := r.deployFixture("UpgradeWrongUUID")
	proxy := r.deployFixture("FixtureProxy", v1, r.pack("UpgradeV1", "initialize", big.NewInt(42)))
	implementationSlot := crypto.Keccak256Hash([]byte("eip1967.proxy.implementation"))
	implementationSlot = common.BigToHash(new(big.Int).Sub(implementationSlot.Big(), big.NewInt(1)))
	assertImplementation := func(want common.Address) {
		t.Helper()
		world, _, err := decodeEVMWorld(r.inv.Accounts[0].Data)
		if err != nil {
			t.Fatal(err)
		}
		for _, account := range world.Accounts {
			if account.Address == proxy {
				for _, slot := range account.Storage {
					if slot.Key == implementationSlot && common.BytesToAddress(slot.Value[:]) == want {
						return
					}
				}
			}
		}
		t.Fatal("incorrect ERC1967 implementation slot")
	}
	r.subtest("initialized_storage_and_delegate_context", func(t *testing.T) {
		assertImplementation(v1)
		requireNumber(t, r.number("UpgradeV1", proxy, "value"), 42)
		requireNumber(t, r.number("UpgradeV1", v1, "value"), 0)
		values := r.must(a, "UpgradeV1", proxy, "context", 17)
		if values[0].(common.Address) != proxy || values[1].(common.Address) != EVMCallerAddress(a) || values[2].(*big.Int).Uint64() != 17_000_000_000 {
			t.Fatal("delegate context/value")
		}
		r.rejectFixture(a, "UpgradeV1", proxy, "initialize", big.NewInt(77))
		r.rejectFixture(a, "UpgradeV1", v1, "initialize", big.NewInt(77))
		r.rejectFixture(b, "UpgradeV1", proxy, "set", big.NewInt(77))
		r.rejectFixture(a, "UpgradeV1", proxy, "failAfterWrite")
		requireNumber(t, r.number("UpgradeV1", proxy, "value"), 42)
	})
	r.subtest("unauthorized_invalid_and_failed_migration_rollback", func(t *testing.T) {
		r.rejectFixture(b, "UpgradeV1", proxy, "upgradeToAndCall", v2, []byte{})
		r.rejectFixture(a, "UpgradeV1", v1, "upgradeToAndCall", v2, []byte{})
		r.rejectFixture(a, "UpgradeV1", proxy, "proxiableUUID")
		for _, candidate := range []common.Address{common.Address{}, EVMCallerAddress(b), wrong, proxy} {
			r.rejectFixture(a, "UpgradeV1", proxy, "upgradeToAndCall", candidate, []byte{})
		}
		r.rejectFixture(a, "UpgradeV1", proxy, "upgradeToAndCall", v2, r.pack("UpgradeV2", "failAfterWrite"))
		assertImplementation(v1)
		requireNumber(t, r.number("UpgradeV1", proxy, "version"), 1)
	})
	r.subtest("upgrade_preserves_storage_and_future_calls", func(t *testing.T) {
		_, result, err := r.call(a, "UpgradeV1", proxy, "upgradeToAndCall", 0, v2, r.pack("UpgradeV2", "migrate", big.NewInt(123)))
		if err != nil || len(result.EVMEvents) != 1 || result.EVMEvents[0].Address != [20]byte(proxy) {
			t.Fatal("upgrade event", err)
		}
		assertImplementation(v2)
		requireNumber(t, r.number("UpgradeV2", proxy, "version"), 2)
		requireNumber(t, r.number("UpgradeV2", proxy, "value"), 42)
		requireNumber(t, r.number("UpgradeV2", proxy, "extra"), 123)
		r.must(a, "UpgradeV2", proxy, "set", 0, big.NewInt(84))
		requireNumber(t, r.number("UpgradeV2", proxy, "value"), 84)
		requireNumber(t, r.number("UpgradeV2", v2, "value"), 0)
	})
}

func TestEVMCreate2AddressCollisionRevertAndSelfdestruct(t *testing.T) {
	r := newIntegrationRealm(t)
	a := testAddress(183)
	factory := r.deployFixture("Create2Factory")
	salt := crypto.Keccak256Hash([]byte("superfast-integration-salt"))
	code := r.code("Create2Child", big.NewInt(73), false)
	expected := crypto.CreateAddress2(factory, salt, crypto.Keccak256(code))
	r.subtest("deterministic_address_initcode_and_value", func(t *testing.T) {
		child := r.must(a, "Create2Factory", factory, "deploy", 11, [32]byte(salt), code)[0].(common.Address)
		if child != expected {
			t.Fatalf("CREATE2 address %s expected %s", child, expected)
		}
		requireNumber(t, r.number("Create2Child", child, "value"), 73)
		if r.must(a, "Create2Child", child, "creator", 0)[0].(common.Address) != factory {
			t.Fatal("constructor sender")
		}
	})
	r.subtest("collision_and_constructor_failure_rollback", func(t *testing.T) {
		r.rejectFixture(a, "Create2Factory", factory, "deploy", [32]byte(salt), code)
		if r.must(a, "Create2Factory", factory, "attempt", 0, [32]byte(salt), code)[0].(common.Address) != (common.Address{}) {
			t.Fatal("collision succeeded")
		}
		r.rejectFixture(a, "Create2Factory", factory, "deploy", [32]byte(salt), r.code("Create2Child", big.NewInt(73), true))
		requireNumber(t, r.number("Create2Factory", factory, "deployments"), 1)
		otherCode := r.code("Create2Child", big.NewInt(74), false)
		other := r.must(a, "Create2Factory", factory, "deploy", 0, [32]byte(salt), otherCode)[0].(common.Address)
		if other == expected || other != crypto.CreateAddress2(factory, salt, crypto.Keccak256(otherCode)) {
			t.Fatal("initcode hash not bound")
		}
	})
	r.subtest("cancun_selfdestruct_preserves_existing_code_and_collision", func(t *testing.T) {
		r.must(a, "Create2Child", expected, "destroy", 0, EVMCallerAddress(a))
		requireNumber(t, r.number("Create2Child", expected, "value"), 73)
		r.rejectFixture(a, "Create2Factory", factory, "deploy", [32]byte(salt), code)
		_, err := r.execute(a, structure.EVMInstruction{Operation: structure.EVMOperationWithdraw, ValueLamports: 11})
		if err != nil {
			t.Fatal("selfdestruct value backing", err)
		}
	})
}

func TestEVMTransientStorageDoesNotSurviveNativeTransactions(t *testing.T) {
	r := newIntegrationRealm(t)
	probe := r.deployFixture("PrecompileProbe")
	for i := int64(1); i <= 3; i++ {
		requireNumber(t, r.number("PrecompileProbe", probe, "transientRoundtrip", big.NewInt(i), false), 0)
	}
	before := append([]byte(nil), r.inv.Accounts[0].Data...)
	r.rejectFixture(testAddress(183), "PrecompileProbe", probe, "transientRoundtrip", big.NewInt(9), true)
	if !bytes.Equal(before, r.inv.Accounts[0].Data) {
		t.Fatal("transient storage persisted after revert")
	}
}
