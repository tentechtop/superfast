package posnode

import (
	"fmt"
	"superfast-node/structure"
)

func (node *posNode) parentSlotForProposal(hash structure.Hash) (uint64, error) {
	if hash.IsZero() || hash.String() == node.config.GenesisHash {
		return 0, nil
	}
	proposal, found, err := node.ledger.BlockByHash(hash)
	if err != nil {
		return 0, err
	}
	if !found {
		return 0, fmt.Errorf("posnode: parent block unavailable: %s", hash.String())
	}
	return proposal.Header.Slot, nil
}
