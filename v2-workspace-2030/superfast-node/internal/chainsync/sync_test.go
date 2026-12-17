package chainsync

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"superfast-node/structure"
)

func tip(height uint64) Tip {
	var hash structure.Hash
	hash[0], hash[1] = byte(height), 1
	return Tip{Height: height, Finalized: height, Hash: hash}
}

type harness struct {
	head             Tip
	fetches, applies int
	peers            []string
	limits           Limits
	ports            Ports[uint64]
}

func newHarness() *harness {
	h := &harness{head: tip(0), peers: []string{"a", "b", "c"}, limits: DefaultLimits()}
	h.ports = Ports[uint64]{
		Head: func() Tip { return h.head }, Peers: func() []string { return h.peers },
		Status: func(context.Context, string) (Status, error) {
			return Status{Identity: Identity{"chain", "network", "genesis"}, Protocol: "hs2", Finalized: 100, Hash: tip(100).Hash}, nil
		},
		Fetch: func(_ context.Context, _ string, q Request) (Response[uint64], error) {
			h.fetches++
			return Response[uint64]{Value: q.Height, Bytes: 128}, nil
		},
		Apply: func(_ context.Context, q Request, value uint64) (Tip, error) {
			h.applies++
			if q.Parent != h.head.Hash || value != q.Height {
				return Tip{}, errors.New("bad test binding")
			}
			h.head = tip(value)
			return h.head, nil
		},
	}
	return h
}
func (h *harness) service(t testing.TB) *Service[uint64] {
	t.Helper()
	service, err := New(Identity{"chain", "network", "genesis"}, "hs2", h.limits, h.ports)
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func TestRoundBoundsRequestsAndUsesDurableAcknowledgement(t *testing.T) {
	h := newHarness()
	h.limits.Requests = 3
	result, err := h.service(t).Round(context.Background(), "a")
	if err != nil || !result.Advanced || !result.Limited || result.After != tip(3) || result.Requests != 3 || h.fetches != 3 || h.applies != 3 {
		t.Fatalf("round=%+v err=%v", result, err)
	}
	for _, mode := range []string{"noop", "forged_ack"} {
		t.Run(mode, func(t *testing.T) {
			h := newHarness()
			h.ports.Apply = func(_ context.Context, q Request, _ uint64) (Tip, error) {
				h.applies++
				if mode == "forged_ack" {
					return tip(q.Height), nil
				}
				return h.head, nil
			}
			result, err := h.service(t).Round(context.Background(), "a")
			if err == nil || result.Advanced || h.fetches != 1 || h.head != tip(0) {
				t.Fatalf("uncommitted work reported progress: %+v %v", result, err)
			}
			if mode == "noop" && !errors.Is(err, ErrNoProgress) {
				t.Fatal(err)
			}
		})
	}
}

func TestRoundRejectsForeignHintsWithoutFetching(t *testing.T) {
	for _, mutation := range []func(*Status){func(s *Status) { s.Identity.Chain = "other" }, func(s *Status) { s.Identity.Network = "" }, func(s *Status) { s.Identity.Genesis = "other" }, func(s *Status) { s.Protocol = "old" }, func(s *Status) { s.Finalized = 0 }, func(s *Status) { s.Hash = structure.Hash{} }} {
		h := newHarness()
		base, _ := h.ports.Status(context.Background(), "a")
		mutation(&base)
		h.ports.Status = func(context.Context, string) (Status, error) { return base, nil }
		if _, err := h.service(t).Round(context.Background(), "a"); err == nil || h.fetches != 0 || h.applies != 0 {
			t.Fatal("unidentified remote caused replay")
		}
	}
}

func TestRoundReservesByteBudgetAndRejectsMisaccountedPayloads(t *testing.T) {
	h := newHarness()
	h.limits.Bytes = 600
	h.limits.ResponseBytes = 256
	h.ports.Fetch = func(_ context.Context, _ string, q Request) (Response[uint64], error) {
		h.fetches++
		return Response[uint64]{Value: q.Height, Bytes: 200}, nil
	}
	result, err := h.service(t).Round(context.Background(), "a")
	if err != nil || result.Requests != 2 || result.Bytes != 400 || !result.Limited || h.head != tip(2) {
		t.Fatalf("budget bypass: %+v %v", result, err)
	}
	for _, size := range []int{0, -1, 257} {
		h := newHarness()
		h.limits.ResponseBytes = 256
		h.ports.Fetch = func(context.Context, string, Request) (Response[uint64], error) {
			return Response[uint64]{Value: 1, Bytes: size}, nil
		}
		if _, err := h.service(t).Round(context.Background(), "a"); err == nil || h.applies != 0 {
			t.Fatal("invalid wire accounting accepted")
		}
	}
}

func TestRoundCancellationAndElapsedBudgetPreventNewApply(t *testing.T) {
	h := newHarness()
	ctx, cancel := context.WithCancel(context.Background())
	h.ports.Fetch = func(context.Context, string, Request) (Response[uint64], error) {
		cancel()
		return Response[uint64]{Value: 1, Bytes: 100}, nil
	}
	if _, err := h.service(t).Round(ctx, "a"); !errors.Is(err, context.Canceled) || h.applies != 0 {
		t.Fatalf("cancelled fetch was applied: %v", err)
	}
	h = newHarness()
	h.limits.RoundTimeout = 15 * time.Millisecond
	h.ports.Fetch = func(ctx context.Context, _ string, _ Request) (Response[uint64], error) {
		<-ctx.Done()
		return Response[uint64]{}, ctx.Err()
	}
	started := time.Now()
	if _, err := h.service(t).Round(context.Background(), "a"); !errors.Is(err, context.DeadlineExceeded) || h.applies != 0 || time.Since(started) > time.Second {
		t.Fatalf("round deadline not enforced: %v", err)
	}
}

func TestLiveConsensusAdvanceDiscardsObsoleteReplay(t *testing.T) {
	h := newHarness()
	h.limits.Requests = 2
	h.ports.Fetch = func(_ context.Context, _ string, q Request) (Response[uint64], error) {
		h.fetches++
		if h.fetches == 1 {
			h.head = tip(q.Height)
		}
		return Response[uint64]{Value: q.Height, Bytes: 128}, nil
	}
	result, err := h.service(t).Round(context.Background(), "a")
	if err != nil || result.After != tip(2) || !result.Advanced || h.applies != 1 {
		t.Fatalf("live progress mishandled: %+v %v", result, err)
	}
}

func TestPollRotatesFastProgressPeersAndContinuesPastFailure(t *testing.T) {
	h := newHarness()
	h.limits.Requests = 1
	var attempts []string
	h.ports.Observe = func(r Result, _ error) { attempts = append(attempts, r.Peer) }
	service := h.service(t)
	for i := 0; i < 5; i++ {
		if progressed, err := service.Poll(context.Background()); err != nil || !progressed {
			t.Fatal(err)
		}
	}
	if !reflect.DeepEqual(attempts, []string{"a", "b", "c", "a", "b"}) {
		t.Fatal(attempts)
	}
	h = newHarness()
	h.peers = []string{"bad", "bad", "good"}
	h.limits.Requests = 1
	status := h.ports.Status
	h.ports.Status = func(ctx context.Context, peer string) (Status, error) {
		if peer == "bad" {
			return Status{}, errors.New("offline")
		}
		return status(ctx, peer)
	}
	if progress, err := h.service(t).Poll(context.Background()); err != nil || !progress || h.head != tip(1) {
		t.Fatalf("bad first peer prevented catch-up: %v", err)
	}
}

func TestRoundRejectsConcurrentOwnerAndRunStopsIdle(t *testing.T) {
	h := newHarness()
	entered, release := make(chan struct{}), make(chan struct{})
	h.ports.Status = func(ctx context.Context, _ string) (Status, error) {
		close(entered)
		<-release
		return Status{}, ctx.Err()
	}
	service := h.service(t)
	done := make(chan struct{})
	go func() { defer close(done); _, _ = service.Round(context.Background(), "a") }()
	<-entered
	if _, err := service.Round(context.Background(), "b"); !errors.Is(err, ErrBusy) {
		t.Fatal(err)
	}
	close(release)
	<-done
	h = newHarness()
	h.peers = nil
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := h.service(t).Run(ctx); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
}

func BenchmarkOneBlockCatchup(b *testing.B) {
	h := newHarness()
	h.limits.Requests = 1
	service := h.service(b)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		h.head = tip(0)
		if _, err := service.Round(context.Background(), "a"); err != nil {
			b.Fatal(err)
		}
	}
}
