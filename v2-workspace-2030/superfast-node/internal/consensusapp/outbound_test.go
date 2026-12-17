package consensusapp

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"

	"superfast-node/consensus"
	"superfast-node/structure"
)

func newOutboundDriver(t *testing.T) *Service {
	t.Helper()
	queue, err := newOutbox(50, 4*1024*1024)
	if err != nil {
		t.Fatal(err)
	}
	driver := &Service{ports: Ports{History: &testPorts{}, Codec: testCodec{}, Transport: &testTransport{}}, outbox: queue}
	driver.epoch.Snapshot.SnapshotStateRoot[0] = 1
	driver.view.Store(1)
	return driver
}

func TestHotStuff2OutboundRetriesOwnedWireUntilAuthenticatedStaleness(t *testing.T) {
	driver := newOutboundDriver(t)
	root := driver.epoch.Snapshot.SnapshotStateRoot
	vote := consensus.HotStuff2Vote{Certificate: consensus.HotStuff2QC{Phase: consensus.HotStuff2Prepare, View: 1, Height: 1, CommitteeRoot: root}, VoterID: "validator", Signature: []byte{7}}
	anchor := consensus.HotStuff2CommitProof{Commit: consensus.HotStuff2QC{Signature: []byte{9}}}
	driver.epoch.AnchorProof = &anchor
	action := consensus.HotStuff2Action{Kind: "vote", Vote: &vote, Targets: []consensus.ValidatorID{"collector"}}
	var sent [][]byte
	failure := errors.New("collector disconnected")
	driver.ports.Transport.(*testTransport).send = func(_ context.Context, targets []consensus.ValidatorID, packet Packet) error {
		if !reflect.DeepEqual(targets, []consensus.ValidatorID{"collector"}) {
			t.Fatalf("targets aliased caller state: %v", targets)
		}
		wire, err := (testCodec{}).Encode(packet)
		if err != nil {
			t.Fatal(err)
		}
		sent = append(sent, wire)
		if len(sent) == 1 {
			return failure
		}
		// A transport adapter can mutate its copy without corrupting retries.
		packet.Vote.Signature[0] = 77
		packet.AnchorProof.Commit.Signature[0] = 88
		targets[0] = "mutated transport target"
		return nil
	}
	if err := driver.dispatch(context.Background(), []consensus.HotStuff2Action{action}); !errors.Is(err, failure) {
		t.Fatal(err)
	}
	vote.Signature[0], anchor.Commit.Signature[0] = 1, 2
	action.Targets[0] = "mutated action target"
	for index := 0; index < 2; index++ {
		if err := driver.retryOutbound(context.Background(), time.Now().Add(time.Duration(index+1)*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	if len(sent) != 3 || !bytes.Equal(sent[0], sent[1]) || !bytes.Equal(sent[0], sent[2]) {
		t.Fatal("retry wire changed or transport success incorrectly acknowledged delivery")
	}
	if count, _ := driver.outbox.Size(); count != 1 {
		t.Fatal("successful transport lost the unacknowledged vote")
	}
	driver.epoch.Snapshot.SnapshotStateRoot[0]++
	if err := driver.retryOutbound(context.Background(), time.Now().Add(4*time.Second)); err != nil {
		t.Fatal(err)
	}
	if count, _ := driver.outbox.Size(); count != 0 || len(sent) != 3 {
		t.Fatal("old committee vote was retransmitted")
	}
}

func TestHotStuff2ProposalDoesNotResetControlRetryClockOrReadDatabase(t *testing.T) {
	driver := newOutboundDriver(t)
	now := time.Now()
	var order []string
	driver.ports.Transport.(*testTransport).send = func(_ context.Context, _ []consensus.ValidatorID, packet Packet) error {
		order = append(order, packet.Kind)
		return nil
	}
	vote := consensus.HotStuff2Vote{Certificate: consensus.HotStuff2QC{Phase: consensus.HotStuff2Prepare, Height: 1, CommitteeRoot: driver.epoch.Snapshot.SnapshotStateRoot}}
	if err := driver.queueOutbound(context.Background(), nil, Packet{Kind: "vote", Vote: &vote}, now); err != nil {
		t.Fatal(err)
	}
	proposal := Packet{Kind: "proposal", Native: &consensus.BlockProposal{Header: consensus.BlockHeader{ConsensusProtocol: consensus.HotStuff2Protocol, EpochSnapshotRoot: driver.epoch.Snapshot.SnapshotStateRoot}}, Proposal: &consensus.HotStuff2Proposal{Block: consensus.HotStuff2Block{View: 1}}}
	if err := driver.queueOutbound(context.Background(), nil, proposal, now.Add(200*time.Millisecond)); err != nil {
		t.Fatal(err)
	}
	order = nil
	if err := driver.retryOutbound(context.Background(), now.Add(250*time.Millisecond)); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(order, []string{"vote"}) {
		t.Fatalf("proposal delayed control retry: %v", order)
	}
	// The driver has no database in this test: retransmission uses its admitted
	// wire, while durable proposal recovery still happens in tick after restart.
	driver.produced = 1
	order = nil
	if err := driver.retryOutbound(context.Background(), now.Add(500*time.Millisecond)); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(order, []string{"vote", "proposal"}) {
		t.Fatalf("cached proposal was not fairly retransmitted: %v", order)
	}
	driver.view.Store(2)
	if err := driver.retryOutbound(context.Background(), now.Add(750*time.Millisecond)); err != nil {
		t.Fatal(err)
	}
	if count, _ := driver.outbox.Size(); count != 1 {
		t.Fatal("previous-view proposal stayed resident")
	}
}

func TestHotStuff2OutboundBudgetIsTransportOnlyAndClamped(t *testing.T) {
	for _, item := range []struct {
		delay int
		want  time.Duration
	}{
		{-1, 250 * time.Millisecond},
		{50, 250 * time.Millisecond},
		{62, 250 * time.Millisecond},
		{63, 252 * time.Millisecond},
		{250, time.Second},
		{500, 2 * time.Second},
		{int(^uint(0) >> 1), 2 * time.Second},
	} {
		t.Run(fmt.Sprint(item.delay), func(t *testing.T) {
			if actual := outboundBudget(item.delay); actual != item.want {
				t.Fatalf("send budget=%s, want %s", actual, item.want)
			}
		})
	}
}

func TestHotStuff2OutboundCanceledDispatchRetainsMessageWithoutSending(t *testing.T) {
	driver := newOutboundDriver(t)
	driver.ports.Transport.(*testTransport).send = func(context.Context, []consensus.ValidatorID, Packet) error {
		t.Fatal("canceled dispatch reached transport")
		return nil
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := driver.queueOutbound(ctx, nil, Packet{Kind: "request", Request: structure.Hash{1}}, time.Now()); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	if count, _ := driver.outbox.Size(); count != 1 {
		t.Fatal("canceled dispatch discarded queued output")
	}
}
