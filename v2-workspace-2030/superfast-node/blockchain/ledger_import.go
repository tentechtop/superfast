package blockchain

import (
	"fmt"
	"log/slog"
	"superfast-node/consensus"
	"superfast-node/structure"
	"time"
)

// SaveExternalBlockSnapshot 保存同步来的区块快照 + 区块和状态检查点必须在同一事务写入。
func (ledger *Ledger) SaveExternalBlockSnapshot(proposal consensus.BlockProposal, state consensus.ChainState) (structure.Hash, error) {
	return ledger.SaveBlockCandidate(CommitBlockRequest{Proposal: proposal, NextState: state})
}

// ImportFinalizedSnapshot 导入可信 finalized 状态 + 新节点同步无需从创世逐块回放。
func (ledger *Ledger) ImportFinalizedSnapshot(request ImportSnapshotRequest) (Head, error) {
	startedAt := time.Now()
	ledger.mutex.Lock()
	defer ledger.mutex.Unlock()
	if ledger.hotStuff2Finality {
		return Head{}, fmt.Errorf("%w: legacy snapshots cannot update a HotStuff-2 ledger", ErrInvalidCommit)
	}
	if ledger.closed {
		return Head{}, ErrLedgerClosed
	}
	if request.Proposal.Header.ChainID != ledger.head.ChainID {
		return Head{}, fmt.Errorf("%w: snapshot chain id mismatch", ErrInvalidCommit)
	}
	blockHash, err := request.Proposal.Hash()
	if err != nil {
		return Head{}, fmt.Errorf("blockchain: hash snapshot block: %w", err)
	}
	stateRoot, err := request.State.RootHash()
	if err != nil {
		return Head{}, fmt.Errorf("blockchain: hash snapshot state: %w", err)
	}
	if stateRoot != request.Proposal.Header.StateRoot {
		return Head{}, fmt.Errorf("%w: snapshot state root mismatch", ErrInvalidCommit)
	}
	if request.QC == nil {
		return Head{}, fmt.Errorf("%w: snapshot confirm qc is required", ErrInvalidCommit)
	}
	if err := request.QC.Validate(); err != nil {
		return Head{}, fmt.Errorf("%w: invalid snapshot qc: %v", ErrInvalidCommit, err)
	}
	if request.QC.Type != consensus.VoteTypeConfirm ||
		request.QC.BlockHash != blockHash ||
		request.QC.BlockHeight != request.Proposal.Header.Height {
		return Head{}, fmt.Errorf("%w: snapshot qc binding mismatch", ErrInvalidCommit)
	}
	snapshotQCHash, err := HashCanonicalQC(*request.QC)
	if err != nil {
		return Head{}, fmt.Errorf("%w: hash snapshot qc: %v", ErrInvalidCommit, err)
	}
	if request.Proposal.Header.Height < ledger.head.FinalizedHeight {
		return ledger.head, nil
	}
	if request.Proposal.Header.Height == ledger.head.FinalizedHeight {
		if ledger.head.FinalizedHash != blockHash {
			return Head{}, fmt.Errorf("%w: finalized snapshot conflicts with local finalized hash", ErrInvalidCommit)
		}
		return ledger.head, nil
	}
	if advanced, head, err := ledger.tryAdvanceFinalizedCheckpointLocked(request.Proposal.Header.Height, blockHash); err != nil {
		return Head{}, err
	} else if advanced {
		return head, nil
	}
	nextHead := Head{
		ChainID:         request.Proposal.Header.ChainID,
		Height:          request.Proposal.Header.Height,
		Slot:            request.Proposal.Header.Slot,
		BlockHash:       blockHash,
		QCHash:          request.Proposal.Header.PreviousQCHash,
		StateRoot:       stateRoot,
		EpochID:         request.Proposal.Header.EpochID,
		FinalizedHeight: request.Proposal.Header.Height,
		FinalizedHash:   blockHash,
		UpdatedAtMs:     time.Now().UnixMilli(),
	}
	nextHead.QCHash = snapshotQCHash
	if nextHead.QCHash.IsZero() {
		nextHead.QCHash = blockHash
	}
	transactionIDs, err := transactionIDsForProposal(request.Proposal)
	if err != nil {
		return Head{}, err
	}
	removedTransactionIDs := []string(nil)
	if ledger.db != nil {
		removedTransactionIDs, err = ledger.persistImportedSnapshotLocked(request, blockHash, nextHead)
		if err != nil {
			return Head{}, err
		}
	}
	ledger.state = cloneState(request.State)
	ledger.head = nextHead
	ledger.publishHeadLocked()
	if ledger.db == nil {
		for _, transactionID := range removedTransactionIDs {
			delete(ledger.committedTransactions, transactionID)
		}
	}
	ledger.addCommittedTransactionIDsLocked(transactionIDs, blockHash)
	ledger.loggerLocked().Info("ledger finalized snapshot imported",
		slog.String("chain_id", nextHead.ChainID),
		slog.Uint64("slot", nextHead.Slot),
		slog.Uint64("height", nextHead.Height),
		slog.String("block_hash", nextHead.BlockHash.String()),
		slog.String("state_root", nextHead.StateRoot.String()),
		slog.Duration("duration", time.Since(startedAt)),
	)
	return nextHead, nil
}

// tryAdvanceFinalizedCheckpointLocked 更新本地主链 finalized 指针 + 同链检查点无需回退账户状态。
func (ledger *Ledger) tryAdvanceFinalizedCheckpointLocked(height uint64, blockHash structure.Hash) (bool, Head, error) {
	if height > ledger.head.Height {
		return false, Head{}, nil
	}
	localHash, found, err := ledger.mainChainHashAtHeightLocked(height)
	if err != nil {
		return false, Head{}, err
	}
	if !found || localHash != blockHash {
		return false, Head{}, nil
	}
	nextHead := ledger.head
	nextHead.FinalizedHeight = height
	nextHead.FinalizedHash = blockHash
	nextHead.UpdatedAtMs = time.Now().UnixMilli()
	if ledger.db != nil {
		if err := ledger.persistHeadLocked(nextHead); err != nil {
			return false, Head{}, err
		}
	}
	ledger.head = nextHead
	ledger.publishHeadLocked()
	ledger.loggerLocked().Info("ledger finalized checkpoint advanced",
		slog.Uint64("height", nextHead.Height),
		slog.String("head_hash", nextHead.BlockHash.String()),
		slog.Uint64("finalized_height", nextHead.FinalizedHeight),
		slog.String("finalized_hash", nextHead.FinalizedHash.String()),
	)
	return true, nextHead, nil
}

// mainChainHashAtHeightLocked 读取主链高度哈希 + 快照导入必须判断检查点是否已在本地主链。
func (ledger *Ledger) mainChainHashAtHeightLocked(height uint64) (structure.Hash, bool, error) {
	if ledger.db == nil {
		if height == ledger.head.Height {
			return ledger.head.BlockHash, true, nil
		}
		if height == ledger.head.FinalizedHeight {
			return ledger.head.FinalizedHash, true, nil
		}
		return structure.Hash{}, false, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return structure.Hash{}, false, fmt.Errorf("blockchain: begin main chain checkpoint snapshot: %w", err)
	}
	defer readTx.Close()
	return readMainChainHashAtHeight(readTx, height)
}
