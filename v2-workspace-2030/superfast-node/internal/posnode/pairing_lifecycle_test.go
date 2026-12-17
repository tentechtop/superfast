package posnode

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"reflect"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"superfast-node/database"
	"superfast-node/rpc"
)

// Only Close is usable: canceled activation must never query or mutate storage.
type pairingCloseStore struct {
	database.ManagedStore
	closed atomic.Int32
}

func (store *pairingCloseStore) Close() error { store.closed.Add(1); return nil }

func pairingLifecycleNode(t *testing.T, ctx context.Context) *posNode {
	t.Helper()
	return &posNode{
		config: nodeConfig{NodeName: "pairing-only", ConfigPath: filepath.Join(t.TempDir(), "must-not-read", "node.json")},
		logger: slog.New(slog.NewTextHandler(io.Discard, nil)), runtimeContext: ctx,
		terminalErrors: make(chan error, 1),
	}
}

func waitPairingResult(t *testing.T, result <-chan error) error {
	t.Helper()
	select {
	case err := <-result:
		return err
	case <-time.After(time.Second):
		t.Fatal("pairing transition did not finish")
		return nil
	}
}

func TestPairingActivationRejectsCanceledOrStoppedAdmission(t *testing.T) {
	for _, name := range []string{"canceled", "workers_stopped", "no_runtime_context"} {
		t.Run(name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			node := pairingLifecycleNode(t, ctx)
			store := &pairingCloseStore{}
			node.db = store
			if name == "canceled" {
				cancel()
			}
			if name == "workers_stopped" {
				node.workers.Stop()
			}
			if name == "no_runtime_context" {
				node.runtimeContext = nil
			}
			session := &validatorPairingSession{state: "awaiting_activation", completedResult: rpc.ValidatorPairingCompleteResult{State: "awaiting_activation", ActivationNote: "unchanged"}}
			before := session.completedResult
			if node.startPairedValidatorActivation(session) {
				t.Fatal("accepted activation after cancellation/worker stop")
			}
			select {
			case <-node.workers.Stop():
			default:
				t.Fatal("rejected activation left background work")
			}
			if node.pairingActivationRunning || session.state != "awaiting_activation" || !reflect.DeepEqual(session.completedResult, before) {
				t.Fatal("rejected activation changed session state")
			}
			if node.config.NodeName != "pairing-only" || node.db != store || store.closed.Load() != 0 || node.ledger != nil || node.host != nil || node.hotStuff2 != nil {
				t.Fatal("rejected activation changed runtime resources")
			}
		})
	}
}

func TestPairingCanceledActivationPrecedesConfigurationIO(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	node := pairingLifecycleNode(t, ctx)
	if err := node.activatePairedValidatorRuntime(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled activation reached config loading: %v", err)
	}
	if _, err := os.Stat(filepath.Dir(node.config.ConfigPath)); !os.IsNotExist(err) {
		t.Fatalf("canceled activation touched configuration path: %v", err)
	}
	if node.db != nil || node.ledger != nil || node.host != nil || node.hotStuff2 != nil {
		t.Fatal("canceled activation allocated resources")
	}
}

func TestPairingPreparedActivationCanceledWhileTransitionQueued(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	node := pairingLifecycleNode(t, ctx)
	originalStore, preparedStore := &pairingCloseStore{}, &pairingCloseStore{}
	node.db = originalStore
	prepared := &posNode{config: nodeConfig{NodeName: "must-not-adopt"}, db: preparedStore}
	node.runtimeTransition.Lock()
	var unlock sync.Once
	unlockTransition := func() { unlock.Do(node.runtimeTransition.Unlock) }
	t.Cleanup(unlockTransition)
	entered, result := make(chan struct{}), make(chan error, 1)
	go func() { close(entered); result <- node.activatePreparedValidatorRuntime(ctx, prepared) }()
	<-entered
	select {
	case err := <-result:
		t.Fatalf("activation crossed a held transition lock: %v", err)
	case <-time.After(20 * time.Millisecond):
	}
	cancel()
	unlockTransition()
	if err := waitPairingResult(t, result); !errors.Is(err, context.Canceled) {
		t.Fatalf("queued activation did not observe cancellation: %v", err)
	}
	if node.config.NodeName != "pairing-only" || node.db != originalStore || node.ledger != nil || node.host != nil || node.hotStuff2 != nil {
		t.Fatal("canceled queued activation adopted prepared runtime")
	}
	if preparedStore.closed.Load() != 1 || originalStore.closed.Load() != 0 {
		t.Fatalf("resource ownership after canceled handoff: prepared=%d original=%d", preparedStore.closed.Load(), originalStore.closed.Load())
	}
}

func TestPairingPreparedActivationAlreadyCanceledClosesOnlyUnadoptedResources(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	node := pairingLifecycleNode(t, ctx)
	preparedStore := &pairingCloseStore{}
	prepared := &posNode{config: nodeConfig{NodeName: "must-not-adopt"}, db: preparedStore}
	if err := node.activatePreparedValidatorRuntime(ctx, prepared); !errors.Is(err, context.Canceled) {
		t.Fatalf("pre-canceled handoff returned %v", err)
	}
	if preparedStore.closed.Load() != 1 || node.config.NodeName != "pairing-only" || node.db != nil || node.host != nil {
		t.Fatal("pre-canceled handoff changed resource ownership")
	}
}

// Admission reads Err once before starting a worker. Hold that worker at its
// first cancellation check to observe Stop's drain contract without real IO.
type pairingActivationGate struct {
	context.Context
	calls   atomic.Int32
	entered chan struct{}
	release chan struct{}
}

func (gate *pairingActivationGate) Err() error {
	if gate.calls.Add(1) == 2 {
		close(gate.entered)
		<-gate.release
	}
	return gate.Context.Err()
}

func TestPairingAdmittedActivationIsIncludedInWorkerDrain(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	gate := &pairingActivationGate{Context: ctx, entered: make(chan struct{}), release: make(chan struct{})}
	var release sync.Once
	openGate := func() { release.Do(func() { close(gate.release) }) }
	t.Cleanup(openGate)
	node := pairingLifecycleNode(t, gate)
	session := &validatorPairingSession{state: "activating"}
	admitted := make(chan bool, 1)
	go func() { admitted <- node.startPairedValidatorActivation(session) }()
	select {
	case ok := <-admitted:
		if !ok {
			t.Fatal("initial activation was rejected")
		}
	case <-time.After(time.Second):
		t.Fatal("activation admission did not return")
	}
	select {
	case <-gate.entered:
	case <-time.After(time.Second):
		t.Fatal("admitted worker never entered activation")
	}
	drained := node.workers.Stop()
	select {
	case <-drained:
		t.Fatal("worker group drained while activation was still running")
	default:
	}
	cancel()
	openGate()
	select {
	case <-drained:
	case <-time.After(time.Second):
		t.Fatal("canceled activation did not release worker admission")
	}
	if node.pairingActivationRunning || session.state != "activation_failed" || session.completedResult.ActivationError != context.Canceled.Error() {
		t.Fatalf("activation completion not visible after drain: running=%v state=%s result=%+v", node.pairingActivationRunning, session.state, session.completedResult)
	}
	if node.db != nil || node.ledger != nil || node.host != nil {
		t.Fatal("drained canceled activation installed resources")
	}
	if node.startPairedValidatorActivation(session) {
		t.Fatal("activation restarted after drain")
	}
}

func TestPairingListenerShutdownSharesActivationTransitionLock(t *testing.T) {
	node := pairingLifecycleNode(t, context.Background())
	node.runtimeTransition.Lock()
	var unlock sync.Once
	unlockTransition := func() { unlock.Do(node.runtimeTransition.Unlock) }
	t.Cleanup(unlockTransition)
	entered, result := make(chan struct{}), make(chan error, 1)
	go func() { close(entered); result <- node.closeP2P(context.Background()) }()
	<-entered
	select {
	case err := <-result:
		t.Fatalf("listener shutdown bypassed activation transition lock: %v", err)
	case <-time.After(20 * time.Millisecond):
	}
	unlockTransition()
	if err := waitPairingResult(t, result); err != nil {
		t.Fatal(err)
	}
}
