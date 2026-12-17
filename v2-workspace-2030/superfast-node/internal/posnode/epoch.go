package posnode

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/internal/committeeview"
	"superfast-node/structure"
)

type epochContext struct {
	EpochID   uint64
	StartSlot uint64
	Snapshot  consensus.EpochSnapshot
	Schedule  committeeview.Reader
}

// Routing observes the published native committee; it cannot derive or install a signing epoch.
func (node *posNode) epochContextForSlotLocked(slot uint64) (epochContext, error) {
	committee := node.committee.Read()
	summary := committee.Summary()

	if summary.ValidatorCount == 0 {
		return epochContext{}, fmt.Errorf("posnode: native committee unavailable")
	}
	return epochContext{EpochID: summary.EpochID, StartSlot: summary.StartSlot, Snapshot: committee.Epoch(), Schedule: committee}, nil
}
func (node *posNode) epochForSlot(slot uint64) (uint64, uint64) {
	if slot == 0 {
		return 0, 1
	}
	epochID := (slot - 1) / node.config.EpochSlots
	return epochID, epochID*node.config.EpochSlots + 1
}

func (node *posNode) epochSeed(epochID uint64) structure.Hash {
	return mustHash(fmt.Sprintf("%s-epoch-%d", node.config.ChainID, epochID))
}
