package posnode

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/p2p"
	"time"
)

const (
	peerStatusTimeoutSlotMultiplier = 3
	minPeerStatusTimeout            = time.Second
	maxPeerStatusTimeout            = 5 * time.Second
)

func (node *posNode) handleStatusRequest(ctx context.Context, message p2p.Message) (p2p.Message, error) {
	_ = ctx
	if err := unmarshalStatusRequestBinary(message.Payload); err != nil {
		return p2p.Message{}, err
	}
	return node.newProtocolResponse(message, p2p.ProtocolPoSStatusV1, node.peerStatusSnapshot())
}

func (node *posNode) newProtocolResponse(request p2p.Message, protocolID p2p.ProtocolID, value any) (p2p.Message, error) {
	payload, err := marshalProtocolResponseBinary(protocolID, value)
	if err != nil {
		return p2p.Message{}, fmt.Errorf("posnode: marshal protocol response: %w", err)
	}
	response, err := p2p.NewResponseMessage(node.peerKeyPair.peerID, protocolID, request.ID, payload)
	if err != nil {
		return p2p.Message{}, err
	}
	response.ToPeerID = request.FromPeerID
	return response, nil
}

func marshalProtocolResponseBinary(protocolID p2p.ProtocolID, value any) ([]byte, error) {
	switch protocolID {
	case p2p.ProtocolPoSBlockByHashV1, p2p.ProtocolPoSBlockByHeightV1:
		response, ok := value.(blockResponseEnvelope)
		if !ok {
			return nil, fmt.Errorf("posnode: invalid block response type %T", value)
		}
		return marshalBlockResponseBinary(protocolID, response)
	case p2p.ProtocolPoSBlockQCV1:
		response, ok := value.(blockQCResponseEnvelope)
		if !ok {
			return nil, fmt.Errorf("posnode: invalid block qc response type %T", value)
		}
		return marshalBlockQCResponseBinary(response)
	case p2p.ProtocolPoSStateSnapshotV1:
		response, ok := value.(stateSnapshotResponseEnvelope)
		if !ok {
			return nil, fmt.Errorf("posnode: invalid snapshot response type %T", value)
		}
		return marshalStateSnapshotResponseBinary(response)
	case p2p.ProtocolPoSStatusV1:
		response, ok := value.(statusResponseEnvelope)
		if !ok {
			return nil, fmt.Errorf("posnode: invalid status response type %T", value)
		}
		return marshalStatusResponseBinary(response)
	case p2p.ProtocolPoSBlockLocatorV1:
		response, ok := value.(blockLocatorResponseEnvelope)
		if !ok {
			return nil, fmt.Errorf("posnode: invalid locator response type %T", value)
		}
		return marshalBlockLocatorResponseBinary(response)
	case p2p.ProtocolPoSCommonAncestorV1:
		response, ok := value.(commonAncestorResponseEnvelope)
		if !ok {
			return nil, fmt.Errorf("posnode: invalid ancestor response type %T", value)
		}
		return marshalCommonAncestorResponseBinary(response)
	default:
		return nil, fmt.Errorf("posnode: unsupported response protocol %d", protocolID)
	}
}

func (node *posNode) requestStatus(ctx context.Context, peerID string) (statusResponseEnvelope, error) {
	requestPayload := marshalStatusRequestBinary()
	request, err := p2p.NewRequestMessage(node.peerKeyPair.peerID, p2p.ProtocolPoSStatusV1, requestPayload)
	if err != nil {
		return statusResponseEnvelope{}, err
	}
	node.metrics.syncRequests.Add(1)
	response, err := node.host.Request(ctx, peerID, request)
	if err != nil {
		node.metrics.syncFailures.Add(1)
		return statusResponseEnvelope{}, err
	}
	envelope, err := unmarshalStatusResponseBinary(response.Payload)
	if err != nil {
		node.metrics.syncFailures.Add(1)
		return statusResponseEnvelope{}, err
	}
	if err := validatePeerStatusChainIdentity(node.config, peerID, envelope); err != nil {
		node.metrics.syncFailures.Add(1)
		return statusResponseEnvelope{}, err
	}
	return envelope, nil
}

func validatePeerStatusChainIdentity(config nodeConfig, peerID string, status statusResponseEnvelope) error {
	return validatePeerChainIdentity(config, peerID, status.ChainID, status.ChainIdentityHash, status.GenesisHash)
}

func validatePeerChainIdentity(
	config nodeConfig,
	peerID string,
	peerChainID string,
	peerChainIdentityHash string,
	peerGenesisHash string,
) error {
	if strings.TrimSpace(peerChainIdentityHash) == "" {
		return fmt.Errorf("posnode: peer %s missing chain identity hash", peerID)
	}
	if peerChainIdentityHash != config.ChainIdentityHash {
		return fmt.Errorf(
			"posnode: peer %s chain identity mismatch local=%s remote=%s",
			peerID,
			config.ChainIdentityHash,
			peerChainIdentityHash,
		)
	}
	if strings.TrimSpace(peerChainID) != "" && peerChainID != config.ChainID {
		return fmt.Errorf("posnode: peer %s chain id mismatch local=%s remote=%s", peerID, config.ChainID, peerChainID)
	}
	if strings.TrimSpace(peerGenesisHash) != "" && peerGenesisHash != config.GenesisHash {
		return fmt.Errorf(
			"posnode: peer %s genesis hash mismatch local=%s remote=%s",
			peerID,
			config.GenesisHash,
			peerGenesisHash,
		)
	}
	return nil
}

func rotateLimitedPeerIDs(peerIDs []string, seed uint64, limit int) []string {
	if len(peerIDs) == 0 || limit <= 0 {
		return nil
	}
	if len(peerIDs) <= limit {
		result := make([]string, len(peerIDs))
		copy(result, peerIDs)
		return result
	}
	result := make([]string, 0, limit)
	startIndex := int(seed % uint64(len(peerIDs)))
	for offset := 0; offset < len(peerIDs) && len(result) < limit; offset++ {
		result = append(result, peerIDs[(startIndex+offset)%len(peerIDs)])
	}
	return result
}

func (node *posNode) peerIDsSnapshot() []string {
	node.refreshKnownPeersFromHost()
	node.mutex.Lock()
	defer node.mutex.Unlock()
	peerIDs := make([]string, len(node.knownPeerIDs))
	copy(peerIDs, node.knownPeerIDs)
	return peerIDs
}

func (node *posNode) validatorPeerIDsSnapshot(excludeLocal bool) []string {
	node.mutex.Lock()
	defer node.mutex.Unlock()
	return node.filterTransactionRoutePeersLocked(node.validatorPeerIDsLocked(), excludeLocal)
}

// syncPeerIDsSnapshot 选择状态同步节点 + 本地 epoch 可能过期所以合并引导、已知和验证者节点。

func (node *posNode) syncPeerIDsSnapshot() []string {
	committee := node.committee.Read()
	summary := committee.Summary()

	node.refreshKnownPeersFromHost()
	node.mutex.Lock()
	defer node.mutex.Unlock()
	peerIDs := make([]string, 0, len(node.config.BootstrapPeers)+len(node.knownPeerIDs)+summary.ValidatorCount)
	for _, peerConfig := range node.config.BootstrapPeers {
		if peerConfig.PeerID == "" {
			continue
		}
		peerIDs = append(peerIDs, peerConfig.PeerID)
	}
	peerIDs = append(peerIDs, node.knownPeerIDs...)
	peerIDs = append(peerIDs, node.validatorPeerIDsLocked()...)
	return node.filterTransactionRoutePeersLocked(peerIDs, true)
}

func (node *posNode) connectionPeerIDsSnapshot() []string {
	committee := node.committee.Read()
	summary := committee.Summary()

	node.mutex.Lock()
	defer node.mutex.Unlock()
	peerIDs := make([]string, 0, len(node.config.BootstrapPeers)+summary.ValidatorCount)
	for _, peerConfig := range node.config.BootstrapPeers {
		if peerConfig.PeerID == "" || peerConfig.PeerID == node.peerKeyPair.peerID {
			continue
		}
		peerIDs = append(peerIDs, peerConfig.PeerID)
	}
	peerIDs = append(peerIDs, node.filterTransactionRoutePeersLocked(node.validatorPeerIDsLocked(), true)...)
	return uniquePeerIDs(peerIDs)
}

func (node *posNode) statusSnapshot() statusResponseEnvelope {
	return node.buildStatusSnapshot(true)
}

func (node *posNode) peerStatusSnapshot() statusResponseEnvelope {
	return node.buildStatusSnapshot(false)
}

func (node *posNode) buildStatusSnapshot(includeOperationalDetails bool) statusResponseEnvelope {
	started := time.Now()
	var peersDone, gateDone time.Time
	defer func() {
		if elapsed := time.Since(started); elapsed >= 250*time.Millisecond {
			node.logger.Warn("posnode slow status snapshot", slog.Duration("elapsed", elapsed), slog.Duration("peers_elapsed", peersDone.Sub(started)), slog.Duration("liveness_elapsed", gateDone.Sub(peersDone)), slog.Duration("details_elapsed", time.Since(gateDone)), slog.Bool("operational_details", includeOperationalDetails))
		}
	}()
	committee := node.committee.Read()
	summary := committee.Summary()

	node.refreshKnownPeersFromHost()
	peersDone = time.Now()
	livenessGate := node.refreshLivenessGate(time.Now())
	gateDone = time.Now()
	if node.ledger == nil {
		node.mutex.Lock()
		mempoolSize := node.pendingCount()
		knownPeerCount := len(node.knownPeerIDs)
		metrics := node.metrics.snapshot()
		node.mutex.Unlock()
		p2pSecure := false
		if node.host != nil {
			p2pSecure = node.host.SecureSessionEnabled()
		}
		return statusResponseEnvelope{
			ChainID:           node.config.ChainID,
			ChainIdentityHash: node.config.ChainIdentityHash,
			GenesisHash:       node.config.GenesisHash,
			NodeName:          node.config.NodeName,
			PeerID:            node.peerKeyPair.peerID,
			NodeMode:          "fullnode",
			NodeRole:          string(node.config.ResolvedNodeRole),
			NodeRoles:         p2p.PeerRolesNames(node.config.ResolvedNodeRoles, node.config.ResolvedNodeCapabilities),
			NodeCapabilities:  uint64(node.config.ResolvedNodeCapabilities),
			CapabilityNames:   p2p.PeerCapabilityNames(node.config.ResolvedNodeCapabilities),
			ValidatorEnabled:  node.config.validatorEnabled(),
			ConsensusEnabled:  node.config.consensusEnabled(),
			ConsensusMode:     consensus.HotStuff2Protocol,
			ProvisionalHead:   false,
			MempoolSize:       mempoolSize,
			KnownPeerCount:    knownPeerCount,
			P2PSecure:         p2pSecure,
			P2PInsecure:       node.config.allowInsecureP2P(),
			RPCForwarding:     false,
			StateRecovery:     false,
			Liveness:          livenessGate,
			Metrics:           metrics,
		}
	}
	head := node.ledger.Head()
	finalizedSlot := node.finalizedSlotForHead(head)
	node.mutex.Lock()
	currentLeader := ""
	startSlot := node.currentRoutingSlotLocked()
	p2pSecure := false
	if node.host != nil {
		p2pSecure = node.host.SecureSessionEnabled()
	}
	if node.hotStuff2 != nil || summary.StartSlot <= startSlot && startSlot <= summary.EndSlot {
		if leader, err := committee.LeaderForSlot(startSlot); err == nil {
			currentLeader = string(leader)
		}
	}
	turbine := turbinePositionJSON{}
	transactionFastPath := node.transactionFastPathForSlotLocked(startSlot, true)
	consensusStatus := consensusStatusJSON{
		Available:        summary.ValidatorCount > 0,
		Slot:             startSlot,
		EpochID:          summary.EpochID,
		EpochStartSlot:   summary.StartSlot,
		EpochEndSlot:     summary.EndSlot,
		TotalActiveStake: summary.TotalActiveStake,
		ValidatorCount:   summary.ValidatorCount,
		Mode:             consensus.HotStuff2Protocol,
		ProvisionalHead:  false,
		Liveness:         livenessGate,
	}
	if includeOperationalDetails {
		turbine = node.turbinePositionForSlotLocked(startSlot)
		consensusStatus = node.consensusStatusForSlotLocked(startSlot)
	}
	consensusStatus.Liveness = livenessGate
	status := statusResponseEnvelope{
		ChainID:           node.config.ChainID,
		ChainIdentityHash: node.config.ChainIdentityHash,
		GenesisHash:       node.config.GenesisHash,
		NodeName:          node.config.NodeName,
		PeerID:            node.peerKeyPair.peerID,
		NodeMode:          "fullnode",
		NodeRole:          string(node.config.ResolvedNodeRole),
		NodeRoles:         p2p.PeerRolesNames(node.config.ResolvedNodeRoles, node.config.ResolvedNodeCapabilities),
		NodeCapabilities:  uint64(node.config.ResolvedNodeCapabilities),
		CapabilityNames:   p2p.PeerCapabilityNames(node.config.ResolvedNodeCapabilities),
		ValidatorEnabled:  node.config.validatorEnabled(),
		ConsensusEnabled:  node.config.consensusEnabled(),
		ConsensusMode:     consensus.HotStuff2Protocol,
		ProvisionalHead:   false,
		HeadHeight:        head.Height,
		HeadSlot:          head.Slot,
		HeadHash:          head.BlockHash.String(),
		HeadQCHash:        head.QCHash.String(),
		FinalizedHeight:   head.FinalizedHeight,
		FinalizedHash:     head.FinalizedHash.String(),
		FinalizedSlot:     finalizedSlot,
		FinalityDepth:     node.ledger.FinalityDepth(),
		EpochID:           summary.EpochID,
		MempoolSize:       node.pendingCount(),
		ValidatorCount:    summary.ValidatorCount,
		KnownPeerCount:    len(node.knownPeerIDs),
		P2PSecure:         p2pSecure,
		P2PInsecure:       node.config.allowInsecureP2P(),
		RPCForwarding:     node.config.publicRPCMode() && node.config.transactionForwardEnabled(),
		StateRecovery:     !node.config.DisableStateRecovery,
		CurrentLeader:     currentLeader,
		UpcomingLeaders:   node.upcomingLeadersLocked(startSlot, node.config.TransactionLeaderForwardSlots+1),
		Turbine:           turbine,
		TransactionFast:   transactionFastPath,
		Liveness:          livenessGate,
		Consensus:         consensusStatus,
		Metrics:           node.metrics.snapshot(),
	}
	if node.hotStuff2 != nil {
		status.ConsensusMode = consensus.HotStuff2Protocol
		status.Consensus.Protocol = consensus.HotStuff2Protocol
	}
	node.mutex.Unlock()
	return status
}

func (node *posNode) finalizedSlotForHead(head blockchain.Head) uint64 {
	if head.FinalizedHeight == 0 || head.FinalizedHash.IsZero() {
		return 0
	}
	// HotStuff-2 commits its head as final. Status/health polling must not
	// decode thousands of transactions just to recover this known slot.
	if head.FinalizedHeight == head.Height && head.FinalizedHash == head.BlockHash {
		return head.Slot
	}
	header, found, err := node.ledger.BlockHeaderByHash(head.FinalizedHash)
	if err != nil || !found || header.Height != head.FinalizedHeight {
		return 0
	}
	return header.Slot
}
