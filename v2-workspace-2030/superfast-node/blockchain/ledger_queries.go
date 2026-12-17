package blockchain

import (
	"fmt"
	"sort"
	"superfast-node/consensus"
	"superfast-node/structure"
)

// State 返回账户状态快照 + 调用方不能修改账本内部切片。
func (ledger *Ledger) State() consensus.ChainState {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	return cloneState(ledger.state)
}

// ContractPrograms 查询可执行合约账户 + 钱包资产页需要直接展示链上 VM 程序。
func (ledger *Ledger) ContractPrograms(limit int) ([]ContractProgramRecord, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return nil, ErrLedgerClosed
	}

	normalizedLimit := normalizeContractProgramLimit(limit)
	programs := make([]ContractProgramRecord, 0, normalizedLimit)
	for _, addressedAccount := range ledger.state.Accounts {
		account := addressedAccount.Account
		if account.Owner != structure.DefaultBuiltinProgramIDs.BPFLoader || !account.Executable {
			continue
		}
		programs = append(programs, contractProgramRecord(addressedAccount.Address, account))
	}
	sort.Slice(programs, func(leftIndex int, rightIndex int) bool {
		return programs[leftIndex].Address.String() < programs[rightIndex].Address.String()
	})
	if len(programs) > normalizedLimit {
		programs = programs[:normalizedLimit]
	}
	return programs, nil
}

// Head 返回主链头 + 出块和状态同步使用统一入口。
func (ledger *Ledger) Head() Head {
	if view := ledger.publication.Load(); view != nil {
		return view.head
	}
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	return ledger.head
}

// HeadQC 返回链头引用的确认凭证 + 监控必须使用 QC 自身高度避免把提交高度误认为确认高度。
func (ledger *Ledger) HeadQC() (consensus.QuorumCertificate, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return consensus.QuorumCertificate{}, false, ErrLedgerClosed
	}
	if ledger.db == nil || ledger.head.QCHash.IsZero() {
		return consensus.QuorumCertificate{}, false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return consensus.QuorumCertificate{}, false, fmt.Errorf("blockchain: begin head qc snapshot: %w", err)
	}
	defer readTx.Close()
	return readStoredQCByHash(readTx, ledger.head.QCHash)
}

// BlockQC 读取指定区块的最高 QC + QC 驱动提交必须先确认候选块已被 2/3 stake 认证。
func (ledger *Ledger) BlockQC(blockHash structure.Hash) (consensus.QuorumCertificate, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return consensus.QuorumCertificate{}, false, ErrLedgerClosed
	}
	if ledger.db == nil {
		return consensus.QuorumCertificate{}, false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return consensus.QuorumCertificate{}, false, fmt.Errorf("blockchain: begin block qc snapshot: %w", err)
	}
	defer readTx.Close()
	return readStoredQCByBlockHash(readTx, blockHash)
}

// FinalityDepth 返回不可回滚深度 + 供 RPC 和监控确认所有节点使用一致规则。
func (ledger *Ledger) FinalityDepth() uint64 {
	if view := ledger.publication.Load(); view != nil {
		return view.depth
	}
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.hotStuff2Finality {
		return 0
	}
	if ledger.finalityDepth == 0 {
		return DefaultFinalityDepth
	}
	return ledger.finalityDepth
}

// SetFinalitySuspended 控制临时长老阶段的最终性；区块仍可提交，但 finalized 检查点保持不变。
func (ledger *Ledger) SetFinalitySuspended(suspended bool) {
	ledger.mutex.Lock()
	defer ledger.mutex.Unlock()
	ledger.finalitySuspended = suspended
	ledger.publishHeadLocked()
}

// FinalitySuspended 返回当前账本是否只接受临时区块。
func (ledger *Ledger) FinalitySuspended() bool {
	if view := ledger.publication.Load(); view != nil {
		return view.suspended
	}
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	return ledger.finalitySuspended
}

// AdvanceFinalizedCheckpoint 使用外部已验证的激活证书确认主链检查点。
func (ledger *Ledger) AdvanceFinalizedCheckpoint(height uint64, blockHash structure.Hash) (Head, error) {
	ledger.mutex.Lock()
	defer ledger.mutex.Unlock()
	if ledger.closed {
		return Head{}, ErrLedgerClosed
	}
	advanced, head, err := ledger.tryAdvanceFinalizedCheckpointLocked(height, blockHash)
	if err != nil {
		return Head{}, err
	}
	if !advanced {
		return Head{}, fmt.Errorf("%w: activation checkpoint is not on the main chain", ErrInvalidCommit)
	}
	return head, nil
}

// StateAtBlockHash 读取指定区块状态快照 + 分叉验证必须基于父块快照而不是当前 head。
func (ledger *Ledger) StateAtBlockHash(blockHash structure.Hash) (consensus.ChainState, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if blockHash == ledger.head.BlockHash {
		return cloneState(ledger.state), nil
	}
	if ledger.db == nil {
		return consensus.ChainState{}, fmt.Errorf("%w: historical state requires persistent database", ErrInvalidCommit)
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return consensus.ChainState{}, fmt.Errorf("blockchain: begin historical state snapshot: %w", err)
	}
	defer readTx.Close()
	state, err := loadStateSnapshot(readTx, blockHash)
	if err != nil {
		return consensus.ChainState{}, err
	}
	if len(state.Accounts) == 0 {
		return consensus.ChainState{}, fmt.Errorf("%w: historical state not found", ErrInvalidCommit)
	}
	return state, nil
}
