package posnode

import (
	"context"
	"log/slog"
	"superfast-node/p2p"
	"superfast-node/utils"
	"time"
)

func (node *posNode) connectPeersLoop(ctx context.Context) {
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			for _, peerID := range node.connectionPeerIDsSnapshot() {
				if _, ok := node.host.Connection(peerID); ok {
					continue
				}
				if _, err := node.host.DialPeer(ctx, peerID); err != nil {
					node.logger.Debug("posnode peer dial failed", slog.String("peer_id", peerID), slog.Any("error", err))
				}
			}
		}
	}
}

func (node *posNode) bootstrapDiscoveryLoop(ctx context.Context) {
	bootnodes := node.bootstrapAddresses()
	if len(bootnodes) == 0 {
		return
	}
	timer := time.NewTimer(200 * time.Millisecond)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			node.runBootstrapDiscovery(ctx, bootnodes)
			timer.Reset(15 * time.Second)
		}
	}
}

func (node *posNode) bootstrapAddresses() []utils.MultiAddress {
	addresses := make([]utils.MultiAddress, 0, len(node.config.BootstrapPeers))
	for _, peerConfig := range node.config.BootstrapPeers {
		if peerConfig.PeerID == node.peerKeyPair.peerID {
			continue
		}
		address, err := utils.BuildMultiAddress(utils.MultiAddressIP4, peerConfig.IP, peerConfig.p2pProtocol(), peerConfig.Port, peerConfig.PeerID)
		if err != nil {
			node.logger.Warn("posnode bootstrap address skipped", slog.String("peer_id", peerConfig.PeerID), slog.Any("error", err))
			continue
		}
		addresses = append(addresses, address)
	}
	return addresses
}

func (node *posNode) runBootstrapDiscovery(ctx context.Context, bootnodes []utils.MultiAddress) {
	summary, err := node.host.Bootstrap(ctx, p2p.BootstrapConfig{
		Bootnodes:            bootnodes,
		MinOutboundPeers:     node.bootstrapOutboundTarget(),
		QueryLimit:           32,
		RefreshTargetCount:   8,
		DialTimeout:          3 * time.Second,
		StartConnectionLoops: true,
	})
	if err != nil {
		node.logger.Debug("posnode bootstrap discovery failed", slog.Any("error", err))
	}
	node.refreshKnownPeersFromHost()
	node.logger.Debug("posnode bootstrap discovery completed",
		slog.Int("bootnodes", summary.BootnodeCount),
		slog.Int("connected_bootnodes", summary.ConnectedBootnodes),
		slog.Int("discovered_peers", summary.DiscoveredPeers),
		slog.Int("connected_peers", summary.ConnectedPeers),
	)
}

// Do not keep probing an offline observer merely to obtain a fourth outbound
// connection in a four-validator network. Configured bootstrap/committee peers
// still have their own reconnect loop; public discovery remains enabled.
func (node *posNode) bootstrapOutboundTarget() int {
	target := len(node.connectionPeerIDsSnapshot())
	if target < 1 {
		return 1
	}
	if target > 4 {
		return 4
	}
	return target
}

func (node *posNode) refreshKnownPeersFromHost() {
	if node.host == nil {
		return
	}
	for _, snapshot := range node.host.PeerSnapshots() {
		if snapshot.ID == "" || snapshot.ID == node.peerKeyPair.peerID {
			continue
		}
		node.addKnownPeerID(snapshot.ID)
	}
}
