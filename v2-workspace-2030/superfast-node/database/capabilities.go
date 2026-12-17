package database

// Getter reads a single committed value. Related multi-key reads must use a
// Snapshotter instead of composing independently timed Get calls.
type Getter interface {
	Get(table Table, key []byte) ([]byte, error)
}

type Putter interface {
	Put(table Table, key, value []byte) error
}

type PrefixReader interface {
	PrefixQuery(table Table, prefix []byte) ([]KeyValue, error)
}

// Snapshotter opens a consistent, read-only view. The caller closes that view;
// it does not receive permission to close or reconfigure the underlying store.
type Snapshotter interface {
	BeginReadTransaction() (ReadTransaction, error)
}

// AtomicWriter publishes all operations together, or publishes none on failure.
// The engine opened with WAL and SyncWrites must durably synchronize the batch
// before returning success. Splitting this call or calling Flush later is not an
// equivalent contract for consensus safety journals or ledger commits.
type AtomicWriter interface {
	DataTransaction(operations []DBOperation) error
}

// LedgerReader contains only the reads used by the ledger. Snapshotter remains
// the boundary for coherent index/block/state reads.
type LedgerReader interface {
	Getter
	Snapshotter
	PrefixReader
	IsEmpty(table Table) (bool, error)
	BatchGet(table Table, keys [][]byte) ([][]byte, error)
	PageKeyByPrefixReverse(table Table, prefix []byte, pageSize int, lastKey []byte) (PageResult, error)
}

// LedgerStore deliberately excludes Close, migration, compaction, cache tuning,
// table clearing and reinitialization. The runtime owns the store's lifetime.
type LedgerStore interface {
	LedgerReader
	Putter
	AtomicWriter
}

type PeerStore interface {
	Snapshotter
	AtomicWriter
	Delete(table Table, key []byte) error
}

// Store is the node's running data path, including retained historical replay
// operations. Opening/closing and operational maintenance are separate powers.
type Store interface {
	LedgerStore
	PeerStore
	Update(table Table, key, value []byte) error
	BatchDelete(table Table, keys [][]byte) error
	IterateByPrefix(table Table, prefix []byte, handler KeyValueHandler) error
	PrefixQueryReverseWithLimit(table Table, prefix []byte, limit int) ([]KeyValue, error)
	Flush() error
}

type Closer interface{ Close() error }

// ManagedStore belongs only to the runtime resource owner. Subsystems receive
// Store or narrower capabilities rather than the close authority.
type ManagedStore interface {
	Store
	Closer
}

type Initializer interface {
	CreateDatabase(config DatabaseConfig) error
	CloseDatabase() error
	EnableWAL(enable bool) error
}

type Migrator interface {
	RegisterMigration(migration Migration) error
	Migrate() error
	SchemaVersion() (uint64, error)
	MigrationHistory() ([]MigrationRecord, error)
}

type Maintenance interface {
	Flush() error
	Compact(start, limit []byte) error
	Checkpoint(destDir string) error
	ListAllTables() ([]string, error)
	CheckHealth() error
}

type CacheManager interface {
	ClearCache(table Table) error
	SetCachePolicy(table Table, ttlMillis int64, maxSize int) error
	RefreshCache(table Table, key []byte) error
}

// Queries is the compatibility query surface. New consumers should request
// Getter, Snapshotter or a domain-specific read capability instead.
type Queries interface {
	LedgerReader
	Exists(table Table, key []byte) (bool, error)
	Count(table Table) (int, error)
	CountByPrefix(table Table, prefix []byte) (int, error)
	Page(table Table, pageSize int, lastKey []byte) (PageResult, error)
	PageByPrefix(table Table, prefix []byte, pageSize int, lastKey []byte) (PageResult, error)
	PageKey(table Table, pageSize int, lastKey []byte) (PageResult, error)
	PageKeyByPrefix(table Table, prefix []byte, pageSize int, lastKey []byte) (PageResult, error)
	ExistsByPrefix(table Table, prefix []byte) (bool, error)
	PrefixQueryWithLimit(table Table, prefix []byte, limit int) ([]KeyValue, error)
	PrefixQueryReverse(table Table, prefix []byte) ([]KeyValue, error)
	PrefixQueryReverseWithLimit(table Table, prefix []byte, limit int) ([]KeyValue, error)
	RangeQuery(table Table, startKey, endKey []byte) ([]KeyValue, error)
	RangeQueryWithLimit(table Table, startKey, endKey []byte, limit int) ([]KeyValue, error)
	RangeQueryReverse(table Table, startKey, endKey []byte) ([]KeyValue, error)
	RangeQueryReverseWithLimit(table Table, startKey, endKey []byte, limit int) ([]KeyValue, error)
	First(table Table) (*KeyValue, error)
	Last(table Table) (*KeyValue, error)
	FirstByPrefix(table Table, prefix []byte) (*KeyValue, error)
	LastByPrefix(table Table, prefix []byte) (*KeyValue, error)
	Keys(table Table) ([][]byte, error)
	KeysByPrefix(table Table, prefix []byte) ([][]byte, error)
	Values(table Table) ([][]byte, error)
	ValuesByPrefix(table Table, prefix []byte) ([][]byte, error)
	Iterate(table Table, handler KeyValueHandler) error
}

type IntegerKeys interface {
	ExistsInt(table Table, key int) (bool, error)
	ExistsInt64(table Table, key int64) (bool, error)
	PutInt(table Table, key int, value []byte) error
	PutInt64(table Table, key int64, value []byte) error
	UpdateInt(table Table, key int, value []byte) error
	UpdateInt64(table Table, key int64, value []byte) error
	DeleteInt(table Table, key int) error
	DeleteInt64(table Table, key int64) error
	GetInt(table Table, key int) ([]byte, error)
	GetInt64(table Table, key int64) ([]byte, error)
}

type TableEditor interface {
	Insert(table Table, key, value []byte) error
	BatchInsert(table Table, keys, values [][]byte) error
	BatchUpdate(table Table, keys, values [][]byte) error
	BatchDeleteRange(table Table, startKey, endKey []byte) error
	DeleteByPrefix(table Table, prefix []byte) error
	ClearTable(table Table) error
}

// TransactionBuilder retains the historical staged-write API. Consensus uses
// AtomicWriter directly so its durable operation boundary stays explicit.
type TransactionBuilder interface {
	BeginTransaction() (string, error)
	CommitTransaction(transactionID string) error
	RollbackTransaction(transactionID string) error
	AddToTransaction(transactionID string, operation DBOperation) error
}
