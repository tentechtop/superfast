package blockchain

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

// BlockByHash 按区块哈希读取区块 + 历史同步必须从持久化快照读取避免脏读。
func (ledger *Ledger) BlockByHash(blockHash structure.Hash) (consensus.BlockProposal, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return consensus.BlockProposal{}, false, ErrLedgerClosed
	}
	if ledger.db == nil {
		return consensus.BlockProposal{}, false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return consensus.BlockProposal{}, false, fmt.Errorf("blockchain: begin block read snapshot: %w", err)
	}
	defer readTx.Close()
	data, err := readTx.Get(database.TableBlock, blockHash[:])
	if err != nil {
		return consensus.BlockProposal{}, false, fmt.Errorf("blockchain: read block by hash: %w", err)
	}
	if len(data) == 0 {
		return consensus.BlockProposal{}, false, nil
	}
	proposal, err := unmarshalProposal(data)
	if err != nil {
		return consensus.BlockProposal{}, false, err
	}
	return proposal, true, nil
}

// BlockByHeight 按主链高度读取区块 + 同步缺口需要先读高度索引再读区块快照。
func (ledger *Ledger) BlockByHeight(height uint64) (consensus.BlockProposal, structure.Hash, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return consensus.BlockProposal{}, structure.Hash{}, false, ErrLedgerClosed
	}
	if ledger.db == nil || height == 0 {
		return consensus.BlockProposal{}, structure.Hash{}, false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return consensus.BlockProposal{}, structure.Hash{}, false, fmt.Errorf("blockchain: begin height read snapshot: %w", err)
	}
	defer readTx.Close()
	hashBytes, err := readTx.Get(database.TableHeightToHash, uint64Key(height))
	if err != nil {
		return consensus.BlockProposal{}, structure.Hash{}, false, fmt.Errorf("blockchain: read height index: %w", err)
	}
	if len(hashBytes) == 0 {
		return consensus.BlockProposal{}, structure.Hash{}, false, nil
	}
	blockHash, err := structure.NewHash(hashBytes)
	if err != nil {
		return consensus.BlockProposal{}, structure.Hash{}, false, err
	}
	proposal, err := loadProposalByHash(readTx, blockHash)
	if err != nil {
		return consensus.BlockProposal{}, structure.Hash{}, false, err
	}
	return proposal, blockHash, true, nil
}

// MainChainHashAtHeight 读取主链高度索引 + locator 和共同祖先判断只依赖稳定主链视图。
func (ledger *Ledger) MainChainHashAtHeight(height uint64) (structure.Hash, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return structure.Hash{}, false, ErrLedgerClosed
	}
	if ledger.db == nil {
		if height == ledger.head.Height {
			return ledger.head.BlockHash, true, nil
		}
		if height == ledger.head.FinalizedHeight {
			return ledger.head.FinalizedHash, true, nil
		}
		if height == 0 && ledger.head.FinalizedHeight == 0 {
			return ledger.head.FinalizedHash, true, nil
		}
		return structure.Hash{}, false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return structure.Hash{}, false, fmt.Errorf("blockchain: begin main chain hash snapshot: %w", err)
	}
	defer readTx.Close()
	return readMainChainHashAtHeight(readTx, height)
}

// BlockLocator 返回主链定位点 + 节点先定位共同祖先再拉取连续区块避免直接撞进错误分叉。
func (ledger *Ledger) BlockLocator(limit int) ([]BlockLocatorEntry, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return nil, ErrLedgerClosed
	}
	if limit <= 0 {
		limit = 32
	}
	heights := buildBlockLocatorHeights(ledger.head.Height, ledger.head.FinalizedHeight, limit)
	if ledger.db == nil {
		return buildEphemeralBlockLocator(ledger.head, heights), nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return nil, fmt.Errorf("blockchain: begin locator snapshot: %w", err)
	}
	defer readTx.Close()
	entries := make([]BlockLocatorEntry, 0, len(heights))
	for _, height := range heights {
		blockHash, found, err := readMainChainHashAtHeight(readTx, height)
		if err != nil {
			return nil, err
		}
		if !found {
			continue
		}
		entries = append(entries, BlockLocatorEntry{Height: height, BlockHash: blockHash})
	}
	return entries, nil
}

// FindCommonAncestor 在主链快照内定位共同祖先 + 分叉同步和 proposal 补链必须基于一致读结果。
func (ledger *Ledger) FindCommonAncestor(locator []BlockLocatorEntry) (Head, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return Head{}, false, ErrLedgerClosed
	}
	if len(locator) == 0 {
		return Head{}, false, nil
	}
	if ledger.db == nil {
		for _, entry := range locator {
			if entry.Height == ledger.head.Height && entry.BlockHash == ledger.head.BlockHash {
				return ledger.head, true, nil
			}
			if entry.Height == ledger.head.FinalizedHeight && entry.BlockHash == ledger.head.FinalizedHash {
				return Head{
					ChainID:   ledger.head.ChainID,
					Height:    entry.Height,
					Slot:      0,
					BlockHash: entry.BlockHash,
					StateRoot: entry.BlockHash,
					EpochID:   0,
				}, true, nil
			}
		}
		return Head{}, false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return Head{}, false, fmt.Errorf("blockchain: begin common ancestor snapshot: %w", err)
	}
	defer readTx.Close()
	bestAncestor := Head{}
	foundAncestor := false
	for _, entry := range locator {
		localHash, found, err := readMainChainHashAtHeight(readTx, entry.Height)
		if err != nil {
			return Head{}, false, err
		}
		if !found || localHash != entry.BlockHash {
			continue
		}
		ancestor, err := ancestorHeadFromLocatorEntry(readTx, ledger.head, entry)
		if err != nil {
			return Head{}, false, err
		}
		if !foundAncestor || ancestor.Height > bestAncestor.Height {
			bestAncestor = ancestor
			foundAncestor = true
		}
	}
	return bestAncestor, foundAncestor, nil
}

// BranchResolved 判断候选分支祖先是否齐全 + proposal 落地前可先决定要不要补整段分支。
func (ledger *Ledger) BranchResolved(blockHash structure.Hash) (bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return false, ErrLedgerClosed
	}
	if blockHash == ledger.head.BlockHash || blockHash == ledger.head.FinalizedHash {
		return true, nil
	}
	if ledger.db == nil {
		return false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return false, fmt.Errorf("blockchain: begin branch resolution snapshot: %w", err)
	}
	defer readTx.Close()
	return branchResolvedFromSnapshot(readTx, ledger.head, blockHash)
}

// StateSnapshotAtBlockHash 读取指定区块状态快照 + state sync 需要先验证根再应用。
func (ledger *Ledger) StateSnapshotAtBlockHash(blockHash structure.Hash) (consensus.ChainState, bool, error) {
	state, err := ledger.StateAtBlockHash(blockHash)
	if err != nil {
		return consensus.ChainState{}, false, err
	}
	if len(state.Accounts) == 0 {
		return consensus.ChainState{}, false, nil
	}
	return state, true, nil
}

// Account 读取当前主链账户 + RPC 查询必须基于账本内存快照复制返回。
func (ledger *Ledger) Account(address structure.PublicKey) (structure.Account, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return structure.Account{}, false, ErrLedgerClosed
	}
	for _, account := range ledger.state.Accounts {
		if account.Address == address {
			return account.Account.Clone(), true, nil
		}
	}
	return structure.Account{}, false, nil
}
