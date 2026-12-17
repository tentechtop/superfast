package p2p

import (
	"errors"
	"superfast-node/utils"
	"testing"
	"time"
)

func TestExpiredDynamicBlockRestoresDialCandidates(t *testing.T) {
	local, remote := testPeerID(21), testPeerID(22)
	host, err := NewHost(HostConfig{PeerID: local, AllowInsecure: true}, newCoalescingDialTransport(utils.ProtocolTCP))
	if err != nil {
		t.Fatal(err)
	}
	defer host.Close()
	peer, err := NewPeer(remote, []utils.MultiAddress{testAddress(t, utils.ProtocolTCP, 45222, remote)})
	if err != nil {
		t.Fatal(err)
	}
	if err = host.AddPeer(peer); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	old := now.Add(-2 * host.peerProtection.config.BlockDuration)
	host.penalizePeer(remote, 1000, "synthetic-rate-limit")
	if err = host.checkPeerDialAllowed(remote); !errors.Is(err, ErrPeerBlocked) {
		t.Fatalf("active block bypassed: %v", err)
	}
	// Advance only this synthetic peer's protection timestamp; no sleep or
	// changes to real limits are needed to reproduce expiry bookkeeping.
	host.peerProtection.mutex.Lock()
	state := host.peerProtection.peers[remote]
	state.blockedUntilUnixMilli = old.UnixMilli()
	state.dialBackoffUntilUnixMilli = 0
	host.peerProtection.peers[remote] = state
	host.peerProtection.mutex.Unlock()
	if err = host.checkPeerDialAllowed(remote); err != nil {
		t.Fatal(err)
	}
	restored, _ := host.Peer(remote)
	if restored.Status == PeerStatusBlocked || len(host.dialCandidateAddresses(restored)) == 0 {
		t.Fatal("expired block still removes every usable address")
	}
}

func TestFailedPeerAllowsOnlyCooledRecoveryProbe(t *testing.T) {
	peer, err := NewPeer(testPeerID(24), []utils.MultiAddress{testAddress(t, utils.ProtocolTCP, 45224, testPeerID(24))})
	if err != nil {
		t.Fatal(err)
	}
	peer.FailureCount = 10
	peer.LastErrorUnixMilli = time.Now().UnixMilli()
	if peerDialable(peer, 3) {
		t.Fatal("failed peer bypassed cooldown")
	}
	peer.LastErrorUnixMilli = time.Now().Add(-2 * defaultDialBackoffMax).UnixMilli()
	if !peerDialable(peer, 3) {
		t.Fatal("old failures permanently removed addresses")
	}
	peer.Status = PeerStatusBlocked
	if peerDialable(peer, 3) {
		t.Fatal("active peer ban bypassed")
	}
}
