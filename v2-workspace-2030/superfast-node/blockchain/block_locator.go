package blockchain

import (
	"fmt"
	"sort"
	"superfast-node/database"
	"superfast-node/structure"
)

func buildBlockLocatorHeights(headHeight uint64, finalizedHeight uint64, limit int) []uint64 {
	if limit <= 0 {
		limit = 32
	}
	if limit < 3 {
		limit = 3
	}
	heights := make([]uint64, 0, limit)
	seen := make(map[uint64]struct{}, limit)
	addHeight := func(height uint64) {
		if _, exists := seen[height]; exists {
			return
		}
		heights = append(heights, height)
		seen[height] = struct{}{}
	}
	addHeight(headHeight)
	cursor := headHeight
	step := uint64(1)
	for len(heights) < limit-2 && cursor > 0 {
		if cursor <= step {
			addHeight(0)
			break
		}
		cursor -= step
		addHeight(cursor)
		if step <= ^uint64(0)/2 {
			step *= 2
		}
	}
	addHeight(finalizedHeight)
	addHeight(0)
	sort.Slice(heights, func(leftIndex int, rightIndex int) bool {
		return heights[leftIndex] > heights[rightIndex]
	})
	return heights
}

func buildEphemeralBlockLocator(head Head, heights []uint64) []BlockLocatorEntry {
	entries := make([]BlockLocatorEntry, 0, len(heights))
	for _, height := range heights {
		switch {
		case height == head.Height:
			entries = append(entries, BlockLocatorEntry{Height: height, BlockHash: head.BlockHash})
		case height == head.FinalizedHeight:
			entries = append(entries, BlockLocatorEntry{Height: height, BlockHash: head.FinalizedHash})
		case height == 0 && head.FinalizedHeight == 0:
			entries = append(entries, BlockLocatorEntry{Height: 0, BlockHash: head.FinalizedHash})
		}
	}
	return entries
}

func readMainChainHashAtHeight(readTx database.Getter, height uint64) (structure.Hash, bool, error) {
	hashBytes, err := readTx.Get(database.TableHeightToHash, uint64Key(height))
	if err != nil {
		return structure.Hash{}, false, fmt.Errorf("blockchain: read main chain hash: %w", err)
	}
	if len(hashBytes) == 0 {
		return structure.Hash{}, false, nil
	}
	hash, err := structure.NewHash(hashBytes)
	if err != nil {
		return structure.Hash{}, false, fmt.Errorf("blockchain: decode main chain hash: %w", err)
	}
	return hash, true, nil
}

func ancestorHeadFromLocatorEntry(readTx database.Getter, head Head, entry BlockLocatorEntry) (Head, error) {
	if entry.Height == 0 {
		return Head{
			ChainID:   head.ChainID,
			Height:    0,
			Slot:      0,
			BlockHash: entry.BlockHash,
			StateRoot: entry.BlockHash,
			EpochID:   0,
		}, nil
	}
	proposal, err := loadProposalByHash(readTx, entry.BlockHash)
	if err != nil {
		return Head{}, err
	}
	return Head{
		ChainID:   proposal.Header.ChainID,
		Height:    proposal.Header.Height,
		Slot:      proposal.Header.Slot,
		BlockHash: entry.BlockHash,
		StateRoot: proposal.Header.StateRoot,
		EpochID:   proposal.Header.EpochID,
	}, nil
}

func branchResolvedFromSnapshot(readTx database.Getter, head Head, blockHash structure.Hash) (bool, error) {
	cursorHash := blockHash
	for {
		if cursorHash == head.BlockHash || cursorHash == head.FinalizedHash {
			return true, nil
		}
		proposalBytes, err := readTx.Get(database.TableBlock, cursorHash[:])
		if err != nil {
			return false, fmt.Errorf("blockchain: read branch block: %w", err)
		}
		if len(proposalBytes) == 0 {
			return false, nil
		}
		proposal, err := unmarshalProposal(proposalBytes)
		if err != nil {
			return false, err
		}
		mainChainHash, found, err := readMainChainHashAtHeight(readTx, proposal.Header.Height)
		if err != nil {
			return false, err
		}
		if found && mainChainHash == cursorHash {
			return true, nil
		}
		if proposal.Header.Height == 0 || proposal.Header.ParentHash.IsZero() {
			return false, nil
		}
		cursorHash = proposal.Header.ParentHash
	}
}
