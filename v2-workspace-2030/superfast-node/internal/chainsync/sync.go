// Package chainsync owns bounded historical catch-up scheduling. It never owns
// a consensus engine, committee, database handle or unverified candidate state.
package chainsync

import (
	"context"
	"errors"
	"fmt"
	"sync/atomic"
	"time"

	"superfast-node/structure"
)

var (
	ErrBusy          = errors.New("chainsync: a round is already running")
	ErrNoProgress    = errors.New("chainsync: apply acknowledged without a durable finalized advance")
	ErrPrefixChanged = errors.New("chainsync: local finalized prefix regressed or changed hash")
)

type Identity struct{ Chain, Network, Genesis string }
type Tip struct {
	Height, Finalized uint64
	Hash              structure.Hash
}
type Status struct {
	Identity  Identity
	Protocol  string
	Finalized uint64
	Hash      structure.Hash
}
type Request struct {
	Identity Identity
	Height   uint64
	Parent   structure.Hash
}
type Response[T any] struct {
	Value T
	Bytes int
}

type Limits struct {
	Requests, Peers                                      int
	Bytes, ResponseBytes                                 int64
	RoundTimeout, StatusTimeout, FetchTimeout, IdleDelay time.Duration
}

func DefaultLimits() Limits {
	return Limits{Requests: 32, Peers: 4, Bytes: 32 << 20, ResponseBytes: 4 << 20,
		RoundTimeout: 10 * time.Second, StatusTimeout: 3 * time.Second, FetchTimeout: 5 * time.Second, IdleDelay: time.Second}
}

// Apply must acknowledge the durable finalized tip only after the consensus
// owner has checked and committed the fetched proof. A network hint is not an ack.
type Ports[T any] struct {
	Head    func() Tip
	Peers   func() []string
	Status  func(context.Context, string) (Status, error)
	Fetch   func(context.Context, string, Request) (Response[T], error)
	Apply   func(context.Context, Request, T) (Tip, error)
	Observe func(Result, error)
}

type Result struct {
	Peer              string
	Before, After     Tip
	Requests          int
	Bytes             int64
	Advanced, Limited bool
}

type Service[T any] struct {
	identity Identity
	protocol string
	limits   Limits
	ports    Ports[T]
	busy     atomic.Bool
	cursor   uint64 // Owned by the one admitted round, rather than wall-clock time.
}

func New[T any](identity Identity, protocol string, limits Limits, ports Ports[T]) (*Service[T], error) {
	if identity.Chain == "" || identity.Network == "" || identity.Genesis == "" || len(identity.Chain) > 256 || len(identity.Network) > 256 || len(identity.Genesis) > 256 || protocol == "" {
		return nil, errors.New("chainsync: explicit chain, network, genesis and protocol required")
	}
	if limits.Requests < 1 || limits.Requests > 128 || limits.Peers < 1 || limits.Peers > 32 || limits.ResponseBytes < 1 || limits.ResponseBytes > 16<<20 || limits.Bytes < limits.ResponseBytes || limits.Bytes > 512<<20 || limits.RoundTimeout <= 0 || limits.RoundTimeout > time.Minute || limits.StatusTimeout <= 0 || limits.FetchTimeout <= 0 || limits.IdleDelay <= 0 {
		return nil, errors.New("chainsync: invalid bounded round limits")
	}
	if ports.Head == nil || ports.Peers == nil || ports.Status == nil || ports.Fetch == nil || ports.Apply == nil {
		return nil, errors.New("chainsync: incomplete ports")
	}
	return &Service[T]{identity: identity, protocol: protocol, limits: limits, ports: ports}, nil
}

// Run only pauses after a whole poll made no verified progress. Catch-up does
// not add an artificial delay per block. Caller cancellation bounds all waits.
func (service *Service[T]) Run(ctx context.Context) error {
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		progress, err := service.Poll(ctx)
		if err != nil {
			return err
		}
		if progress {
			continue
		}
		timer := time.NewTimer(service.limits.IdleDelay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return ctx.Err()
		case <-timer.C:
		}
	}
}

// Poll gives at most Peers distinct peers one bounded turn. Each turn consumes
// its cursor even if progress is fast, so a noisy first peer cannot monopolize
// consecutive rounds within the same wall-clock second.
func (service *Service[T]) Poll(ctx context.Context) (bool, error) {
	if !service.busy.CompareAndSwap(false, true) {
		return false, ErrBusy
	}
	defer service.busy.Store(false)
	peers := service.ports.Peers()
	seen := make(map[string]bool)
	attempted := 0
	for scanned := 0; scanned < len(peers) && attempted < service.limits.Peers; scanned++ {
		if err := ctx.Err(); err != nil {
			return false, err
		}
		peer := peers[service.cursor%uint64(len(peers))]
		service.cursor++
		if peer == "" || seen[peer] {
			continue
		}
		seen[peer] = true
		attempted++
		result, err := service.round(ctx, peer)
		if service.ports.Observe != nil {
			service.ports.Observe(result, err)
		}
		if ctx.Err() != nil {
			return result.Advanced, ctx.Err()
		}
		if result.Advanced {
			return true, nil
		}
	}
	return false, nil
}

// Round is also useful for deterministic transport integration tests. It uses
// the same budgets and finalized-tip checks as the running service.
func (service *Service[T]) Round(ctx context.Context, peer string) (Result, error) {
	if !service.busy.CompareAndSwap(false, true) {
		return Result{}, ErrBusy
	}
	defer service.busy.Store(false)
	return service.round(ctx, peer)
}

func (service *Service[T]) round(parent context.Context, peer string) (result Result, runErr error) {
	result.Peer = peer
	result.Before = service.ports.Head()
	result.After = result.Before
	ctx, cancel := context.WithTimeout(parent, service.limits.RoundTimeout)
	defer cancel()
	if err := ctx.Err(); err != nil {
		return result, err
	}
	requestCtx, stop := context.WithTimeout(ctx, service.limits.StatusTimeout)
	remote, err := service.ports.Status(requestCtx, peer)
	requestErr := requestCtx.Err()
	stop()
	if err != nil {
		return result, err
	}
	if requestErr != nil {
		return result, requestErr
	}
	if remote.Identity != service.identity || remote.Protocol != service.protocol || remote.Finalized == 0 || remote.Hash.IsZero() {
		return result, errors.New("chainsync: foreign identity or invalid finalized protocol hint")
	}
	for result.Requests < service.limits.Requests {
		if err := ctx.Err(); err != nil {
			return result, err
		}
		head := service.ports.Head()
		if err := checkAdvance(result.After, head); err != nil {
			return result, err
		}
		result.After = head
		result.Advanced = head.Finalized > result.Before.Finalized
		if head.Finalized >= remote.Finalized {
			return result, nil
		}
		if head.Height != head.Finalized || head.Height == ^uint64(0) {
			return result, errors.New("chainsync: local head is not a finalized prefix")
		}
		// Reserve the maximum response before requesting: a peer cannot cause a
		// round to exceed its byte budget with the last allowed body.
		if service.limits.Bytes-result.Bytes < service.limits.ResponseBytes {
			result.Limited = true
			return result, nil
		}
		query := Request{Identity: service.identity, Height: head.Height + 1, Parent: head.Hash}
		requestCtx, stop := context.WithTimeout(ctx, service.limits.FetchTimeout)
		response, err := service.ports.Fetch(requestCtx, peer, query)
		requestErr := requestCtx.Err()
		stop()
		result.Requests++
		if err != nil {
			return result, err
		}
		if requestErr != nil {
			return result, requestErr
		}
		if response.Bytes <= 0 || int64(response.Bytes) > service.limits.ResponseBytes {
			return result, errors.New("chainsync: invalid response byte accounting")
		}
		result.Bytes += int64(response.Bytes)
		if err := ctx.Err(); err != nil {
			return result, err
		}
		current := service.ports.Head()
		if err := checkAdvance(head, current); err != nil {
			return result, err
		}
		if current.Finalized > head.Finalized {
			// Live consensus won the race. Do not enqueue obsolete replay or
			// accuse the peer; rebuild the query from the new durable prefix.
			result.After = current
			result.Advanced = true
			continue
		}
		ack, err := service.ports.Apply(ctx, query, response.Value)
		if err != nil {
			// Live consensus may advance before its owner rejects obsolete replay.
			// Preserve that error while reporting independently durable progress.
			actual := service.ports.Head()
			if advanceErr := checkAdvance(head, actual); advanceErr != nil {
				return result, errors.Join(err, advanceErr)
			}
			result.After = actual
			result.Advanced = actual.Finalized > result.Before.Finalized
			return result, err
		}
		if err := checkAdvance(head, ack); err != nil {
			return result, err
		}
		if ack.Height != ack.Finalized || ack.Finalized < head.Finalized+1 {
			return result, ErrNoProgress
		}
		actual := service.ports.Head()
		if err := checkAdvance(ack, actual); err != nil {
			return result, err
		}
		result.After = actual
		result.Advanced = actual.Finalized > result.Before.Finalized
	}
	result.Limited = true
	return result, nil
}

func checkAdvance(before, after Tip) error {
	if after.Finalized < before.Finalized || after.Height < after.Finalized || after.Height < before.Height || after.Hash.IsZero() || after.Height == before.Height && after.Hash != before.Hash {
		return fmt.Errorf("%w: %d -> %d", ErrPrefixChanged, before.Height, after.Height)
	}
	return nil
}
