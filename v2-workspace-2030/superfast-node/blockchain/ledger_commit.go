package blockchain

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/structure"
	"time"
)

// CommitBlock 提交已验证区块 + 区块、账户、索引、QC 和链头必须一起更新。
func (ledger *Ledger) CommitBlock(request CommitBlockRequest) (committedHead Head, err error) {
	startedAt := time.Now()
	var blockHash structure.Hash
	ledger.mutex.Lock()
	logger := ledger.loggerLocked()
	defer func() {
		logCommitBlock(logger, request, blockHash, committedHead, startedAt, err)
	}()
	defer ledger.mutex.Unlock()
	if ledger.closed {
		return Head{}, ErrLedgerClosed
	}
	if ledger.hotStuff2Finality && request.Proposal.Header.ConsensusProtocol != consensus.HotStuff2Protocol {
		return Head{}, fmt.Errorf("%w: legacy block in HotStuff-2 ledger", ErrInvalidCommit)
	}
	if request.Proposal.Header.ConsensusProtocol == consensus.HotStuff2Protocol && request.hotStuff2 == nil {
		return Head{}, fmt.Errorf("%w: HotStuff-2 requires a verified double certificate", ErrInvalidCommit)
	}
	if err := request.validate(ledger.head); err != nil {
		return Head{}, err
	}
	transactionIDs, err := transactionIDsForProposal(request.Proposal)
	if err != nil {
		return Head{}, err
	}
	if err := ledger.rejectCommittedTransactionIDsLocked(transactionIDs); err != nil {
		return Head{}, err
	}
	blockHash, err = request.Proposal.Hash()
	if err != nil {
		return Head{}, fmt.Errorf("blockchain: hash proposal: %w", err)
	}
	stateRoot, err := request.NextState.RootHash()
	if err != nil {
		return Head{}, fmt.Errorf("blockchain: hash next state: %w", err)
	}
	if stateRoot != request.Proposal.Header.StateRoot {
		return Head{}, fmt.Errorf("%w: state root mismatch", ErrInvalidCommit)
	}
	if request.hotStuff2 != nil {
		if err := verifyHotStuff2FinalityWithVerifier(request.Proposal, *request.hotStuff2, &ledger.proofVerifier); err != nil {
			return Head{}, err
		}
	}

	finalizedHeight := ledger.nextFinalizedHeight(request.Proposal.Header.Height)
	finalizedHash, err := ledger.finalizedHashForCommittedHeight(finalizedHeight)
	if request.hotStuff2 != nil {
		finalizedHeight = request.Proposal.Header.Height
		finalizedHash = blockHash
		err = nil
	}
	if err != nil {
		return Head{}, err
	}
	nextHead := Head{
		ChainID:         request.Proposal.Header.ChainID,
		Height:          request.Proposal.Header.Height,
		Slot:            request.Proposal.Header.Slot,
		BlockHash:       blockHash,
		QCHash:          ledger.head.QCHash,
		StateRoot:       stateRoot,
		EpochID:         request.Proposal.Header.EpochID,
		FinalizedHeight: finalizedHeight,
		FinalizedHash:   finalizedHash,
		UpdatedAtMs:     time.Now().UnixMilli(),
	}
	if request.QC != nil {
		qcHash, err := HashCanonicalQC(*request.QC)
		if err != nil {
			return Head{}, err
		}
		nextHead.QCHash = qcHash
	}
	if request.hotStuff2 != nil {
		nextHead.QCHash = consensus.HotStuff2QCHash(request.hotStuff2.Proof.Commit)
	}
	if ledger.db != nil {
		if err := ledger.attachBestQCForHeadLocked(nextHead.BlockHash, &nextHead); err != nil {
			return Head{}, err
		}
		if err := ledger.persistCommitLocked(request, blockHash, nextHead, transactionIDs); err != nil {
			return Head{}, err
		}
	}
	ledger.addCommittedTransactionIDsLocked(transactionIDs, blockHash)
	ledger.state = request.NextState
	ledger.head = nextHead
	ledger.publishHeadLocked()
	return nextHead, nil
}

// SaveBlockCandidate 保存候选分叉块 + 不改变主链头，供后续裁决重组使用。
func (ledger *Ledger) SaveBlockCandidate(request CommitBlockRequest) (blockHash structure.Hash, err error) {
	startedAt := time.Now()
	ledger.mutex.Lock()
	logger := ledger.loggerLocked()
	defer func() {
		logBlockCandidate(logger, request, blockHash, startedAt, err)
	}()
	defer ledger.mutex.Unlock()
	if ledger.closed {
		return structure.Hash{}, ErrLedgerClosed
	}
	blockHash, err = request.Proposal.Hash()
	if err != nil {
		return structure.Hash{}, fmt.Errorf("blockchain: hash candidate block: %w", err)
	}
	stateRoot, err := request.NextState.RootHash()
	if err != nil {
		return structure.Hash{}, fmt.Errorf("blockchain: hash candidate state: %w", err)
	}
	if stateRoot != request.Proposal.Header.StateRoot {
		return structure.Hash{}, fmt.Errorf("%w: candidate state root mismatch", ErrInvalidCommit)
	}
	if _, err := transactionIDsForProposal(request.Proposal); err != nil {
		return structure.Hash{}, err
	}
	if ledger.db != nil {
		ops, err := ledger.collectBlockStorageOps(request.Proposal, blockHash, request.NextState, request.TransactionOutcomes)
		if err != nil {
			return structure.Hash{}, err
		}
		if err := ledger.db.DataTransaction(ops); err != nil {
			return structure.Hash{}, fmt.Errorf("blockchain: save candidate: %w", err)
		}
	}
	return blockHash, nil
}

// ReorganizeTo 执行链重组 + 读链视图使用同一个快照，写入一次事务原子提交。
func (ledger *Ledger) ReorganizeTo(newTipHash structure.Hash) (decision ForkDecision, err error) {
	startedAt := time.Now()
	finalizedProtection := false
	oldHead := Head{}
	loggedHead := Head{}
	ledger.mutex.Lock()
	logger := ledger.loggerLocked()
	oldHead = ledger.head
	loggedHead = ledger.head
	defer func() {
		logReorg(logger, newTipHash, oldHead, loggedHead, decision, finalizedProtection, startedAt, err)
	}()
	defer ledger.mutex.Unlock()
	if ledger.hotStuff2Finality {
		return ForkDecision{}, fmt.Errorf("%w: HotStuff-2 requires certified prefix commits, not legacy fork selection", ErrInvalidCommit)
	}
	if ledger.closed {
		return ForkDecision{}, ErrLedgerClosed
	}
	if ledger.db == nil {
		return ForkDecision{}, fmt.Errorf("%w: reorg requires persistent database", ErrInvalidCommit)
	}

	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return ForkDecision{}, fmt.Errorf("blockchain: begin reorg snapshot: %w", err)
	}
	defer readTx.Close()

	newTip, err := loadProposalByHash(readTx, newTipHash)
	if err != nil {
		return ForkDecision{}, err
	}
	if !isBetterTip(newTip.Header, newTipHash, ledger.head) {
		return ForkDecision{Accepted: false, Reason: "candidate is not better than current head"}, nil
	}
	commonAncestor, oldBlocks, newBlocks, err := ledger.collectReorgPlan(readTx, newTip, newTipHash)
	if err != nil {
		return ForkDecision{}, err
	}
	if commonAncestor.Height < ledger.head.FinalizedHeight {
		finalizedProtection = true
		return ForkDecision{}, fmt.Errorf("%w: common ancestor is below finalized height", ErrInvalidCommit)
	}
	nextState, err := loadStateSnapshot(readTx, newTipHash)
	if err != nil {
		return ForkDecision{}, err
	}
	stateRoot, err := nextState.RootHash()
	if err != nil {
		return ForkDecision{}, err
	}
	if stateRoot != newTip.Header.StateRoot {
		return ForkDecision{}, fmt.Errorf("%w: new tip state snapshot mismatch", ErrInvalidCommit)
	}

	finalizedHeight := ledger.nextFinalizedHeight(newTip.Header.Height)
	finalizedHash, err := finalizedHashFromReorgPlan(readTx, finalizedHeight, commonAncestor, newBlocks, ledger.head.FinalizedHash)
	if err != nil {
		return ForkDecision{}, err
	}
	nextHead := Head{
		ChainID:         newTip.Header.ChainID,
		Height:          newTip.Header.Height,
		Slot:            newTip.Header.Slot,
		BlockHash:       newTipHash,
		QCHash:          ledger.head.QCHash,
		StateRoot:       stateRoot,
		EpochID:         newTip.Header.EpochID,
		FinalizedHeight: finalizedHeight,
		FinalizedHash:   finalizedHash,
		UpdatedAtMs:     time.Now().UnixMilli(),
	}
	if err := attachBestQCForHead(readTx, newTipHash, &nextHead); err != nil {
		return ForkDecision{}, err
	}
	ops, transactionDelta, err := collectReorgOps(readTx, nextHead, oldBlocks, newBlocks, ledger.state, nextState)
	if err != nil {
		return ForkDecision{}, err
	}
	if err := ledger.db.DataTransaction(ops); err != nil {
		return ForkDecision{}, fmt.Errorf("blockchain: commit reorg transaction: %w", err)
	}
	ledger.applyTransactionIndexDeltaLocked(transactionDelta)
	ledger.head = nextHead
	ledger.publishHeadLocked()
	ledger.state = nextState
	loggedHead = nextHead
	decision = ForkDecision{
		Accepted:       true,
		Reorganized:    len(oldBlocks) > 0,
		CommonAncestor: commonAncestor,
		OldBlocks:      oldBlocks,
		NewBlocks:      newBlocks,
		Reason:         "candidate selected by fork choice",
	}
	return decision, nil
}
