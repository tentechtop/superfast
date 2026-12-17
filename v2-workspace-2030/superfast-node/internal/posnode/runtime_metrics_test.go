package posnode

import (
	"context"
	goruntime "runtime"
	"sync/atomic"
	"testing"
	"time"
)

func TestHostlessNodeReportsProcessRuntimeMetrics(t *testing.T) {
	node := newConsensusStatusTestNode(t)
	if node.host != nil {
		t.Fatal("test needs a ledger without a network host")
	}
	metrics := node.metricsSnapshot()
	if metrics.RuntimeGoroutines == 0 || metrics.RuntimeHeapBytes == 0 || metrics.RuntimeSysBytes < metrics.RuntimeHeapBytes {
		t.Fatalf("hostless process metrics were omitted: goroutines=%d heap=%d sys=%d", metrics.RuntimeGoroutines, metrics.RuntimeHeapBytes, metrics.RuntimeSysBytes)
	}
	if goruntime.GOOS == "windows" && metrics.RuntimeRSSBytes == 0 {
		t.Fatal("hostless Windows process omitted its resident memory")
	}
	if metrics.P2PConnections != 0 || metrics.P2PSecure {
		t.Fatal("standalone runtime sampling invented network state")
	}
}

func TestHotStuff2MetricsLeaderSurvivesEconomicSlotBoundary(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	var source *posNode
	for _, node := range fixture.nodes {
		source = node
		break
	}
	node := newHS2SyncObserver(t, source, "metrics-economic-horizon")
	node.config.EpochSlots = 1
	now := time.Now()
	driver, err := newHotStuff2Driver(node, now)
	if err != nil {
		t.Fatal(err)
	}
	node.hotStuff2 = driver
	snapshot := node.committee.Load().Epoch
	if err := driver.tick(context.Background(), now.Add(2*time.Second)); err != nil {
		t.Fatal(err)
	}
	view := driver.View()
	if view <= snapshot.EndSlot {
		t.Fatal("test did not advance past the economic slot horizon")
	}
	metrics := node.metricsSnapshot()
	if metrics.CurrentSlot != view || metrics.CurrentLeader != string(driver.app.Leader(view)) {
		t.Fatalf("live HotStuff-2 leader was lost after timeouts: view=%d slot=%d leader=%q", view, metrics.CurrentSlot, metrics.CurrentLeader)
	}
	if node.committee.Load().Epoch.EpochID != snapshot.EpochID || node.ledger.Head().FinalizedHeight != 0 {
		t.Fatal("observing an advanced view changed epoch tenure or finality")
	}
}

func TestHotStuff2MetricsDoNotBlockReplayCommit(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	fixture.round(t, 1)
	fixture.round(t, 2)
	var source *posNode
	for _, node := range fixture.nodes {
		source = node
		break
	}
	observer := newHS2SyncObserver(t, source, "metrics-concurrent-replay")
	stopActor := runReplayActor(t, observer.hotStuff2)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	metricsDone := make(chan struct{})
	firstSample := make(chan struct{})
	var samples atomic.Uint64
	go func() {
		defer close(metricsDone)
		for ctx.Err() == nil {
			observer.metricsSnapshot()
			if samples.Add(1) == 1 {
				close(firstSample)
			}
			goruntime.Gosched()
		}
	}()
	t.Cleanup(func() {
		cancel()
		select {
		case <-metricsDone:
		case <-time.After(5 * time.Second):
			t.Error("concurrent metrics did not stop")
		}
	})
	select {
	case <-firstSample:
	case <-ctx.Done():
		t.Fatal("metrics blocked before historical replay")
	}
	for observer.ledger.Head().FinalizedHeight < 2 {
		query := hs2SyncQuery(observer)
		response, err := source.buildHotStuff2SyncResponse(query)
		if err != nil {
			t.Fatal(err)
		}
		if err := observer.submitHotStuff2Sync(ctx, query, response); err != nil {
			t.Fatalf("metrics prevented certified replay: %v", err)
		}
	}
	cancel()
	<-metricsDone
	stopActor()
	if observer.ledger.Head().FinalizedHash != source.ledger.Head().FinalizedHash || samples.Load() == 0 {
		t.Fatal("metrics and durable replay did not both make progress")
	}
}
