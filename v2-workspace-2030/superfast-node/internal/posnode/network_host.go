package posnode

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"superfast-node/p2p"
	"superfast-node/utils"
)

func (node *posNode) startP2P(ctx context.Context) error {
	p2pProtocol := node.config.p2pProtocol()
	listenAddress, err := utils.BuildMultiAddress(utils.MultiAddressIP4, node.config.ListenIP, p2pProtocol, node.config.ListenPort, node.peerKeyPair.peerID)
	if err != nil {
		return fmt.Errorf("posnode: build listen address: %w", err)
	}
	advertisedAddresses, err := node.advertisedP2PAddresses()
	if err != nil {
		return err
	}
	allowInsecureP2P := node.config.allowInsecureP2P()
	hostConfig := p2p.HostConfig{
		PeerID:             node.peerKeyPair.peerID,
		Role:               node.config.advertisedP2PRole(),
		Capabilities:       node.config.ResolvedNodeCapabilities,
		AllowInsecure:      allowInsecureP2P,
		Production:         node.config.Production,
		Environment:        node.config.Environment,
		PreferredProtocols: preferredP2PProtocols(p2pProtocol),
		MaxPeers:           128,
		MaxConnections:     128,
		BlockedPeerIDs:     append([]string(nil), node.config.FaultInjection.BlockedPeerIDs...),
		Logger:             node.logger,
	}
	hostConfig.AdvertisedAddresses = advertisedAddresses
	if !allowInsecureP2P {
		hostConfig.EnableSecureSession = true
		hostConfig.SecureIdentity = node.secureSessionIdentity()
	}
	host, err := p2p.NewHost(hostConfig)
	if err != nil {
		return fmt.Errorf("posnode: create host: %w", err)
	}
	node.host = host
	if allowInsecureP2P {
		node.logger.Warn("posnode p2p insecure mode enabled", slog.String("node", node.config.NodeName))
	}
	if err := node.registerProtocols(); err != nil {
		_ = host.Close()
		return err
	}
	for _, peerConfig := range node.config.BootstrapPeers {
		if peerConfig.PeerID == node.peerKeyPair.peerID {
			continue
		}
		address, err := utils.BuildMultiAddress(utils.MultiAddressIP4, peerConfig.IP, peerConfig.p2pProtocol(), peerConfig.Port, peerConfig.PeerID)
		if err != nil {
			_ = host.Close()
			return fmt.Errorf("posnode: build peer address: %w", err)
		}
		peer, err := p2p.NewPeer(peerConfig.PeerID, []utils.MultiAddress{address})
		if err != nil {
			_ = host.Close()
			return fmt.Errorf("posnode: create peer: %w", err)
		}
		peer.Role = peerConfig.ResolvedRole
		peer.Capabilities = peerConfig.ResolvedCapabilities
		peer.Validator = peer.Capabilities&p2p.PeerCapabilityValidator != 0
		if err := host.AddPeer(peer); err != nil {
			_ = host.Close()
			return fmt.Errorf("posnode: add peer: %w", err)
		}
		node.knownPeerIDs = append(node.knownPeerIDs, peerConfig.PeerID)
	}
	go func() {
		if err := host.Listen(ctx, listenAddress, host.HandleConnection); err != nil {
			node.logger.Error("posnode p2p listen failed", slog.Any("error", err))
		}
	}()
	node.startWorker(func() { node.connectPeersLoop(ctx) })
	node.startWorker(func() { node.bootstrapDiscoveryLoop(ctx) })
	return nil
}

func (node *posNode) advertisedP2PAddresses() ([]utils.MultiAddress, error) {
	advertisedIP := strings.TrimSpace(node.config.AdvertisedIP)
	if advertisedIP == "" {
		return nil, nil
	}
	advertisedPort := node.config.AdvertisedPort
	if advertisedPort == 0 {
		advertisedPort = node.config.ListenPort
	}
	address, err := utils.BuildMultiAddress(utils.MultiAddressIP4, advertisedIP, node.config.p2pProtocol(), advertisedPort, node.peerKeyPair.peerID)
	if err != nil {
		return nil, fmt.Errorf("posnode: build advertised address: %w", err)
	}
	return []utils.MultiAddress{address}, nil
}

func (node *posNode) secureSessionIdentity() p2p.SecureSessionIdentity {
	networkID := node.config.P2PNetworkID
	if strings.TrimSpace(networkID) == "" {
		networkID = node.config.ChainID
	}
	return p2p.SecureSessionIdentity{
		PeerID:          node.peerKeyPair.peerID,
		PublicKey:       utils.CloneBytes(node.peerKeyPair.publicKey),
		PrivateKey:      utils.CloneBytes(node.peerKeyPair.privateKey),
		NetworkID:       networkID,
		SoftwareVersion: posNodeSoftwareVersion,
	}
}
