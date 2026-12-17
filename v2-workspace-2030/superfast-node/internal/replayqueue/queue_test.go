package replayqueue

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func receiveWork[T any](t *testing.T, queue *Queue[T]) *Work[T] {
	t.Helper()
	select {
	case work := <-queue.Ready():
		return work
	case <-time.After(time.Second):
		t.Fatal("replay task was not admitted")
		return nil
	}
}

func receiveResult(t *testing.T, result <-chan error) error {
	t.Helper()
	select {
	case err := <-result:
		return err
	case <-time.After(time.Second):
		t.Fatal("replay waiter did not finish")
		return nil
	}
}

func TestAcknowledgementWaitsForExecutionAndPreservesError(t *testing.T) {
	queue := New[int](1)
	defer queue.Close()
	result := make(chan error, 1)
	go func() { result <- queue.Submit(context.Background(), 42) }()
	work := receiveWork(t, queue)
	select {
	case err := <-result:
		t.Fatalf("acknowledged before execution: %v", err)
	default:
	}
	expected := errors.New("durable commit failed")
	var calls int
	apply := func(ctx context.Context, value int) error {
		calls++
		if value != 42 || ctx.Err() != nil {
			t.Fatalf("wrong task: value=%d error=%v", value, ctx.Err())
		}
		return expected
	}
	work.Execute(context.Background(), apply)
	work.Execute(context.Background(), apply)
	if err := receiveResult(t, result); !errors.Is(err, expected) || calls != 1 {
		t.Fatalf("acknowledgement=%v execution count=%d", err, calls)
	}
}

func TestCanceledQueuedWorkDoesNotExecute(t *testing.T) {
	queue := New[int](1)
	defer queue.Close()
	ctx, cancel := context.WithCancel(context.Background())
	result := make(chan error, 1)
	go func() { result <- queue.Submit(ctx, 7) }()
	work := receiveWork(t, queue)
	cancel()
	if err := receiveResult(t, result); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled submit: %v", err)
	}
	work.mutex.Lock()
	value := work.value
	work.mutex.Unlock()
	if value != 0 {
		t.Fatal("canceled task retained its payload")
	}
	work.Execute(context.Background(), func(context.Context, int) error {
		t.Fatal("canceled queued replay executed")
		return nil
	})
	// The skipped task releases capacity for the next actor operation.
	go func() { result <- queue.Submit(context.Background(), 8) }()
	receiveWork(t, queue).Execute(context.Background(), func(context.Context, int) error { return nil })
	if err := receiveResult(t, result); err != nil {
		t.Fatal(err)
	}
}

func TestCloseDiscardsReceivedPayload(t *testing.T) {
	queue := New[[]byte](1)
	result := make(chan error, 1)
	go func() { result <- queue.Submit(context.Background(), make([]byte, 4*1024*1024)) }()
	work := receiveWork(t, queue)
	// The actor has received this task but has not started Execute.
	queue.Close()
	if err := receiveResult(t, result); !errors.Is(err, ErrClosed) {
		t.Fatal(err)
	}
	work.mutex.Lock()
	defer work.mutex.Unlock()
	if work.value != nil || len(queue.Ready()) != 0 {
		t.Fatal("closed queue retained its queued payload")
	}
}

func TestCloseDrainsUnreceivedPayloads(t *testing.T) {
	queue := New[[]byte](2)
	defer queue.Close()
	results := make(chan error, 2)
	for index := 0; index < 2; index++ {
		go func() { results <- queue.Submit(context.Background(), make([]byte, 4*1024*1024)) }()
	}
	deadline := time.NewTimer(time.Second)
	defer deadline.Stop()
	ticker := time.NewTicker(time.Millisecond)
	defer ticker.Stop()
	for len(queue.Ready()) != 2 {
		select {
		case <-deadline.C:
			t.Fatal("payloads were not queued")
		case <-ticker.C:
		}
	}
	queue.Close()
	for index := 0; index < 2; index++ {
		if err := receiveResult(t, results); !errors.Is(err, ErrClosed) {
			t.Fatal(err)
		}
	}
	if len(queue.Ready()) != 0 {
		t.Fatal("closed queue retained unread replay payloads")
	}
}

func TestRuntimeCancellationSkipsUnstartedWork(t *testing.T) {
	queue := New[int](1)
	defer queue.Close()
	result := make(chan error, 1)
	go func() { result <- queue.Submit(context.Background(), 1) }()
	work := receiveWork(t, queue)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	work.Execute(ctx, func(context.Context, int) error {
		t.Fatal("work ran after actor cancellation")
		return nil
	})
	if err := receiveResult(t, result); !errors.Is(err, context.Canceled) {
		t.Fatalf("runtime cancellation: %v", err)
	}
}

func TestCancellationReachesRunningExecutor(t *testing.T) {
	for _, source := range []string{"submitter", "runtime", "queue"} {
		t.Run(source, func(t *testing.T) {
			queue := New[int](1)
			defer queue.Close()
			caller, cancelCaller := context.WithCancel(context.Background())
			defer cancelCaller()
			runtimeCtx, cancelRuntime := context.WithCancel(context.Background())
			defer cancelRuntime()
			result := make(chan error, 1)
			go func() { result <- queue.Submit(caller, 1) }()
			work := receiveWork(t, queue)
			entered, exited := make(chan struct{}), make(chan struct{})
			go func() {
				defer close(exited)
				work.Execute(runtimeCtx, func(ctx context.Context, _ int) error {
					close(entered)
					<-ctx.Done()
					return ctx.Err()
				})
			}()
			<-entered
			switch source {
			case "submitter":
				cancelCaller()
			case "runtime":
				cancelRuntime()
			case "queue":
				queue.Close()
			}
			if err := receiveResult(t, result); !errors.Is(err, context.Canceled) && !errors.Is(err, ErrClosed) {
				t.Fatalf("running cancellation: %v", err)
			}
			select {
			case <-exited:
			case <-time.After(time.Second):
				t.Fatal("running executor did not receive cancellation")
			}
		})
	}
}

func TestCloseUnblocksCapacityAndAcknowledgementWaiters(t *testing.T) {
	queue := New[int](1)
	results := make(chan error, 2)
	go func() { results <- queue.Submit(context.Background(), 1) }()
	work := receiveWork(t, queue)
	// A received task still holds its capacity until Execute starts.
	go func() { results <- queue.Submit(context.Background(), 2) }()
	queue.Close()
	queue.Close()
	for index := 0; index < 2; index++ {
		if err := receiveResult(t, results); !errors.Is(err, ErrClosed) {
			t.Fatalf("close: %v", err)
		}
	}
	work.Execute(context.Background(), func(context.Context, int) error {
		t.Fatal("received task executed after queue close")
		return nil
	})
	if err := queue.Submit(context.Background(), 3); !errors.Is(err, ErrClosed) {
		t.Fatalf("admission after close: %v", err)
	}
}

func TestCapacityWaitHonorsCallerCancellation(t *testing.T) {
	queue := New[int](1)
	defer queue.Close()
	first := make(chan error, 1)
	go func() { first <- queue.Submit(context.Background(), 1) }()
	work := receiveWork(t, queue)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := queue.Submit(ctx, 2); !errors.Is(err, context.Canceled) {
		t.Fatalf("full queue cancellation: %v", err)
	}
	work.Execute(context.Background(), func(context.Context, int) error { return nil })
	if err := receiveResult(t, first); err != nil {
		t.Fatal(err)
	}
}

func TestConcurrentAdmissionCloseAndExecution(t *testing.T) {
	for round := 0; round < 20; round++ {
		queue := New[int](4)
		ctx, cancel := context.WithCancel(context.Background())
		var applied atomic.Int64
		actorDone := make(chan struct{})
		go func() {
			defer close(actorDone)
			for {
				select {
				case <-ctx.Done():
					return
				case work := <-queue.Ready():
					work.Execute(ctx, func(context.Context, int) error { applied.Add(1); return nil })
				}
			}
		}()
		var submitters sync.WaitGroup
		for index := 0; index < 32; index++ {
			submitters.Add(1)
			go func(value int) {
				defer submitters.Done()
				err := queue.Submit(context.Background(), value)
				if err != nil && !errors.Is(err, ErrClosed) {
					t.Errorf("concurrent submit: %v", err)
				}
			}(index)
		}
		queue.Close()
		cancel()
		submitters.Wait()
		<-actorDone
		if applied.Load() > 32 {
			t.Fatal("task executed more than once")
		}
	}
}
