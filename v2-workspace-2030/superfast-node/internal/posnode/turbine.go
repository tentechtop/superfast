package posnode

import (
	"context"
	"log/slog"
	"superfast-node/consensus"
)

func (node *posNode) turbineChildPeerIDsForRoot(ctx context.Context, slot uint64, rootID consensus.ValidatorID, excludedPeerID string) ([]string, turbinePositionJSON, error) {
	childNodes, position, err := node.turbineChildNodes(slot, rootID)
	if err != nil {
		return nil, position, err
	}
	peerIDs := make([]string, 0, len(childNodes))
	for _, child := range childNodes {
		if child.P2PPeerID == "" || child.P2PPeerID == node.peerKeyPair.peerID || child.P2PPeerID == excludedPeerID {
			continue
		}
		if !node.ensureRoutablePeer(ctx, child.P2PPeerID) {
			node.logger.Warn("posnode turbine child unresolved",
				slog.Uint64("slot", slot),
				slog.String("root_validator_id", string(rootID)),
				slog.String("child_validator_id", string(child.ValidatorID)),
				slog.String("child_peer_id", child.P2PPeerID),
			)
			continue
		}
		peerIDs = append(peerIDs, child.P2PPeerID)
	}
	return uniquePeerIDs(peerIDs), position, nil
}

func (node *posNode) turbineChildNodes(slot uint64, leaderID consensus.ValidatorID) ([]consensus.TurbineNode, turbinePositionJSON, error) {
	node.mutex.Lock()
	defer node.mutex.Unlock()
	epochContextValue, err := node.epochContextForSlotLocked(slot)
	if err != nil {
		return nil, turbinePositionJSON{}, err
	}
	tree, err := consensus.NewTurbineTree(epochContextValue.Snapshot, slot, leaderID, node.config.TurbineFanout)
	if err != nil {
		return nil, turbinePositionJSON{}, err
	}
	localValidatorID := consensus.NewValidatorID(node.consensusKeyPair.PublicKey)
	position, found := tree.NodeByValidator(localValidatorID)
	children := tree.ChildrenOf(localValidatorID)
	return children, node.turbinePositionJSONLocked(tree, position, found), nil
}

func (node *posNode) turbinePositionForSlotLocked(slot uint64) turbinePositionJSON {
	committee := node.committee.Read()
	summary := committee.Summary()

	if node.config.EpochSlots == 0 || summary.ValidatorCount == 0 {
		return turbinePositionJSON{Slot: slot, Fanout: node.config.TurbineFanout, Layer: -1}
	}
	epochContextValue, err := node.epochContextForSlotLocked(slot)
	if err != nil {
		return turbinePositionJSON{Slot: slot, Fanout: node.config.TurbineFanout, Layer: -1}
	}
	leaderID, err := epochContextValue.Schedule.LeaderForSlot(slot)
	if err != nil {
		return turbinePositionJSON{Slot: slot, Fanout: node.config.TurbineFanout, Layer: -1}
	}
	tree, err := consensus.NewTurbineTree(epochContextValue.Snapshot, slot, leaderID, node.config.TurbineFanout)
	if err != nil {
		return turbinePositionJSON{Slot: slot, Fanout: node.config.TurbineFanout, Layer: -1}
	}
	localValidatorID := consensus.NewValidatorID(node.consensusKeyPair.PublicKey)
	position, found := tree.NodeByValidator(localValidatorID)
	return node.turbinePositionJSONLocked(tree, position, found)
}

func (node *posNode) turbinePositionJSONLocked(tree consensus.TurbineTree, position consensus.TurbineNode, found bool) turbinePositionJSON {
	result := turbinePositionJSON{
		Slot:             tree.Slot,
		Fanout:           tree.Fanout,
		Layer:            -1,
		LeaderID:         string(tree.LeaderID),
		ValidatorInTree:  found,
		TurbineAvailable: true,
	}
	if leader, exists := tree.NodeByValidator(tree.LeaderID); exists {
		result.LeaderPeerID = leader.P2PPeerID
	}
	if !found {
		return result
	}
	result.Layer = position.Layer
	result.ParentValidator = string(position.ParentID)
	result.ParentPeerID = position.ParentPeerID
	children := tree.ChildrenOf(position.ValidatorID)
	result.ChildValidators = make([]string, 0, len(children))
	result.ChildPeerIDs = make([]string, 0, len(children))
	for _, child := range children {
		result.ChildValidators = append(result.ChildValidators, string(child.ValidatorID))
		result.ChildPeerIDs = append(result.ChildPeerIDs, child.P2PPeerID)
	}
	return result
}
