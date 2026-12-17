package blockchain

import (
	"fmt"
	"sort"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

// RewardQCs 读取已达到 finalized 高度的 QC + leader 出块时用它们确定性生成投票奖励。
func (ledger *Ledger) RewardQCs(maxBlockHeight uint64, limit int) ([]consensus.QuorumCertificate, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return nil, ErrLedgerClosed
	}
	if ledger.db == nil || maxBlockHeight == 0 || limit <= 0 {
		return nil, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return nil, fmt.Errorf("blockchain: begin reward qc snapshot: %w", err)
	}
	defer readTx.Close()
	values, err := readTx.PrefixQuery(database.TableChain, qcKeyPrefix)
	if err != nil {
		return nil, fmt.Errorf("blockchain: read reward qcs: %w", err)
	}
	bestQCsBySlot := make(map[uint64]consensus.QuorumCertificate)
	mainChainHashesByHeight := make(map[uint64]structure.Hash)
	missingMainChainHeights := make(map[uint64]struct{})
	for _, value := range values {
		qc, err := consensus.UnmarshalCertificateBinary(value.Value)
		if err != nil {
			return nil, err
		}
		if !isRewardCandidateQC(qc, maxBlockHeight) {
			continue
		}
		mainChainHash, exists, err := readMainChainHashForRewardQC(readTx, mainChainHashesByHeight, missingMainChainHeights, qc.BlockHeight)
		if err != nil {
			return nil, err
		}
		if !exists || mainChainHash != qc.BlockHash {
			continue
		}
		rewarded, err := rewardQCAlreadyMarked(readTx, qc.Slot)
		if err != nil {
			return nil, err
		}
		if rewarded {
			continue
		}
		currentQC, exists := bestQCsBySlot[qc.Slot]
		if !exists || isBetterRewardQC(qc, currentQC) {
			bestQCsBySlot[qc.Slot] = qc
		}
	}
	qcs := make([]consensus.QuorumCertificate, 0, len(bestQCsBySlot))
	for _, qc := range bestQCsBySlot {
		qcs = append(qcs, qc)
	}
	sort.Slice(qcs, func(leftIndex int, rightIndex int) bool {
		left := qcs[leftIndex]
		right := qcs[rightIndex]
		if left.BlockHeight != right.BlockHeight {
			return left.BlockHeight < right.BlockHeight
		}
		if left.Slot != right.Slot {
			return left.Slot < right.Slot
		}
		return left.BlockHash.String() < right.BlockHash.String()
	})
	if len(qcs) > limit {
		qcs = qcs[:limit]
	}
	return qcs, nil
}

// isRewardCandidateQC 过滤奖励候选 QC + 只允许已 finalized 范围内的确认票参与奖励。
func isRewardCandidateQC(qc consensus.QuorumCertificate, maxBlockHeight uint64) bool {
	return qc.Type == consensus.VoteTypeConfirm && qc.BlockHeight > 0 && qc.BlockHeight <= maxBlockHeight
}

// rewardQCAlreadyMarked 查询奖励索引 + 防止同一 slot 的投票奖励被重复打包。
func rewardQCAlreadyMarked(readTx database.Getter, slot uint64) (bool, error) {
	value, err := readTx.Get(database.TableChain, rewardedQCSlotKey(slot))
	if err != nil {
		return false, fmt.Errorf("blockchain: read rewarded qc slot: %w", err)
	}
	return len(value) > 0, nil
}

// readMainChainHashForRewardQC 读取主链高度索引 + 奖励只能基于当前主链区块防止侧链污染。
func readMainChainHashForRewardQC(
	readTx database.Getter,
	cachedHashes map[uint64]structure.Hash,
	missingHeights map[uint64]struct{},
	height uint64,
) (structure.Hash, bool, error) {
	if hash, exists := cachedHashes[height]; exists {
		return hash, true, nil
	}
	if _, missing := missingHeights[height]; missing {
		return structure.Hash{}, false, nil
	}
	hashBytes, err := readTx.Get(database.TableHeightToHash, uint64Key(height))
	if err != nil {
		return structure.Hash{}, false, fmt.Errorf("blockchain: read reward main chain hash: %w", err)
	}
	if len(hashBytes) == 0 {
		missingHeights[height] = struct{}{}
		return structure.Hash{}, false, nil
	}
	hash, err := structure.NewHash(hashBytes)
	if err != nil {
		return structure.Hash{}, false, fmt.Errorf("blockchain: decode reward main chain hash: %w", err)
	}
	cachedHashes[height] = hash
	return hash, true, nil
}

func readStoredQCByHash(
	readTx database.Getter,
	qcHash structure.Hash,
) (consensus.QuorumCertificate, bool, error) {
	if qcHash.IsZero() {
		return consensus.QuorumCertificate{}, false, nil
	}
	qcBytes, err := readTx.Get(database.TableChain, prefixedHashKey(qcKeyPrefix, qcHash))
	if err != nil {
		return consensus.QuorumCertificate{}, false, fmt.Errorf("blockchain: read qc snapshot: %w", err)
	}
	if len(qcBytes) == 0 {
		return consensus.QuorumCertificate{}, false, nil
	}
	storedQC, err := consensus.UnmarshalCertificateBinary(qcBytes)
	if err != nil {
		return consensus.QuorumCertificate{}, false, fmt.Errorf("blockchain: unmarshal stored qc: %w", err)
	}
	return storedQC, true, nil
}

func readStoredQCByBlockHash(
	readTx database.Getter,
	blockHash structure.Hash,
) (consensus.QuorumCertificate, bool, error) {
	if blockHash.IsZero() {
		return consensus.QuorumCertificate{}, false, nil
	}
	qcBytes, err := readTx.Get(database.TableChain, prefixedHashKey(qcBlockKeyPrefix, blockHash))
	if err != nil {
		return consensus.QuorumCertificate{}, false, fmt.Errorf("blockchain: read block qc snapshot: %w", err)
	}
	if len(qcBytes) == 0 {
		return consensus.QuorumCertificate{}, false, nil
	}
	storedQC, err := consensus.UnmarshalCertificateBinary(qcBytes)
	if err != nil {
		return consensus.QuorumCertificate{}, false, fmt.Errorf("blockchain: unmarshal stored block qc: %w", err)
	}
	return storedQC, true, nil
}

func (ledger *Ledger) attachBestQCForHeadLocked(blockHash structure.Hash, head *Head) error {
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return fmt.Errorf("blockchain: begin head qc attach snapshot: %w", err)
	}
	defer readTx.Close()
	return attachBestQCForHead(readTx, blockHash, head)
}

func attachBestQCForHead(readTx database.Getter, blockHash structure.Hash, head *Head) error {
	bestQC, exists, err := readStoredQCByBlockHash(readTx, blockHash)
	if err != nil {
		return err
	}
	if !exists {
		return nil
	}
	if bestQC.BlockHash != blockHash || bestQC.BlockHeight != head.Height {
		return fmt.Errorf("%w: stored block qc does not match head", ErrInvalidCommit)
	}
	qcHash, err := HashCanonicalQC(bestQC)
	if err != nil {
		return err
	}
	head.QCHash = qcHash
	return nil
}

func qcOnMainChain(
	readTx database.Getter,
	head Head,
	qc consensus.QuorumCertificate,
) (bool, error) {
	if qc.BlockHeight == 0 || qc.BlockHeight > head.Height {
		return false, nil
	}
	mainChainHash, exists, err := readMainChainHashForRewardQC(
		readTx,
		make(map[uint64]structure.Hash),
		make(map[uint64]struct{}),
		qc.BlockHeight,
	)
	if err != nil || !exists {
		return false, err
	}
	return mainChainHash == qc.BlockHash, nil
}

func shouldPromoteHeadQC(
	readTx database.Getter,
	head Head,
	candidate consensus.QuorumCertificate,
) (bool, error) {
	candidateOnMainChain, err := qcOnMainChain(readTx, head, candidate)
	if err != nil {
		return false, err
	}
	if !candidateOnMainChain {
		return false, nil
	}
	current, exists, err := readStoredQCByHash(readTx, head.QCHash)
	if err != nil {
		return false, err
	}
	if !exists {
		return true, nil
	}
	currentOnMainChain, err := qcOnMainChain(readTx, head, current)
	if err != nil {
		return false, err
	}
	if !currentOnMainChain {
		return true, nil
	}
	return isBetterHeadQC(candidate, current, head), nil
}

// isBetterRewardQC 选择同 slot 最佳 QC + 多阶段聚合时只用最高确认权重生成奖励。
func isBetterRewardQC(candidate consensus.QuorumCertificate, current consensus.QuorumCertificate) bool {
	if candidate.ConfirmedStake != current.ConfirmedStake {
		return candidate.ConfirmedStake > current.ConfirmedStake
	}
	if len(candidate.Voters) != len(current.Voters) {
		return len(candidate.Voters) > len(current.Voters)
	}
	if candidate.CreatedAtUnixMilli != current.CreatedAtUnixMilli {
		return candidate.CreatedAtUnixMilli > current.CreatedAtUnixMilli
	}
	if candidate.BlockHeight != current.BlockHeight {
		return candidate.BlockHeight > current.BlockHeight
	}
	return candidate.BlockHash.String() < current.BlockHash.String()
}

func isBetterHeadQC(candidate consensus.QuorumCertificate, current consensus.QuorumCertificate, head Head) bool {
	if candidate.BlockHeight != current.BlockHeight {
		return candidate.BlockHeight > current.BlockHeight
	}
	if candidate.Slot != current.Slot {
		return candidate.Slot > current.Slot
	}
	candidateMatchesHead := candidate.BlockHash == head.BlockHash
	currentMatchesHead := current.BlockHash == head.BlockHash
	if candidateMatchesHead != currentMatchesHead {
		return candidateMatchesHead
	}
	return isBetterRewardQC(candidate, current)
}
