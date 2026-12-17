package consensusapp

import (
	"context"
	"errors"
	"reflect"
	"superfast-node/structure"
	"sync/atomic"
	"testing"
	"time"

	"superfast-node/consensus"
)

func TestDurablePortAcknowledgesBeforeSigningAndTransport(t *testing.T) {
	service, port, signer, _, now := newApplicationFixture(t, false)
	var order []string
	port.saveSafety = func(state consensus.HotStuff2State) error {
		order = append(order, "durable")
		port.safety = &state
		return nil
	}
	rawSigner := &testSigner{pair: signer.pair}
	signer.sign = func(message []byte) ([]byte, error) {
		if port.safety == nil || port.safety.StoppedView != 1 {
			t.Fatal("signature preceded durable timeout choice")
		}
		order = append(order, "sign")
		return rawSigner.Sign(message)
	}
	service.ports.Transport.(*testTransport).send = func(context.Context, []consensus.ValidatorID, Packet) error {
		order = append(order, "send")
		return nil
	}
	if err := service.Tick(context.Background(), now.Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	if len(order) < 3 || order[0] != "durable" || order[1] != "sign" {
		t.Fatalf("unsafe output ordering: %v", order)
	}
}

func TestDurableFailureLatchesOwnerAndNotifiesSupervisorOnce(t *testing.T) {
	service, port, signer, observer, now := newApplicationFixture(t, false)
	failure := errors.New("durable safety journal unavailable")
	var writes, signs, sends int
	port.saveSafety = func(consensus.HotStuff2State) error { writes++; return failure }
	signer.sign = func([]byte) ([]byte, error) { signs++; return nil, nil }
	service.ports.Transport.(*testTransport).send = func(context.Context, []consensus.ValidatorID, Packet) error { sends++; return nil }
	for index := 1; index <= 3; index++ {
		if err := service.Tick(context.Background(), now.Add(time.Duration(index)*time.Second)); !errors.Is(err, failure) {
			t.Fatal(err)
		}
	}
	if err := service.Handle(context.Background(), Packet{Kind: "request"}, now); !errors.Is(err, failure) {
		t.Fatal(err)
	}
	if writes != 1 || signs != 0 || sends != 0 || len(observer.failures) != 1 || !errors.Is(observer.failures[0], failure) {
		t.Fatalf("failed signer remained live: writes=%d signs=%d sends=%d notifications=%d", writes, signs, sends, len(observer.failures))
	}
}

func TestRecoveryRejectsCorruptSafetyBeforeAnySignature(t *testing.T) {
	service, port, signer, _, now := newApplicationFixture(t, false)
	var signs int
	signer.sign = func([]byte) ([]byte, error) { signs++; return nil, nil }
	port.loadSafety = func() (consensus.HotStuff2State, bool, error) {
		return consensus.HotStuff2State{View: 1, Locked: &consensus.HotStuff2QC{Phase: consensus.HotStuff2Prepare, View: 1, Height: 1, BlockHash: mustHash("forged-lock"), CommitteeRoot: service.epoch.Snapshot.SnapshotStateRoot}}, true, nil
	}
	if _, err := New(service.config, service.ports, now); err == nil {
		t.Fatal("corrupt persisted lock restored")
	}
	if signs != 0 {
		t.Fatal("recovery signed before validating durable safety")
	}
}

func TestCanceledExecutionCannotPublishCandidate(t *testing.T) {
	service, port, _, _, now := newApplicationFixture(t, false)
	ctx, cancel := context.WithCancel(context.Background())
	writes := 0
	port.saveCandidate = func(Candidate, Packet) error { writes++; return nil }
	port.build = func(context.Context, BuildRequest) (consensus.BlockProductionResult, error) {
		cancel()
		return consensus.BlockProductionResult{Proposal: consensus.BlockProposal{Header: consensus.BlockHeader{ChainID: service.config.ChainID, ConsensusProtocol: consensus.HotStuff2Protocol}}}, nil
	}
	if err := service.Tick(ctx, now.Add(200*time.Millisecond)); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	if writes != 0 || service.Inspect().CandidateCount != 0 {
		t.Fatal("canceled execution reached durable candidate port")
	}
}

func TestActorModeRejectsSecondDispatchAndCloseUnblocksReplay(t *testing.T) {
	service, _, _, _, _ := newApplicationFixture(t, true)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); service.Run(ctx) }()
	deadline := time.Now().Add(2 * time.Second)
	for service.mode.Load() != 1 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if service.mode.Load() != 1 {
		cancel()
		t.Fatal("actor did not start")
	}
	for _, err := range []error{service.Tick(context.Background(), time.Now()), service.Handle(context.Background(), Packet{}, time.Now()), service.ApplySync(context.Background(), SyncRequest{}, SyncResponse{}, time.Now())} {
		if !errors.Is(err, ErrActorRunning) {
			cancel()
			t.Fatalf("concurrent synchronous owner accepted: %v", err)
		}
	}
	if _, ok := service.Poll(); ok {
		cancel()
		t.Fatal("offline poll consumed a running actor's queue")
	}
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("actor shutdown blocked")
	}
	if err := service.Enqueue(Packet{}); !errors.Is(err, ErrClosed) {
		t.Fatal(err)
	}
	if err := service.SubmitSync(context.Background(), SyncRequest{}, SyncResponse{}); err == nil {
		t.Fatal("closed actor retained replay")
	}
}

func TestInspectionCannotMutateActorCommitteeOrState(t *testing.T) {
	service, _, _, _, _ := newApplicationFixture(t, true)
	before := service.Inspect()
	detached := service.Inspect()
	detached.Epoch.Snapshot.Validators[0].BLSPublicKey[0] ^= 1
	detached.Epoch.Snapshot.Validators[0].StakeLamports++
	after := service.Inspect()
	if !reflect.DeepEqual(before, after) {
		t.Fatal("inspection exposed mutable actor state")
	}
}

func TestRuntimeCancellationDropsPendingReplayBeforeApplication(t *testing.T) {
	service, _, _, _, _ := newApplicationFixture(t, true)
	replayCtx, cancelReplay := context.WithCancel(context.Background())
	result := make(chan error, 1)
	go func() { result <- service.SubmitSync(replayCtx, SyncRequest{}, SyncResponse{}) }()
	deadline := time.Now().Add(2 * time.Second)
	for service.PendingReplay() == 0 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if service.PendingReplay() != 1 {
		cancelReplay()
		t.Fatal("replay did not queue")
	}
	cancelReplay()
	if err := <-result; !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	runtimeCtx, stop := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() { defer close(stopped); service.Run(runtimeCtx) }()
	for service.PendingReplay() != 0 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	stop()
	<-stopped
	if service.Inspect().CandidateCount != 0 || service.Inspect().Failure != nil {
		t.Fatal("canceled pending replay changed application")
	}
}

func TestRunWaitsForAcceptedOfflineTransition(t *testing.T) {
	service, port, _, _, now := newApplicationFixture(t, true)
	entered, release := make(chan struct{}), make(chan struct{})
	var completed atomic.Bool
	port.saveSafety = func(consensus.HotStuff2State) error { close(entered); <-release; completed.Store(true); return nil }
	offlineDone := make(chan error, 1)
	go func() { offlineDone <- service.Tick(context.Background(), now.Add(time.Second)) }()
	<-entered
	if service.gate.TryLock() {
		service.gate.Unlock()
		close(release)
		t.Fatal("offline dispatch did not hold ownership gate")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	actorDone := make(chan struct{})
	go func() { defer close(actorDone); service.Run(ctx) }()
	if service.mode.Load() != 0 {
		close(release)
		t.Fatal("Run entered during a blocked offline safety transaction")
	}
	close(release)
	if err := <-offlineDone; err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for service.mode.Load() != 1 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if service.mode.Load() != 1 || !completed.Load() {
		t.Fatal("Run did not wait for the accepted transition")
	}
	cancel()
	<-actorDone
}

func TestContinuousConsensusEventsYieldToReplay(t *testing.T) {
	service, port, _, _, _ := newApplicationFixture(t, true)
	request := Packet{Kind: "request", Request: mustHash("request-loop"), From: "request-peer"}
	port.packets = map[structure.Hash]Packet{request.Request: {Kind: "block"}}
	var deliveries atomic.Uint64
	service.ports.Transport.(*testTransport).peer = func(context.Context, string, Packet) error { deliveries.Add(1); return service.Enqueue(request) }
	if err := service.Enqueue(request); err != nil {
		t.Fatal(err)
	}
	query := SyncRequest{ChainID: service.config.ChainID, Identity: service.config.Identity, Genesis: service.config.Genesis}
	response := SyncResponse{ChainID: query.ChainID, Identity: query.Identity, Genesis: query.Genesis}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	result := make(chan error, 1)
	go func() { result <- service.SubmitSync(ctx, query, response) }()
	deadline := time.Now().Add(time.Second)
	for service.PendingReplay() != 1 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if service.PendingReplay() != 1 {
		t.Fatal("replay was not queued")
	}
	var beforeReplay uint64
	var queuedAtReplay int
	port.headRead = func() { beforeReplay = deliveries.Load(); queuedAtReplay = len(service.events) }
	done := make(chan struct{})
	go func() { defer close(done); service.Run(ctx) }()
	err := <-result
	cancel()
	<-done
	if err == nil || errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("replay did not receive its bounded turn: %v", err)
	}
	if beforeReplay > 16 {
		t.Fatalf("replay waited for %d continuous events", beforeReplay)
	}
	if queuedAtReplay == 0 {
		t.Fatal("competing event queue was not sustained")
	}
}
