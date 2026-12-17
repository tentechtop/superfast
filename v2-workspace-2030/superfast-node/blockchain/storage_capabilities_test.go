package blockchain

import (
	"reflect"
	"testing"

	"superfast-node/database"
	"superfast-node/structure"
)

// These function assignments are compile-time architectural constraints. A
// helper cannot demand a full Database again without breaking its capability.
var (
	_ func(database.LedgerStore, GenesisConfig) (*Ledger, error)  = NewLedgerFromGenesis
	_ func(database.LedgerStore, GenesisConfig) (*Ledger, error)  = LoadOrCreateLedger
	_ func(database.Getter, string) (structure.Hash, bool, error) = readTransactionIndex
	_ func(database.Getter, uint64) (structure.Hash, bool, error) = readMainChainHashAtHeight
)

// This adapter intentionally implements only eight operations, without an
// embedded broad interface. Its existence proves Ledger can use a store which
// cannot migrate, compact, close, reinitialize or change WAL/cache settings.
type ledgerCapabilityFixture struct{ store database.LedgerStore }

func (fixture ledgerCapabilityFixture) Get(table database.Table, key []byte) ([]byte, error) {
	return fixture.store.Get(table, key)
}
func (fixture ledgerCapabilityFixture) Put(table database.Table, key, value []byte) error {
	return fixture.store.Put(table, key, value)
}
func (fixture ledgerCapabilityFixture) BeginReadTransaction() (database.ReadTransaction, error) {
	return fixture.store.BeginReadTransaction()
}
func (fixture ledgerCapabilityFixture) DataTransaction(operations []database.DBOperation) error {
	return fixture.store.DataTransaction(operations)
}
func (fixture ledgerCapabilityFixture) PrefixQuery(table database.Table, prefix []byte) ([]database.KeyValue, error) {
	return fixture.store.PrefixQuery(table, prefix)
}
func (fixture ledgerCapabilityFixture) IsEmpty(table database.Table) (bool, error) {
	return fixture.store.IsEmpty(table)
}
func (fixture ledgerCapabilityFixture) BatchGet(table database.Table, keys [][]byte) ([][]byte, error) {
	return fixture.store.BatchGet(table, keys)
}
func (fixture ledgerCapabilityFixture) PageKeyByPrefixReverse(table database.Table, prefix []byte, size int, key []byte) (database.PageResult, error) {
	return fixture.store.PageKeyByPrefixReverse(table, prefix, size, key)
}

var _ database.LedgerStore = ledgerCapabilityFixture{}

func TestLedgerAcceptsOnlyDataCapabilities(t *testing.T) {
	field, found := reflect.TypeFor[Ledger]().FieldByName("db")
	if !found || field.Type != reflect.TypeFor[database.LedgerStore]() {
		t.Fatal("Ledger regained broad store authority")
	}
	for _, engine := range []database.EngineType{database.EnginePebble, database.EngineLevelDB} {
		t.Run(string(engine), func(t *testing.T) {
			store, err := database.OpenStore(database.DatabaseConfig{Path: t.TempDir(), Engine: engine, WAL: true, SyncWrites: true})
			if err != nil {
				t.Fatal(err)
			}
			defer store.Close()
			capabilities := ledgerCapabilityFixture{store: store}
			ledger, err := LoadOrCreateLedger(capabilities, testGenesis(t))
			if err != nil {
				t.Fatal(err)
			}
			ids, hash := commitIndexTestTransactions(t, ledger, 1, "minimal-store-contract")
			ledger = mustReloadIndexLedgerFromCapabilities(t, capabilities)
			_, storedHash, found, err := ledger.TransactionByID(ids[0])
			if err != nil || !found || storedHash != hash {
				t.Fatalf("minimal capabilities lost committed data: %v, %v", found, err)
			}
		})
	}
}

func mustReloadIndexLedgerFromCapabilities(t *testing.T, store database.LedgerStore) *Ledger {
	t.Helper()
	ledger, err := LoadOrCreateLedger(store, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	return ledger
}

type getOnlyIndex struct{ hash structure.Hash }

func (index getOnlyIndex) Get(database.Table, []byte) ([]byte, error) {
	return append([]byte(nil), index.hash[:]...), nil
}

func TestIndexReadHelpersAcceptGetterWithoutSnapshotOrWriteAuthority(t *testing.T) {
	input := getOnlyIndex{hash: structure.Hash{7}}
	actual, found, err := readTransactionIndex(input, "transaction")
	if err != nil || !found || actual != input.hash {
		t.Fatalf("point helper needs excess permissions: %v, %v", found, err)
	}
	actual, found, err = readMainChainHashAtHeight(input, 1)
	if err != nil || !found || actual != input.hash {
		t.Fatalf("height helper needs excess permissions: %v, %v", found, err)
	}
}
