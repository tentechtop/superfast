package blockchain

import (
	"fmt"
)

func (request CommitBlockRequest) validate(head Head) error {
	if request.Proposal.Header.ChainID == "" {
		return fmt.Errorf("%w: chain id is empty", ErrInvalidCommit)
	}
	if request.Proposal.Header.Height != head.Height+1 {
		return fmt.Errorf("%w: height mismatch", ErrInvalidCommit)
	}
	if request.Proposal.Header.ParentHash != head.BlockHash {
		return fmt.Errorf("%w: parent hash mismatch", ErrInvalidCommit)
	}
	if request.Proposal.Header.Slot <= head.Slot {
		return fmt.Errorf("%w: slot must increase", ErrInvalidCommit)
	}
	return nil
}
