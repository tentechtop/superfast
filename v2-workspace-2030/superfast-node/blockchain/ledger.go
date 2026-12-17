package blockchain

import (
	"fmt"
	"log/slog"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
	"superfast-node/utils"
	"sync"
	"sync/atomic"
)

var (
	chainHeadKey        = []byte("pos/head")
	qcKeyPrefix         = []byte("qc/")
	qcBlockKeyPrefix    = []byte("qc-block/")
	rewardedQCKeyPrefix = []byte("rewarded-qc-slot/")
	stateKeyPrefix      = []byte("state/")
)

const DefaultFinalityDepth = uint64(2)

const genesisBuiltinProgramLamports = uint64(10_000_000)

// Ledger 保存链账本状态 + 统一提交区块、账户和 QC，避免业务散落在 cmd。
type Ledger struct {
	hotStuff2Finality     bool
	mutex                 sync.RWMutex
	db                    database.LedgerStore
	logger                *slog.Logger
	head                  Head
	publication           atomic.Pointer[ledgerPublication]
	proofVerifier         consensus.HotStuff2ProofVerifier
	state                 consensus.ChainState
	committedTransactions map[string]structure.Hash
	finalityDepth         uint64
	finalitySuspended     bool
	closed                bool
}

const (
	DefaultContractProgramListLimit = 50
	MaxContractProgramListLimit     = 200
)

type ContractProgramRecord struct {
	Address    structure.PublicKey
	Owner      structure.PublicKey
	Lamports   uint64
	DataLength int
	CodeHash   string
	RentEpoch  uint64
}

// NewLedgerFromGenesis 创建账本 + 空数据库和内存模式都从同一 genesis 状态启动。
func NewLedgerFromGenesis(db database.LedgerStore, genesis GenesisConfig) (*Ledger, error) {
	return NewLedgerFromGenesisWithConfig(db, genesis, LedgerConfig{})
}

// NewLedgerFromGenesisWithConfig 创建账本 + 按配置写入 finality 参数和创世状态。
func NewLedgerFromGenesisWithConfig(db database.LedgerStore, genesis GenesisConfig, config LedgerConfig) (*Ledger, error) {
	config = normalizeLedgerConfig(config)
	state, head, err := BuildGenesisState(genesis)
	if err != nil {
		return nil, err
	}
	ledger := &Ledger{
		db:            db,
		head:          head,
		state:         state,
		finalityDepth: config.FinalityDepth,
	}
	if db == nil {
		ledger.committedTransactions = make(map[string]structure.Hash)
	}
	if db != nil {
		if err := ledger.persistGenesisLocked(state, head); err != nil {
			return nil, err
		}
		if err := markTransactionIndexReady(db); err != nil {
			return nil, err
		}
	}
	ledger.publishHeadLocked()
	return ledger, nil
}

func (ledger *Ledger) SetLogger(logger *slog.Logger) {
	ledger.mutex.Lock()
	defer ledger.mutex.Unlock()
	ledger.logger = utils.EnsureLogger(logger)
}

// HasCommittedTransaction 查询主链交易索引 + mempool 和 RPC 用它阻止已上链交易重放。
func (ledger *Ledger) HasCommittedTransaction(transactionID string) (bool, error) {
	if transactionID == "" {
		return false, nil
	}
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return false, ErrLedgerClosed
	}
	if ledger.db == nil {
		_, exists := ledger.committedTransactions[transactionID]
		return exists, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return false, fmt.Errorf("blockchain: begin committed transaction snapshot: %w", err)
	}
	defer readTx.Close()
	_, exists, err := readTransactionIndex(readTx, transactionID)
	return exists, err
}

// HasCommittedTransactions shares one authoritative read snapshot across a
// bounded maintenance/admission group. No negative result outlives that view.
func (ledger *Ledger) HasCommittedTransactions(ids []string) ([]bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	return ledger.hasCommittedTransactionsLocked(ids)
}
func (ledger *Ledger) hasCommittedTransactionsLocked(ids []string) ([]bool, error) {
	if ledger.closed {
		return nil, ErrLedgerClosed
	}
	result := make([]bool, len(ids))
	if ledger.db == nil {
		for i, id := range ids {
			_, result[i] = ledger.committedTransactions[id]
		}
		return result, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return nil, err
	}
	defer readTx.Close()
	for i, id := range ids {
		if id == "" {
			continue
		}
		_, result[i], err = readTransactionIndex(readTx, id)
		if err != nil {
			return nil, err
		}
	}
	return result, nil
}

// TransactionByID 按交易 ID 反查主链区块 + 钱包详情查询依赖它避免全链扫描。
func (ledger *Ledger) TransactionByID(transactionID string) (consensus.BlockProposal, structure.Hash, bool, error) {
	if transactionID == "" {
		return consensus.BlockProposal{}, structure.Hash{}, false, nil
	}

	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return consensus.BlockProposal{}, structure.Hash{}, false, ErrLedgerClosed
	}
	if ledger.db == nil {
		return consensus.BlockProposal{}, structure.Hash{}, false, nil
	}

	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return consensus.BlockProposal{}, structure.Hash{}, false, fmt.Errorf("blockchain: begin transaction lookup snapshot: %w", err)
	}
	defer readTx.Close()
	blockHash, exists, err := readTransactionIndex(readTx, transactionID)
	if err != nil || !exists {
		return consensus.BlockProposal{}, structure.Hash{}, false, err
	}
	proposal, err := loadProposalByHash(readTx, blockHash)
	if err != nil {
		return consensus.BlockProposal{}, structure.Hash{}, false, err
	}
	return proposal, blockHash, true, nil
}

// LoadOrCreateLedger 加载已有账本或创建 genesis + 节点重启后不能回到创世状态。
func LoadOrCreateLedger(db database.LedgerStore, genesis GenesisConfig) (*Ledger, error) {
	return LoadOrCreateLedgerWithConfig(db, genesis, LedgerConfig{})
}

// LoadOrCreateLedgerWithConfig 加载账本并校验状态根 + 防止损坏账户表绕过链头状态。
func LoadOrCreateLedgerWithConfig(db database.LedgerStore, genesis GenesisConfig, config LedgerConfig) (*Ledger, error) {
	config = normalizeLedgerConfig(config)
	if db == nil {
		return NewLedgerFromGenesisWithConfig(nil, genesis, config)
	}
	headBytes, err := db.Get(database.TableChain, chainHeadKey)
	if err != nil {
		return nil, fmt.Errorf("blockchain: read chain head: %w", err)
	}
	if len(headBytes) == 0 {
		return NewLedgerFromGenesisWithConfig(db, genesis, config)
	}
	head, err := unmarshalHead(headBytes)
	if err != nil {
		return nil, err
	}
	state, err := loadState(db)
	if err != nil {
		return nil, err
	}
	if !config.DisableStateRecovery {
		recoveredState, _, err := recoverLoadedStateFromSnapshot(db, head, state)
		if err != nil {
			return nil, err
		}
		state = recoveredState
	} else if err := validateStateRootMatchesHead(state, head); err != nil {
		return nil, err
	}
	if err := ensureCommittedTransactionIndex(db, head); err != nil {
		return nil, err
	}
	if err := ensureAddressHistoryIndex(db, head); err != nil {
		return nil, err
	}
	ledger := &Ledger{
		db:            db,
		head:          head,
		state:         state,
		finalityDepth: config.FinalityDepth,
	}
	ledger.publishHeadLocked()
	return ledger, nil
}
