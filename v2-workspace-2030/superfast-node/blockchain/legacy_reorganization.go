package blockchain

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func (ledger *Ledger) collectReorgPlan(readTx database.Getter, newTip consensus.BlockProposal, newTipHash structure.Hash) (Head, []structure.Hash, []structure.Hash, error) {
	newAncestors := make(map[structure.Hash]consensus.BlockProposal)
	cursor := newTip
	cursorHash := newTipHash
	for {
		newAncestors[cursorHash] = cursor
		if cursorHash == ledger.head.BlockHash || cursorHash == ledger.head.FinalizedHash || cursor.Header.Height == 0 {
			break
		}
		parent, err := loadProposalByHash(readTx, cursor.Header.ParentHash)
		if err != nil {
			if cursor.Header.ParentHash == ledger.head.FinalizedHash || cursor.Header.Height == 1 {
				break
			}
			return Head{}, nil, nil, err
		}
		cursor = parent
		cursorHash = cursor.Header.ParentHash
		if parentHash, err := parent.Hash(); err == nil {
			cursorHash = parentHash
		}
	}

	oldBlocks := make([]structure.Hash, 0)
	oldCursorHash := ledger.head.BlockHash
	for {
		if oldCursorHash == ledger.head.FinalizedHash && ledger.head.FinalizedHeight == 0 {
			newBlocks, err := collectNewBlocks(readTx, newTip, newTipHash, oldCursorHash)
			if err != nil {
				return Head{}, nil, nil, err
			}
			return Head{
				ChainID:   ledger.head.ChainID,
				Height:    0,
				Slot:      0,
				BlockHash: oldCursorHash,
				StateRoot: ledger.head.FinalizedHash,
				EpochID:   0,
			}, oldBlocks, newBlocks, nil
		}
		if ancestor, exists := newAncestors[oldCursorHash]; exists {
			newBlocks, err := collectNewBlocks(readTx, newTip, newTipHash, oldCursorHash)
			if err != nil {
				return Head{}, nil, nil, err
			}
			return Head{
				ChainID:   ancestor.Header.ChainID,
				Height:    ancestor.Header.Height,
				Slot:      ancestor.Header.Slot,
				BlockHash: oldCursorHash,
				StateRoot: ancestor.Header.StateRoot,
				EpochID:   ancestor.Header.EpochID,
			}, oldBlocks, newBlocks, nil
		}
		oldBlock, err := loadProposalByHash(readTx, oldCursorHash)
		if err != nil {
			return Head{}, nil, nil, err
		}
		oldBlocks = append(oldBlocks, oldCursorHash)
		oldCursorHash = oldBlock.Header.ParentHash
	}
}

func collectNewBlocks(readTx database.Getter, newTip consensus.BlockProposal, newTipHash structure.Hash, ancestorHash structure.Hash) ([]structure.Hash, error) {
	reversed := make([]structure.Hash, 0)
	cursor := newTip
	cursorHash := newTipHash
	for cursorHash != ancestorHash {
		reversed = append(reversed, cursorHash)
		if cursor.Header.ParentHash == ancestorHash {
			break
		}
		parent, err := loadProposalByHash(readTx, cursor.Header.ParentHash)
		if err != nil {
			return nil, err
		}
		cursor = parent
		cursorHash = cursor.Header.ParentHash
		if parentHash, err := parent.Hash(); err == nil {
			cursorHash = parentHash
		}
	}
	for left, right := 0, len(reversed)-1; left < right; left, right = left+1, right-1 {
		reversed[left], reversed[right] = reversed[right], reversed[left]
	}
	return reversed, nil
}

type transactionIndexDelta struct {
	RemoveIDs []string
	Add       map[string]structure.Hash
}

func collectReorgOps(readTx database.Getter, head Head, oldBlocks []structure.Hash, newBlocks []structure.Hash, previous, state consensus.ChainState) ([]database.DBOperation, transactionIndexDelta, error) {
	operations := make([]database.DBOperation, 0, len(oldBlocks)+len(newBlocks)+1)
	delta := transactionIndexDelta{Add: make(map[string]structure.Hash)}
	oldBlockSet := make(map[structure.Hash]struct{}, len(oldBlocks))
	for _, oldHash := range oldBlocks {
		oldBlockSet[oldHash] = struct{}{}
		oldBlock, err := loadProposalByHash(readTx, oldHash)
		if err != nil {
			return nil, delta, err
		}
		oldTransactionIDs, err := transactionIDsForProposal(oldBlock)
		if err != nil {
			return nil, delta, err
		}
		for _, transactionID := range oldTransactionIDs {
			delta.RemoveIDs = append(delta.RemoveIDs, transactionID)
			operations = append(operations, database.NewDeleteOperation(database.TableTxToBlock, []byte(transactionID)))
		}
		if err := appendAddressHistoryDeleteOps(&operations, oldBlock, oldHash); err != nil {
			return nil, delta, err
		}
		if err := appendRewardQCDeleteOps(&operations, oldBlock); err != nil {
			return nil, delta, err
		}
		operations = append(operations, database.NewDeleteOperation(database.TableHeightToHash, uint64Key(oldBlock.Header.Height)))
	}
	seenNewTransactionIDs := make(map[string]struct{})
	for _, newHash := range newBlocks {
		newBlock, err := loadProposalByHash(readTx, newHash)
		if err != nil {
			return nil, delta, err
		}
		newTransactionIDs, err := transactionIDsForProposal(newBlock)
		if err != nil {
			return nil, delta, err
		}
		for _, transactionID := range newTransactionIDs {
			if _, exists := seenNewTransactionIDs[transactionID]; exists {
				return nil, delta, fmt.Errorf("%w: duplicate transaction %s in new fork", ErrInvalidCommit, transactionID)
			}
			seenNewTransactionIDs[transactionID] = struct{}{}
			indexedBlockHash, exists, err := readTransactionIndex(readTx, transactionID)
			if err != nil {
				return nil, delta, err
			}
			if exists {
				if _, rolledBack := oldBlockSet[indexedBlockHash]; !rolledBack {
					return nil, delta, fmt.Errorf("%w: transaction %s already committed", ErrInvalidCommit, transactionID)
				}
			}
			delta.Add[transactionID] = newHash
			operations = append(operations, database.NewUpdateOperation(database.TableTxToBlock, []byte(transactionID), newHash[:]))
		}
		if err := appendAddressHistoryIndexOps(&operations, newBlock, newHash); err != nil {
			return nil, delta, err
		}
		if err := appendRewardQCIndexOps(&operations, newBlock, newHash); err != nil {
			return nil, delta, err
		}
		heightBytes := uint64Key(newBlock.Header.Height)
		operations = append(operations, database.NewUpdateOperation(database.TableHeightToHash, heightBytes, newHash[:]))
	}
	if err := appendAccountDeltaOps(&operations, previous, state); err != nil {
		return nil, delta, err
	}
	headBytes, err := marshalHead(head)
	if err != nil {
		return nil, delta, err
	}
	operations = append(operations, database.NewUpdateOperation(database.TableChain, chainHeadKey, headBytes))
	return operations, delta, nil
}

func isBetterTip(header consensus.BlockHeader, hash structure.Hash, head Head) bool {
	if header.Height > head.Height {
		return true
	}
	if header.Height < head.Height {
		return false
	}
	return hash.String() < head.BlockHash.String()
}

func (ledger *Ledger) finalizedHashForCommittedHeight(finalizedHeight uint64) (structure.Hash, error) {
	if finalizedHeight == 0 {
		return ledger.head.FinalizedHash, nil
	}
	if finalizedHeight == ledger.head.Height {
		return ledger.head.BlockHash, nil
	}
	if ledger.db == nil {
		return ledger.head.FinalizedHash, nil
	}
	hashBytes, err := ledger.db.Get(database.TableHeightToHash, uint64Key(finalizedHeight))
	if err != nil {
		return structure.Hash{}, fmt.Errorf("blockchain: read finalized hash: %w", err)
	}
	if len(hashBytes) == 0 {
		return structure.Hash{}, fmt.Errorf("%w: finalized block not found", ErrInvalidCommit)
	}
	hash, err := structure.NewHash(hashBytes)
	if err != nil {
		return structure.Hash{}, err
	}
	return hash, nil
}

func finalizedHashFromReorgPlan(
	readTx database.Getter,
	finalizedHeight uint64,
	commonAncestor Head,
	newBlocks []structure.Hash,
	previousFinalizedHash structure.Hash,
) (structure.Hash, error) {
	if finalizedHeight == 0 {
		return previousFinalizedHash, nil
	}
	if finalizedHeight == commonAncestor.Height {
		return commonAncestor.BlockHash, nil
	}
	for _, newHash := range newBlocks {
		block, err := loadProposalByHash(readTx, newHash)
		if err != nil {
			return structure.Hash{}, err
		}
		if block.Header.Height == finalizedHeight {
			return newHash, nil
		}
	}
	hashBytes, err := readTx.Get(database.TableHeightToHash, uint64Key(finalizedHeight))
	if err != nil {
		return structure.Hash{}, fmt.Errorf("blockchain: read reorg finalized hash: %w", err)
	}
	if len(hashBytes) == 0 {
		return structure.Hash{}, fmt.Errorf("%w: reorg finalized block not found", ErrInvalidCommit)
	}
	hash, err := structure.NewHash(hashBytes)
	if err != nil {
		return structure.Hash{}, err
	}
	return hash, nil
}

func (ledger *Ledger) nextFinalizedHeight(nextHeight uint64) uint64 {
	if ledger.finalitySuspended {
		return ledger.head.FinalizedHeight
	}
	finalityDepth := ledger.finalityDepth
	if finalityDepth == 0 {
		finalityDepth = DefaultFinalityDepth
	}
	if nextHeight <= finalityDepth {
		return ledger.head.FinalizedHeight
	}
	nextFinalizedHeight := nextHeight - finalityDepth
	if nextFinalizedHeight < ledger.head.FinalizedHeight {
		return ledger.head.FinalizedHeight
	}
	return nextFinalizedHeight
}

func prefixedHashKey(prefix []byte, hash structure.Hash) []byte {
	key := make([]byte, 0, len(prefix)+structure.HashSize)
	key = append(key, prefix...)
	key = append(key, hash[:]...)
	return key
}

func stateBlockPrefix(hash structure.Hash) []byte {
	return prefixedHashKey(stateKeyPrefix, hash)
}

func stateAccountKey(hash structure.Hash, address structure.PublicKey) []byte {
	key := stateBlockPrefix(hash)
	key = append(key, address[:]...)
	return key
}

func rewardedQCSlotKey(slot uint64) []byte {
	key := make([]byte, 0, len(rewardedQCKeyPrefix)+8)
	key = append(key, rewardedQCKeyPrefix...)
	key = append(key, uint64Key(slot)...)
	return key
}

func uint64Key(value uint64) []byte {
	key := make([]byte, 8)
	for index := 0; index < 8; index++ {
		key[7-index] = byte(value >> (uint(index) * 8))
	}
	return key
}
