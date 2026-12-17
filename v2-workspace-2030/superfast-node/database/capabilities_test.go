package database

import (
	"bytes"
	"reflect"
	"sort"
	"strings"
	"testing"
)

func TestConsumerCapabilitiesExcludeOperationalAuthority(t *testing.T) {
	for _, consumer := range []reflect.Type{
		reflect.TypeFor[LedgerStore](), reflect.TypeFor[Store](), reflect.TypeFor[PeerStore](),
	} {
		for _, operation := range []string{"Close", "CloseDatabase", "CreateDatabase", "EnableWAL", "Migrate", "RegisterMigration", "Compact", "Checkpoint", "ClearTable", "SetCachePolicy", "GetInt", "BeginTransaction"} {
			if _, exists := consumer.MethodByName(operation); exists {
				t.Errorf("%s unexpectedly exposes %s", consumer, operation)
			}
		}
	}
	for _, operation := range []string{"Put", "Delete", "DataTransaction", "Close"} {
		if _, exists := reflect.TypeFor[LedgerReader]().MethodByName(operation); exists {
			t.Errorf("ledger read capability exposes %s", operation)
		}
	}
	if reflect.TypeFor[LedgerStore]().Implements(reflect.TypeFor[Closer]()) || reflect.TypeFor[Store]().Implements(reflect.TypeFor[Migrator]()) {
		t.Fatal("runtime data consumers gained resource-owner authority")
	}
	if !reflect.TypeFor[ManagedStore]().Implements(reflect.TypeFor[Closer]()) {
		t.Fatal("the runtime resource owner lost Close")
	}
}

func TestCompatibilityDatabasePreservesHistoricalMethodSet(t *testing.T) {
	// Public consumers outside this project may still compile against this API.
	// Freeze its names while internal consumers migrate to small capabilities.
	want := strings.Fields(`AddToTransaction BatchDelete BatchDeleteRange BatchGet BatchInsert BatchUpdate BeginReadTransaction BeginTransaction CheckHealth Checkpoint ClearCache ClearTable Close CloseDatabase CommitTransaction Compact Count CountByPrefix CreateDatabase DataTransaction Delete DeleteByPrefix DeleteInt DeleteInt64 EnableWAL Exists ExistsByPrefix ExistsInt ExistsInt64 First FirstByPrefix Flush Get GetInt GetInt64 Insert IsEmpty Iterate IterateByPrefix Keys KeysByPrefix Last LastByPrefix ListAllTables Migrate MigrationHistory Page PageByPrefix PageKey PageKeyByPrefix PageKeyByPrefixReverse PrefixQuery PrefixQueryReverse PrefixQueryReverseWithLimit PrefixQueryWithLimit Put PutInt PutInt64 RangeQuery RangeQueryReverse RangeQueryReverseWithLimit RangeQueryWithLimit RefreshCache RegisterMigration RollbackTransaction SchemaVersion SetCachePolicy Update UpdateInt UpdateInt64 Values ValuesByPrefix`)
	typeOf := reflect.TypeFor[Database]()
	got := make([]string, typeOf.NumMethod())
	for index := range got {
		got[index] = typeOf.Method(index).Name
	}
	sort.Strings(want)
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("historical database API changed:\ngot  %v\nwant %v", got, want)
	}
}

func TestOpenStorePreservesSyncWritesAndAtomicBatchAcrossReopen(t *testing.T) {
	if store, err := OpenStore(DatabaseConfig{Path: t.TempDir(), WAL: false, SyncWrites: true}); err == nil || store != nil {
		t.Fatal("narrow factory accepted SyncWrites without WAL")
	}
	for _, engine := range []EngineType{EnginePebble, EngineLevelDB} {
		t.Run(string(engine), func(t *testing.T) {
			config := DatabaseConfig{Path: t.TempDir(), Engine: engine, WAL: true, SyncWrites: true}
			store, err := OpenStore(config)
			if err != nil {
				t.Fatal(err)
			}
			defer func() {
				if store != nil {
					store.Close()
				}
			}()
			key := []byte("atomic-capability")
			before, after := []byte("before"), []byte("after")
			if err := store.DataTransaction([]DBOperation{
				NewUpdateOperation(TableBlock, key, before),
				NewUpdateOperation(TableAccount, key, before),
				NewUpdateOperation(TableTxToBlock, key, before),
				NewUpdateOperation(TableChain, key, before),
			}); err != nil {
				t.Fatal(err)
			}
			snapshot, err := store.BeginReadTransaction()
			if err != nil {
				t.Fatal(err)
			}
			if err := store.DataTransaction([]DBOperation{
				NewUpdateOperation(TableBlock, key, []byte("must not leak")),
				NewUpdateOperation(TableAll, key, []byte("invalid table")),
			}); err == nil {
				t.Fatal("invalid atomic batch succeeded")
			}
			if value, err := store.Get(TableBlock, key); err != nil || !bytes.Equal(value, before) {
				t.Fatalf("failed batch published a partial write: %q, %v", value, err)
			}
			operations := make([]DBOperation, 0, 4)
			for _, table := range []Table{TableBlock, TableAccount, TableTxToBlock, TableChain} {
				operations = append(operations, NewUpdateOperation(table, key, after))
			}
			if err := store.DataTransaction(operations); err != nil {
				t.Fatal(err)
			}
			for _, table := range []Table{TableBlock, TableAccount, TableTxToBlock, TableChain} {
				if value, err := snapshot.Get(table, key); err != nil || !bytes.Equal(value, before) {
					t.Fatalf("read capability mixed commit versions: %q, %v", value, err)
				}
			}
			if err := snapshot.Close(); err != nil {
				t.Fatal(err)
			}
			if err := store.Close(); err != nil {
				t.Fatal(err)
			}
			store, err = OpenStore(config)
			if err != nil {
				t.Fatal(err)
			}
			for _, table := range []Table{TableBlock, TableAccount, TableTxToBlock, TableChain} {
				if value, err := store.Get(table, key); err != nil || !bytes.Equal(value, after) {
					t.Fatalf("committed value did not survive reopen: %q, %v", value, err)
				}
			}
		})
	}
}
