package lifecycle

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestGroupConcurrentAdmissionStopAndIdempotentRelease(t *testing.T) {
	for i := 0; i < 100; i++ {
		var g Group
		var wg sync.WaitGroup
		var active atomic.Int64
		for n := 0; n < 16; n++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				release, ok := g.Enter()
				if ok {
					active.Add(1)
					defer active.Add(-1)
					release()
					release()
				}
			}()
		}
		done := g.Stop()
		wg.Wait()
		select {
		case <-done:
		case <-time.After(time.Second):
			t.Fatal("group did not drain")
		}
		if _, ok := g.Enter(); ok {
			t.Fatal("reopened task admission")
		}
		if active.Load() != 0 {
			t.Fatal("active work after drain")
		}
		if done != g.Stop() {
			t.Fatal("Stop changed completion channel")
		}
	}
}

func TestScopeTimeoutRetainsStorageUntilWorkerDrains(t *testing.T) {
	var g Group
	s := New(context.Background(), &g)
	workerRelease := make(chan struct{})
	storageClosed := make(chan struct{})
	listenerClosed := make(chan struct{})
	if !g.Start(func() { <-s.Context().Done(); <-workerRelease }) {
		t.Fatal("start")
	}
	s.BeforeWorkers("listener", func(context.Context) error { close(listenerClosed); return nil })
	s.AfterWorkers("storage", func(context.Context) error { close(storageClosed); return nil })
	ctx, cancel := context.WithTimeout(context.Background(), time.Millisecond)
	defer cancel()
	if err := s.Close(ctx); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatal("expected pending teardown", err)
	}
	<-listenerClosed
	select {
	case <-storageClosed:
		t.Fatal("closed storage under active worker")
	default:
	}
	if g.Start(func() {}) {
		t.Fatal("admitted work while closing")
	}
	close(workerRelease)
	wait, cancelWait := context.WithTimeout(context.Background(), time.Second)
	defer cancelWait()
	if err := s.Close(wait); err != nil {
		t.Fatal(err)
	}
	select {
	case <-storageClosed:
	default:
		t.Fatal("did not release storage")
	}
}

func TestScopeReturnsAllResourceErrorsOnce(t *testing.T) {
	a, b := errors.New("listener failed"), errors.New("storage failed")
	s := New(context.Background(), nil)
	var calls atomic.Int64
	s.BeforeWorkers("listener", func(context.Context) error { calls.Add(1); return a })
	s.AfterWorkers("storage", func(context.Context) error { calls.Add(1); return b })
	for i := 0; i < 2; i++ {
		err := s.Close(context.Background())
		if !errors.Is(err, a) || !errors.Is(err, b) {
			t.Fatal("lost errors", err)
		}
	}
	if calls.Load() != 2 {
		t.Fatal("duplicate close")
	}
}
