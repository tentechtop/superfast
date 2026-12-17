package consensusapp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"superfast-node/consensus"
	"superfast-node/internal/replayqueue"
	"superfast-node/structure"
)

func New(config Config, ports Ports, now time.Time) (*Service, error) {
	if config.ChainID == "" || config.Identity == "" || config.Genesis == "" || config.EpochSlots == 0 || config.MaxWireBytes <= 0 || config.MaxWireBytes > 16*1024*1024 {
		return nil, fmt.Errorf("hotstuff2 application: chain identity, epoch span and bounded wire size are required")
	}
	if ports.History == nil || ports.Journal == nil || ports.Committer == nil || ports.Committee == nil || ports.Transactions == nil || ports.Execution == nil || ports.Codec == nil || ports.Transport == nil || ports.Observer == nil || !config.Observer && ports.Signer == nil {
		return nil, fmt.Errorf("hotstuff2 application: missing required port")
	}
	outbox, err := newOutbox(int(config.NetworkDelayBound/time.Millisecond), config.MaxWireBytes)
	if err != nil {
		return nil, err
	}
	service := &Service{config: config, ports: ports, history: make(map[structure.Hash]consensus.EpochSnapshot), candidates: make(map[structure.Hash]Candidate), packets: make(map[structure.Hash]Packet), events: make(chan Packet, 2048), syncWork: replayqueue.New[syncWork](1), firstSeen: make(map[structure.Hash]time.Time), outbox: outbox}
	if err := service.installEpoch(now); err != nil {
		service.syncWork.Close()
		return nil, err
	}
	return service, nil
}

// View and Latency are lock-free read projections. Observers can read them while
// holding their own locks; they never wait on the actor's durable commit path.
func (service *Service) View() uint64 { return service.view.Load() }

type Latency struct {
	Samples, OverBudget   uint64
	LastMillis, MaxMillis int64
}

func (service *Service) Latency() Latency {
	return Latency{Samples: service.finalitySamples.Load(), OverBudget: service.finalityOverBudget.Load(), LastMillis: service.lastFinalityMillis.Load(), MaxMillis: service.maxFinalityMillis.Load()}
}

// Diagnostics is a detached administrative/offline inspection. It deliberately
// supplies counts and cloned protocol state, never actor maps or engine handles.
// Callers must not hold an observer lock while waiting for this snapshot.
type Diagnostics struct {
	State                                                                 consensus.HotStuff2State
	Epoch                                                                 Epoch
	CandidateCount, PendingCount, EventDepth, ReplayDepth, OutboxMessages int
	LastPendingProofView                                                  uint64
	Failure                                                               error
}

func (service *Service) Inspect() Diagnostics {
	service.mu.Lock()
	defer service.mu.Unlock()
	data, _ := json.Marshal(service.epoch)
	var epoch Epoch
	_ = json.Unmarshal(data, &epoch)
	outboxMessages, _ := service.outbox.Size()
	result := Diagnostics{State: service.engine.State(), Epoch: epoch, CandidateCount: len(service.candidates), PendingCount: len(service.pending), EventDepth: len(service.events), ReplayDepth: service.PendingReplay(), OutboxMessages: outboxMessages, Failure: service.failed}
	if len(service.pending) > 0 && service.pending[len(service.pending)-1].Proof != nil {
		result.LastPendingProofView = service.pending[len(service.pending)-1].Proof.Commit.View
	}
	return result
}

func (service *Service) Leader(view uint64) consensus.ValidatorID {
	service.mu.Lock()
	defer service.mu.Unlock()
	return service.engine.Leader(view)
}

// Poll supports deterministic single-threaded application hosts. A host chooses
// either Run or Handle/Tick/Poll for dispatch; it never runs two consumers.
func (service *Service) Poll() (Packet, bool) {
	service.gate.RLock()
	defer service.gate.RUnlock()
	if service.mode.Load() != 0 {
		return Packet{}, false
	}
	select {
	case packet := <-service.events:
		return packet, true
	default:
		return Packet{}, false
	}
}

func (service *Service) PendingReplay() int { return len(service.syncWork.Ready()) }

func (service *Service) SubmitSync(ctx context.Context, query SyncRequest, response SyncResponse) error {
	return service.syncWork.Submit(ctx, syncWork{request: query, response: response})
}

func (service *Service) syncIdentity(chain, identity, genesis string) error {
	if chain == "" || identity == "" || genesis == "" || chain != service.config.ChainID || identity != service.config.Identity || genesis != service.config.Genesis {
		return fmt.Errorf("hotstuff2 sync: chain/genesis identity mismatch")
	}
	return nil
}

func (service *Service) State() consensus.HotStuff2State {
	service.mu.Lock()
	defer service.mu.Unlock()
	return service.engine.State()
}

var ErrActorRunning = errors.New("hotstuff2 application: synchronous dispatch is unavailable while Run owns the actor")
var ErrClosed = errors.New("hotstuff2 application: actor is closed")

func (service *Service) offline() error {
	switch service.mode.Load() {
	case 1:
		return ErrActorRunning
	case 2:
		return ErrClosed
	}
	return nil
}
func (service *Service) Handle(ctx context.Context, packet Packet, now time.Time) error {
	service.gate.RLock()
	defer service.gate.RUnlock()
	if err := service.offline(); err != nil {
		return err
	}
	return service.handle(ctx, packet, now)
}
func (service *Service) Tick(ctx context.Context, now time.Time) error {
	service.gate.RLock()
	defer service.gate.RUnlock()
	if err := service.offline(); err != nil {
		return err
	}
	return service.tick(ctx, now)
}
func (service *Service) ApplySync(ctx context.Context, request SyncRequest, response SyncResponse, now time.Time) error {
	service.gate.RLock()
	defer service.gate.RUnlock()
	if err := service.offline(); err != nil {
		return err
	}
	return service.applySync(ctx, request, response, now)
}
