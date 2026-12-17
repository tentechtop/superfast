package cmd

import (
	"encoding/hex"
	"fmt"
	"net"
	"net/url"
	"strconv"
	"strings"
	"time"

	cmtcfg "github.com/cometbft/cometbft/config"
)

// Local mode supports isolated multi-node tests. Public transport is an explicit
// operator choice; enabling P2P never exposes the RPC, gRPC or wallet interfaces.
func validatePeers(cfg *cmtcfg.Config, public bool) error {
	if err := cfg.ValidateBasic(); err != nil {
		return err
	}
	if !strings.HasPrefix(cfg.P2P.ListenAddress, "tcp://") {
		return fmt.Errorf("P2P listener must use tcp://")
	}
	if err := validatePeerEndpoint(strings.TrimPrefix(cfg.P2P.ListenAddress, "tcp://"), public, true); err != nil {
		return err
	}
	for _, list := range []string{cfg.P2P.PersistentPeers, cfg.P2P.Seeds} {
		seen := map[string]bool{}
		if list == "" {
			continue
		}
		for _, peer := range strings.Split(list, ",") {
			parts := strings.Split(strings.TrimSpace(peer), "@")
			if len(parts) != 2 {
				return fmt.Errorf("peer must be <40 hex node ID>@<host>:<port>")
			}
			id, err := hex.DecodeString(parts[0])
			if err != nil || len(id) != 20 || seen[strings.ToLower(parts[0])] {
				return fmt.Errorf("invalid or duplicate peer node ID")
			}
			seen[strings.ToLower(parts[0])] = true
			if err := validatePeerEndpoint(parts[1], public, false); err != nil {
				return err
			}
		}
	}
	if cfg.P2P.ExternalAddress != "" {
		if !public {
			return fmt.Errorf("advertised external address requires --p2p.public")
		}
		if err := validatePeerEndpoint(strings.TrimPrefix(cfg.P2P.ExternalAddress, "tcp://"), true, false); err != nil {
			return err
		}
	}
	if !public && (cfg.P2P.PexReactor || cfg.P2P.SeedMode) {
		return fmt.Errorf("peer discovery requires --p2p.public")
	}
	if cfg.StateSync.Enable {
		if len(cfg.StateSync.RPCServers) < 2 || cfg.StateSync.TrustHeight <= 0 || cfg.StateSync.TrustPeriod <= 0 || cfg.StateSync.TrustPeriod >= 7*24*time.Hour {
			return fmt.Errorf("state sync needs two RPC servers, a trusted height, and a trust period shorter than seven days")
		}
		hash, err := hex.DecodeString(cfg.StateSync.TrustHash)
		if err != nil || len(hash) != 32 {
			return fmt.Errorf("state sync trust hash must contain 32 bytes of hex")
		}
		seen := map[string]bool{}
		for _, endpoint := range cfg.StateSync.RPCServers {
			u, err := url.Parse(endpoint)
			if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
				return fmt.Errorf("invalid state sync RPC URL")
			}
			if seen[u.Host] {
				return fmt.Errorf("state sync RPC servers must be distinct")
			}
			seen[u.Host] = true
			if err := validatePeerEndpoint(u.Host, public, false); err != nil {
				return err
			}
		}
	}
	return nil
}

func validatePeerEndpoint(endpoint string, public, listener bool) error {
	host, port, err := net.SplitHostPort(endpoint)
	if err != nil {
		return fmt.Errorf("invalid P2P endpoint: %w", err)
	}
	n, err := strconv.Atoi(port)
	if err != nil || n < 1 || n > 65535 || host == "" || strings.ContainsAny(host, " /\\@?#\t\r\n") {
		return fmt.Errorf("invalid P2P host or port")
	}
	ip := net.ParseIP(host)
	if !public && (ip == nil || !ip.IsLoopback()) {
		return fmt.Errorf("non-loopback peers/listeners require --p2p.public")
	}
	if listener && ip == nil {
		return fmt.Errorf("P2P listener must use a literal IP address")
	}
	if !listener && ip != nil && (ip.IsUnspecified() || ip.IsMulticast()) {
		return fmt.Errorf("peer address must be a unicast destination")
	}
	return nil
}
