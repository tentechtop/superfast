package p2p

import (
	"context"
	"errors"
	"testing"
	"time"

	"superfast-node/utils"
)

type failedBroadcastConnection struct{ Connection }

func (connection failedBroadcastConnection) WriteMessage(context.Context, Message) error {
	return errors.New("injected direct write failure")
}

func TestBroadcastReportsSuccessfulRelayAsSuccess(t *testing.T) {
	for _, path := range []string{"dial_failure", "write_failure"} {
		t.Run(path, func(t *testing.T) {
			source, relay, target := testPeerID(133), testPeerID(134), testPeerID(135)
			host, err := NewHost(HostConfig{PeerID: source, AllowInsecure: true, DialTimeout: 20 * time.Millisecond})
			if err != nil {
				t.Fatal(err)
			}
			defer host.Close()
			if err := host.AddPeer(mustTestPeer(t, target, utils.ProtocolTCP, 5135)); err != nil {
				t.Fatal(err)
			}
			relayPeer := mustTestPeer(t, relay, utils.ProtocolTCP, 5134)
			relayPeer.Capabilities = PeerCapabilityRelay
			if err := host.AddPeer(relayPeer); err != nil {
				t.Fatal(err)
			}
			relayConnection := newScriptedConnection(utils.ProtocolTCP, relay, nil)
			setHostConnectionForTest(host, relay, relayConnection)
			if path == "write_failure" {
				connection := failedBroadcastConnection{newScriptedConnection(utils.ProtocolTCP, target, nil)}
				setHostConnectionForTest(host, target, connection)
				host.mutex.Lock()
				host.connectionStates[target] = ConnectionState{ConnectionID: connection.ID()}
				host.mutex.Unlock()
			}
			message, err := NewMessage(ProtocolPingV1, []byte("broadcast relay regression"))
			if err != nil {
				t.Fatal(err)
			}
			if err := host.Broadcast(context.Background(), []string{target}, message); err != nil {
				t.Fatalf("delivered relay reported failure: %v", err)
			}
			written := relayConnection.waitWrite(t)
			envelope, err := UnmarshalRelayMessageBinary(written.Payload, defaultRelayPayloadSize)
			if err != nil || envelope.TargetPeerID != target {
				t.Fatalf("incorrect relay delivery: %+v, %v", envelope, err)
			}
		})
	}
}
