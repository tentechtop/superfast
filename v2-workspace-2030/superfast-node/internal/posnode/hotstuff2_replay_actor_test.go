package posnode

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"superfast-node/database"
	"superfast-node/structure"
)

func waitReplayQueued(t *testing.T, driver *hotStuff2Driver) {
	t.Helper()
	deadline := time.NewTimer(2 * time.Second)
	defer deadline.Stop()
	ticker := time.NewTicker(time.Millisecond)
	defer ticker.Stop()
	for driver.app.PendingReplay() == 0 {
		select {
		case <-deadline.C:
			t.Fatal("historical replay was not queued")
		case <-ticker.C:
		}
	}
}

func runReplayActor(t *testing.T, driver *hotStuff2Driver) func() {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		driver.run(ctx)
	}()
	var once sync.Once
	stop := func() {
		once.Do(func() {
			cancel()
			select {
			case <-done:
			case <-time.After(5 * time.Second):
				t.Error("replay actor did not stop")
			}
		})
	}
	t.Cleanup(stop)
	return stop
}

func TestHotStuff2ActorReplayFairnessAndCancellation(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	fixture.round(t, 1)
	var source *posNode
	for _, node := range fixture.nodes {
		source = node
		break
	}
	t.Run("continuous-events-cannot-starve-certified-replay", func(t *testing.T) {
		observer := newHS2SyncObserver(t, source, "actor-fairness")
		driver := observer.hotStuff2
		query := hs2SyncQuery(observer)
		response, err := source.buildHotStuff2SyncResponse(query)
		if err != nil {
			t.Fatal(err)
		}
		// Each request handler synchronously queues its successor before it
		// returns, sustaining work without an independently scheduled producer.
		// The actor can pop that successor before Inspect acquires its lock, so
		// an instantaneous queue length misses work that is already in flight.
		requestHash := structure.Hash{0x73}
		request := hotStuff2Packet{Kind: "request", Request: requestHash, From: "offline-requester"}
		packetWire, err := marshalHotStuff2Packet(hotStuff2Packet{Kind: "block"})
		if err != nil {
			t.Fatal(err)
		}
		if err := observer.db.Update(database.TableCheckpoint, hotStuff2PacketKey(requestHash), packetWire); err != nil {
			t.Fatal(err)
		}
		var deliveries atomic.Uint64
		firstDelivery := make(chan struct{})
		driver.sendPeer = func(context.Context, string, hotStuff2Packet) error {
			if err := driver.enqueue(request); err != nil {
				return err
			}
			if deliveries.Add(1) == 1 {
				close(firstDelivery)
			}
			return nil
		}
		if err := driver.enqueue(request); err != nil {
			t.Fatal(err)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		stop := runReplayActor(t, driver)
		select {
		case <-firstDelivery:
		case <-ctx.Done():
			t.Fatal("continuous request loop did not start")
		}
		result := make(chan error, 1)
		go func() { result <- driver.app.SubmitSync(ctx, query, response) }()
		select {
		case err := <-result:
			if err != nil {
				t.Fatalf("continuous events starved certified replay: %v", err)
			}
		case <-ctx.Done():
			t.Fatal("continuous events starved certified replay")
		}
		stop()
		if deliveries.Load() == 0 {
			t.Fatal("test did not sustain competing request deliveries")
		}
		if observer.ledger.Head().FinalizedHash != source.ledger.Head().FinalizedHash {
			t.Fatal("acknowledged replay did not durably install the certified prefix")
		}
		t.Logf("certified replay completed with %d competing request deliveries", deliveries.Load())
	})
	t.Run("canceled-queued-replay-does-not-write-candidate-or-finality", func(t *testing.T) {
		observer := newHS2SyncObserver(t, source, "actor-cancel")
		driver := observer.hotStuff2
		query := hs2SyncQuery(observer)
		response, err := source.buildHotStuff2SyncResponse(query)
		if err != nil {
			t.Fatal(err)
		}
		before := observer.ledger.Head()
		ctx, cancel := context.WithCancel(context.Background())
		result := make(chan error, 1)
		go func() { result <- driver.app.SubmitSync(ctx, query, response) }()
		waitReplayQueued(t, driver)
		cancel()
		if err := <-result; !errors.Is(err, context.Canceled) {
			t.Fatalf("canceled replay: %v", err)
		}
		stop := runReplayActor(t, driver)
		deadline := time.Now().Add(2 * time.Second)
		for driver.app.PendingReplay() != 0 && time.Now().Before(deadline) {
			time.Sleep(time.Millisecond)
		}
		stop()
		if driver.app.PendingReplay() != 0 || driver.app.Inspect().CandidateCount != 0 || observer.ledger.Head() != before {
			t.Fatal("canceled queued replay changed candidates or finalized ledger")
		}
		hash, err := response.Packets[0].Native.Hash()
		if err != nil {
			t.Fatal(err)
		}
		if _, found, err := observer.ledger.BlockByHash(hash); err != nil || found {
			t.Fatalf("canceled replay saved a historical candidate: found=%v error=%v", found, err)
		}
	})
}
