package database

// DatabaseConfig 定义数据库配置 + 用于解耦存储引擎初始化参数。
type DatabaseConfig struct {
	Path      string
	Engine    EngineType
	Username  string
	Password  string
	MaxSizeMB int
	WAL       bool
	// SyncWrites fsyncs every write and batch before returning. Consensus vote
	// journals require both this option and WAL; WAL alone is not durable.
	SyncWrites bool
}

// EngineType 标识数据库引擎 + 用于运行期选择不同存储实现。
type EngineType string

const (
	// EnginePebble 标识 Pebble 引擎 + 兼容当前生产默认存储实现。
	EnginePebble EngineType = "pebble"
	// EngineLevelDB 标识 LevelDB 引擎 + 支持轻量级本地 KV 存储。
	EngineLevelDB EngineType = "leveldb"
)

// Table 标识逻辑 KV 表 + 用于隔离不同业务数据命名空间。
type Table uint16

const (
	// TableAll 标识全部表 + 仅用于缓存等全局操作。
	TableAll Table = 0

	// TableAccount 存储账户数据 + 用于维护账户状态。
	TableAccount Table = 1
	// TableChain 存储链数据 + 用于维护主链元信息。
	TableChain Table = 2
	// TableBlock 存储区块数据 + 用于按哈希读取完整区块。
	TableBlock Table = 3
	// TablePeer 存储节点数据 + 用于维护 P2P 节点信息。
	TablePeer Table = 4
	// TableHeightToHash 存储高度到哈希映射 + 用于按高度定位区块。
	TableHeightToHash Table = 5
	// TableUTXO 存储未花费输出 + 用于交易校验和余额查询。
	TableUTXO Table = 6
	// TableTxToBlock 存储交易到区块映射 + 用于按交易反查区块。
	TableTxToBlock Table = 7
	// TableAddrToUTXO 存储地址到 UTXO 映射 + 用于地址余额扫描。
	TableAddrToUTXO Table = 8
	// TableAddrToTx 存储地址到交易映射 + 用于地址交易历史查询。
	TableAddrToTx Table = 9
	// TableOrphan 存储孤块数据 + 用于链重组前的临时管理。
	TableOrphan Table = 10
	// TableBlockHeader 存储区块头 + 用于轻量级链校验。
	TableBlockHeader Table = 11
	// TableBlockBody 存储区块体 + 用于按需加载交易内容。
	TableBlockBody Table = 12
	// TableHashToHeight 存储哈希到高度映射 + 用于区块索引反查。
	TableHashToHeight Table = 13
	// TableHashToChainWork 存储哈希到链工作量映射 + 用于最佳链选择。
	TableHashToChainWork Table = 14
	// TableCheckpoint 存储检查点 + 用于快速恢复可信链状态。
	TableCheckpoint Table = 15

	// TableTest1 标识测试表一 + 用于数据库测试隔离。
	TableTest1 Table = 100
	// TableTest2 标识测试表二 + 用于数据库测试隔离。
	TableTest2 Table = 110
)

// TableMetadata 描述表元数据 + 用于日志、兼容和物理存储映射。
type TableMetadata struct {
	Table            Table
	Code             uint16
	ColumnFamilyName string
	CacheSizeMB      int64
	CacheTTLSeconds  int64
}

var tableMetadata = []TableMetadata{
	{Table: TableAccount, Code: uint16(TableAccount), ColumnFamilyName: "account"},
	{Table: TableChain, Code: uint16(TableChain), ColumnFamilyName: "chain"},
	{Table: TableBlock, Code: uint16(TableBlock), ColumnFamilyName: "TBLOCK"},
	{Table: TablePeer, Code: uint16(TablePeer), ColumnFamilyName: "peer"},
	{Table: TableHeightToHash, Code: uint16(TableHeightToHash), ColumnFamilyName: "height_to_hash"},
	{Table: TableUTXO, Code: uint16(TableUTXO), ColumnFamilyName: "utxo"},
	{Table: TableTxToBlock, Code: uint16(TableTxToBlock), ColumnFamilyName: "tx_to_block"},
	{Table: TableAddrToUTXO, Code: uint16(TableAddrToUTXO), ColumnFamilyName: "addr_to_utxo"},
	{Table: TableAddrToTx, Code: uint16(TableAddrToTx), ColumnFamilyName: "addr_to_tx"},
	{Table: TableOrphan, Code: uint16(TableOrphan), ColumnFamilyName: "orphan"},
	{Table: TableBlockHeader, Code: uint16(TableBlockHeader), ColumnFamilyName: "TBLOCK_HEADER"},
	{Table: TableBlockBody, Code: uint16(TableBlockBody), ColumnFamilyName: "TBLOCK_BODY"},
	{Table: TableHashToHeight, Code: uint16(TableHashToHeight), ColumnFamilyName: "HASH_TO_HEIGHT"},
	{Table: TableHashToChainWork, Code: uint16(TableHashToChainWork), ColumnFamilyName: "HASH_TO_CHAIN_WORK"},
	{Table: TableCheckpoint, Code: uint16(TableCheckpoint), ColumnFamilyName: "CHECKPOINT"},
	{Table: TableTest1, Code: uint16(TableTest1), ColumnFamilyName: "height_to_hash"},
	{Table: TableTest2, Code: uint16(TableTest2), ColumnFamilyName: "height_to_hash"},
}

func (t Table) Code() uint16 {
	return uint16(t)
}

func (t Table) Metadata() (TableMetadata, bool) {
	for _, metadata := range tableMetadata {
		if metadata.Table == t {
			return metadata, true
		}
	}
	return TableMetadata{}, false
}

func (t Table) ColumnFamilyName() string {
	metadata, ok := t.Metadata()
	if !ok {
		return ""
	}
	return metadata.ColumnFamilyName
}

func (t Table) String() string {
	return t.ColumnFamilyName()
}

// TableByCode 根据稳定编码查表 + 支持持久化 key 反查。
func TableByCode(code uint16) (Table, bool) {
	for _, metadata := range tableMetadata {
		if metadata.Code == code {
			return metadata.Table, true
		}
	}
	return 0, false
}

// AllTableMetadata 返回全部表元数据 + 保持声明顺序稳定。
func AllTableMetadata() []TableMetadata {
	tables := make([]TableMetadata, len(tableMetadata))
	copy(tables, tableMetadata)
	return tables
}

// PageResult 表示游标分页结果 + 用于大表分批扫描。
type PageResult struct {
	Data       [][]byte
	LastKey    []byte
	IsLastPage bool
}

// KeyValue 表示原始键值对 + 用于范围和前缀查询结果。
type KeyValue struct {
	Key   []byte
	Value []byte
}

// KeyValueHandler 处理迭代项 + 返回 false 可提前停止扫描。
type KeyValueHandler func(key []byte, value []byte) bool

// ReadTransaction 定义一致性读事务 + 所有读操作绑定同一底层快照。
type ReadTransaction interface {
	// Get 读取字节键值 + 在事务快照内保持可重复读。
	Get(table Table, key []byte) ([]byte, error)
	// Exists 判断字节键是否存在 + 在事务快照内保持可重复读。
	Exists(table Table, key []byte) (bool, error)
	// BatchGet 批量读取键值 + 使用同一快照避免跨 key 读到不同版本。
	BatchGet(table Table, keys [][]byte) ([][]byte, error)
	// Count 统计表记录数 + 使用同一快照避免并发写入影响结果。
	Count(table Table) (int, error)
	// CountByPrefix 统计前缀记录数 + 使用同一快照保持索引视图一致。
	CountByPrefix(table Table, prefix []byte) (int, error)
	// PrefixQuery 查询前缀键值 + 使用同一快照读取索引分组。
	PrefixQuery(table Table, prefix []byte) ([]KeyValue, error)
	// PrefixQueryWithLimit 限量查询前缀键值 + 使用同一快照控制扫描成本。
	PrefixQueryWithLimit(table Table, prefix []byte, limit int) ([]KeyValue, error)
	// RangeQuery 查询范围键值 + 使用同一快照读取有序 key 区间。
	RangeQuery(table Table, startKey []byte, endKey []byte) ([]KeyValue, error)
	// RangeQueryWithLimit 限量查询范围键值 + 使用同一快照控制扫描成本。
	RangeQueryWithLimit(table Table, startKey []byte, endKey []byte, limit int) ([]KeyValue, error)
	// First 读取表首个键值 + 使用同一快照获取最小 key 数据。
	First(table Table) (*KeyValue, error)
	// Last 读取表最后键值 + 使用同一快照获取最大 key 数据。
	Last(table Table) (*KeyValue, error)
	// Close 关闭读事务 + 释放底层快照避免阻塞压缩。
	Close() error
}

// OperationType 标识写操作类型 + 用于批量事务执行。
type OperationType uint8

const (
	// OperationInsert 标识插入操作 + 用于批量写入新键值。
	OperationInsert OperationType = iota + 1
	// OperationUpdate 标识更新操作 + 用于批量覆盖已有键值。
	OperationUpdate
	// OperationDelete 标识删除操作 + 用于批量移除已有键值。
	OperationDelete
)

// DBOperation 描述单个写操作 + 用于批量和事务提交。
type DBOperation struct {
	Table Table
	Key   []byte
	Value []byte
	Type  OperationType
}

// NewInsertOperation 创建插入操作 + 用于统一构造事务写入项。
func NewInsertOperation(table Table, key []byte, value []byte) DBOperation {
	return DBOperation{Table: table, Key: key, Value: value, Type: OperationInsert}
}

// NewUpdateOperation 创建更新操作 + 用于统一构造事务覆盖项。
func NewUpdateOperation(table Table, key []byte, value []byte) DBOperation {
	return DBOperation{Table: table, Key: key, Value: value, Type: OperationUpdate}
}

// NewDeleteOperation 创建删除操作 + 用于统一构造事务删除项。
func NewDeleteOperation(table Table, key []byte) DBOperation {
	return DBOperation{Table: table, Key: key, Type: OperationDelete}
}

// Database preserves the historical public API for external compatibility.
// Production consumers request Store, LedgerStore or a smaller capability.
type Database interface {
	ManagedStore
	Initializer
	Migrator
	Maintenance
	CacheManager
	Queries
	IntegerKeys
	TableEditor
	TransactionBuilder
}
