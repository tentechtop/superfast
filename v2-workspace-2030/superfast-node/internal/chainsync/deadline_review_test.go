package chainsync

import (
	"context"
	"errors"
	"testing"
	"time"
)

// An adapter can return a response concurrently with its context deadline.
// Receiving a value must not turn an expired per-request budget into permission
// to enqueue new replay work under the still-live, longer round budget.
func TestExpiredFetchDeadlineDoesNotEnqueueReplay(t *testing.T) {
	h := newHarness()
	h.limits.Requests = 1
	h.limits.FetchTimeout = 5 * time.Millisecond
	h.limits.RoundTimeout = time.Second
	h.ports.Fetch = func(ctx context.Context, _ string, query Request) (Response[uint64], error) {
		h.fetches++
		<-ctx.Done()
		return Response[uint64]{Value: query.Height, Bytes: 128}, nil
	}
	result, err := h.service(t).Round(context.Background(), "a")
	if !errors.Is(err, context.DeadlineExceeded) || h.applies != 0 || result.Advanced || h.head != tip(0) {
		t.Fatalf("expired fetch entered replay: applies=%d result=%+v error=%v", h.applies, result, err)
	}
}

func TestExpiredStatusDeadlineDoesNotRequestBodies(t *testing.T) {
	h := newHarness()
	h.limits.Requests = 1
	h.limits.StatusTimeout = 5 * time.Millisecond
	h.limits.RoundTimeout = time.Second
	status := h.ports.Status
	h.ports.Status = func(ctx context.Context, peer string) (Status, error) {
		<-ctx.Done()
		return status(ctx, peer)
	}
	result, err := h.service(t).Round(context.Background(), "a")
	if !errors.Is(err, context.DeadlineExceeded) || h.fetches != 0 || h.applies != 0 || result.Advanced {
		t.Fatalf("expired status caused historical work: fetches=%d applies=%d result=%+v error=%v", h.fetches, h.applies, result, err)
	}
}

func TestApplyErrorPreservesIndependentDurableProgress(t *testing.T) {
	h := newHarness()
	h.limits.Requests = 1
	stale := errors.New("actor rejected obsolete prefix")
	h.ports.Apply = func(context.Context, Request, uint64) (Tip, error) {
		// The actor handled a live consensus delivery after the worker's last
		// Head read but before this historical task reached the actor.
		h.head = tip(1)
		return h.head, stale
	}
	result, err := h.service(t).Round(context.Background(), "a")
	if !errors.Is(err, stale) || !result.Advanced || result.After != h.head {
		t.Fatalf("independent durable progress was hidden: result=%+v error=%v", result, err)
	}
}
