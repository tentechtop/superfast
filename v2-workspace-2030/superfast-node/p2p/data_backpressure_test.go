package p2p

import (
	"context"
	"errors"
	"fmt"
	"superfast-node/utils"
	"testing"
	"time"
)

func TestDataRateBackpressureKeepsConnectionAndHeartbeat(t *testing.T) {
	local, remote := testPeerID(31), testPeerID(32)
	host, err := NewHost(HostConfig{PeerID: local, AllowInsecure: true, PeerProtection: PeerProtectionConfig{MaxDataMessagesPerSecond: 1, MaxControlMessagesPerSecond: 10, MessageRateWindow: time.Hour}})
	if err != nil {
		t.Fatal(err)
	}
	defer host.Close()
	handled := make(chan struct{}, 1)
	if err = host.RegisterVoidHandler(ProtocolSpec{ID: ProtocolPoSNativeTransferBatchV1, Name: "/test/native", Class: ProtocolClassData}, func(context.Context, Message) error {
		select {
		case handled <- struct{}{}:
		default:
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	message := testNetworkMessage(t, ProtocolPoSNativeTransferBatchV1, remote, local)
	connection := newScriptedConnection(utils.ProtocolTCP, remote, []Message{message})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan struct{})
	go func() { host.HandleConnection(ctx, connection); close(done) }()
	select {
	case <-handled:
	case <-time.After(time.Second):
		t.Fatal("first data message not handled")
	}
	for i := 0; i < 32; i++ {
		connection.reads <- testNetworkMessage(t, ProtocolPoSNativeTransferBatchV1, remote, local)
	}
	ping, err := NewRequestMessage(remote, ProtocolPingV1, nil)
	if err != nil {
		t.Fatal(err)
	}
	ping.ToPeerID = local
	connection.reads <- ping
	if response := connection.waitWrite(t); response.Type != ProtocolPongV1 {
		t.Fatal("data saturation suppressed heartbeat")
	}
	select {
	case <-done:
		t.Fatal("data saturation disconnected peer")
	default:
	}
	snapshot := host.peerProtection.snapshot(remote, time.Now())
	if snapshot.Blocked || snapshot.Score < 0 {
		t.Fatal("data backpressure became peer ban")
	}
	if host.Metrics().DataMessagesRateLimited == 0 {
		t.Fatal("excess data was not bounded")
	}
	cancel()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("test connection did not close")
	}
}

func TestConsensusRateWindowIsIndependentFromDataAndControl(t *testing.T) {
	protection := newPeerProtection(PeerProtectionConfig{MaxDataMessagesPerSecond: 1, MaxControlMessagesPerSecond: 1, MaxConsensusMessagesPerSecond: 2, MessageRateWindow: time.Hour})
	peer := testPeerID(33)
	now := time.Now()
	for i := 0; i < 100; i++ {
		snapshot, err := protection.acceptInboundMessage(peer, fmt.Sprint("data", i), ProtocolClassData, now)
		if i == 0 && err != nil {
			t.Fatal(err)
		}
		if i > 0 && (!errors.Is(err, ErrRateLimited) || snapshot.Blocked || snapshot.Score != 0) {
			t.Fatal("data overload escaped quota or blocked peer")
		}
	}
	if _, err := protection.acceptInboundMessage(peer, "control", ProtocolClassControl, now); err != nil {
		t.Fatal("data consumed control budget", err)
	}
	for i := 0; i < 2; i++ {
		if _, err := protection.acceptInboundMessage(peer, fmt.Sprint("consensus", i), ProtocolClassConsensus, now); err != nil {
			t.Fatal("data consumed consensus budget", err)
		}
	}
	if _, err := protection.acceptInboundMessage(peer, "consensus-excess", ProtocolClassConsensus, now); !errors.Is(err, ErrRateLimited) {
		t.Fatal("consensus budget unbounded")
	}
}
