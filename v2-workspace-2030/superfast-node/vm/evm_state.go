package vm

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"math/big"
	"sort"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/state"
	"github.com/ethereum/go-ethereum/core/tracing"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/rlp"
	"github.com/holiman/uint256"
)

const MaxEVMStateSize = 1024 * 1024

type evmStorageSlot struct{ Key, Value common.Hash }
type evmStateAccount struct {
	Address common.Address
	Nonce   uint64
	Balance [32]byte
	Code    []byte
	Storage []evmStorageSlot
}

// One writable native account contains one EVM world. Sharing it provides CALL,
// CREATE/CREATE2 and atomic transactions without undeclared native account reads.
// Its fixed allocation also bounds decoding, snapshots and state writeback.
type evmWorld struct {
	Program         Address
	Realm           Address
	ChainID         [32]byte
	Root            common.Address
	BackingLamports uint64
	Accounts        []evmStateAccount
}

func decodeEVMWorld(data []byte) (evmWorld, bool, error) {
	if len(data) < 8 || len(data) > MaxEVMStateSize {
		return evmWorld{}, false, fmt.Errorf("%w: EVM state allocation must be 8..%d bytes", ErrInvalidAccount, MaxEVMStateSize)
	}
	if data[0] == 0 && bytes.Count(data, []byte{0}) == len(data) {
		return evmWorld{}, false, nil
	}
	if string(data[:4]) != "EVS1" {
		return evmWorld{}, false, fmt.Errorf("%w: invalid EVM state header", ErrInvalidAccount)
	}
	size := uint64(binary.LittleEndian.Uint32(data[4:]))
	if size > uint64(len(data)-8) {
		return evmWorld{}, false, fmt.Errorf("%w: invalid EVM state length", ErrInvalidAccount)
	}
	padding := data[8+size:]
	if bytes.Count(padding, []byte{0}) != len(padding) {
		return evmWorld{}, false, fmt.Errorf("%w: nonzero EVM state padding", ErrInvalidAccount)
	}
	var world evmWorld
	if err := rlp.DecodeBytes(data[8:8+size], &world); err != nil {
		return evmWorld{}, false, fmt.Errorf("%w: decode EVM state: %v", ErrInvalidAccount, err)
	}
	if world.Root == (common.Address{}) {
		return evmWorld{}, false, fmt.Errorf("%w: empty EVM root", ErrInvalidAccount)
	}
	for index, account := range world.Accounts {
		if index > 0 && bytes.Compare(world.Accounts[index-1].Address[:], account.Address[:]) >= 0 {
			return evmWorld{}, false, fmt.Errorf("%w: unordered EVM accounts", ErrInvalidAccount)
		}
		if len(account.Code) > 24576 {
			return evmWorld{}, false, fmt.Errorf("%w: oversized EVM code", ErrInvalidAccount)
		}
		for slotIndex, slot := range account.Storage {
			if slot.Value == (common.Hash{}) || slotIndex > 0 && bytes.Compare(account.Storage[slotIndex-1].Key[:], slot.Key[:]) >= 0 {
				return evmWorld{}, false, fmt.Errorf("%w: unordered or empty EVM storage", ErrInvalidAccount)
			}
		}
	}
	if err := world.validateBacking(); err != nil {
		return evmWorld{}, false, err
	}
	return world, true, nil
}

func (world evmWorld) encode(size int) ([]byte, error) {
	if err := world.validateBacking(); err != nil {
		return nil, err
	}
	payload, err := rlp.EncodeToBytes(world)
	if err != nil {
		return nil, err
	}
	if size < 8 || size > MaxEVMStateSize || len(payload) > size-8 {
		return nil, fmt.Errorf("%w: EVM state requires %d bytes, allocated %d", ErrInvalidAccount, len(payload)+8, size)
	}
	data := make([]byte, size)
	copy(data, "EVS1")
	binary.LittleEndian.PutUint32(data[4:], uint32(len(payload)))
	copy(data[8:], payload)
	return data, nil
}

func (world evmWorld) validateBacking() error {
	total := new(big.Int)
	for _, account := range world.Accounts {
		total.Add(total, new(big.Int).SetBytes(account.Balance[:]))
	}
	want := new(big.Int).Mul(new(big.Int).SetUint64(world.BackingLamports), big.NewInt(1_000_000_000))
	// EVM SELFDESTRUCT may burn value. Burned dust remains locked in backing;
	// balances must never exceed reserves and withdrawals debit actual balances.
	if total.Cmp(want) > 0 {
		return fmt.Errorf("%w: EVM balances do not match native backing", ErrInvalidAccount)
	}
	return nil
}

// Geth supplies journalling, nested-call rollback, refunds, transient storage,
// access lists and selfdestruct semantics. Only persistent keys are tracked here.
type evmStateDB struct {
	*state.StateDB
	keys map[common.Address]map[common.Hash]struct{}
}

func newEVMStateDB(world evmWorld) (*evmStateDB, error) {
	database, err := state.New(types.EmptyRootHash, state.NewDatabaseForTesting())
	if err != nil {
		return nil, err
	}
	result := &evmStateDB{StateDB: database, keys: make(map[common.Address]map[common.Hash]struct{})}
	for _, account := range world.Accounts {
		result.touch(account.Address)
		database.CreateAccount(account.Address)
		database.SetNonce(account.Address, account.Nonce, tracing.NonceChangeUnspecified)
		database.SetBalance(account.Address, new(uint256.Int).SetBytes(account.Balance[:]), tracing.BalanceChangeUnspecified)
		database.SetCode(account.Address, account.Code, tracing.CodeChangeUnspecified)
		for _, slot := range account.Storage {
			result.SetState(account.Address, slot.Key, slot.Value)
		}
	}
	// Seeded values must be committed originals for correct SSTORE gas/refunds.
	database.Finalise(evmChainConfig(big.NewInt(1)).Rules(new(big.Int), true, 0))
	return result, nil
}

func (database *evmStateDB) touch(address common.Address) {
	if _, exists := database.keys[address]; !exists {
		database.keys[address] = make(map[common.Hash]struct{})
	}
}
func (database *evmStateDB) CreateAccount(address common.Address) {
	database.touch(address)
	database.StateDB.CreateAccount(address)
}
func (database *evmStateDB) CreateContract(address common.Address) {
	database.touch(address)
	database.StateDB.CreateContract(address)
}
func (database *evmStateDB) AddBalance(address common.Address, amount *uint256.Int, reason tracing.BalanceChangeReason) uint256.Int {
	database.touch(address)
	return database.StateDB.AddBalance(address, amount, reason)
}
func (database *evmStateDB) SubBalance(address common.Address, amount *uint256.Int, reason tracing.BalanceChangeReason) uint256.Int {
	database.touch(address)
	return database.StateDB.SubBalance(address, amount, reason)
}
func (database *evmStateDB) SetNonce(address common.Address, nonce uint64, reason tracing.NonceChangeReason) {
	database.touch(address)
	database.StateDB.SetNonce(address, nonce, reason)
}
func (database *evmStateDB) SetCode(address common.Address, code []byte, reason tracing.CodeChangeReason) []byte {
	database.touch(address)
	return database.StateDB.SetCode(address, code, reason)
}
func (database *evmStateDB) SetState(address common.Address, key, value common.Hash) common.Hash {
	database.touch(address)
	database.keys[address][key] = struct{}{}
	return database.StateDB.SetState(address, key, value)
}

func (database *evmStateDB) export(world evmWorld) evmWorld {
	world.Accounts = nil
	for address, keys := range database.keys {
		if !database.Exist(address) {
			continue
		}
		account := evmStateAccount{Address: address, Nonce: database.GetNonce(address), Balance: database.GetBalance(address).Bytes32(), Code: append([]byte(nil), database.GetCode(address)...)}
		for key := range keys {
			value := database.GetState(address, key)
			if value != (common.Hash{}) {
				account.Storage = append(account.Storage, evmStorageSlot{Key: key, Value: value})
			}
		}
		sort.Slice(account.Storage, func(i, j int) bool { return bytes.Compare(account.Storage[i].Key[:], account.Storage[j].Key[:]) < 0 })
		world.Accounts = append(world.Accounts, account)
	}
	sort.Slice(world.Accounts, func(i, j int) bool {
		return bytes.Compare(world.Accounts[i].Address[:], world.Accounts[j].Address[:]) < 0
	})
	return world
}
