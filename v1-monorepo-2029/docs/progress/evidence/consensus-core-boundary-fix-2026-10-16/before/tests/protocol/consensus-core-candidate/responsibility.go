package consensuscore

import (
	"errors"
	"reflect"

	"superfast.local/node/internal/protocol/safetylog"
	"superfast.local/node/internal/protocol/safetyrecord"
)

// This is a typed responsibility requirement, NOT a new log/wire format.
// Both complete states include all seven context fields, the key binding, every
// known QC proof/entry, lock, floor and original canonical intent bytes.
type ResponsibilitySnapshot struct {
	RequestID             uint64
	Binding               safetyrecord.UnverifiedBinding
	Operation             string
	Before                StateView
	After                 StateView
	CanonicalIntentRecord []byte
	Trust                 string
}

// Implementations are explicitly given development observations. There is no
// production implementation of full-state atomic durability in this module.
// Tests use an explicitly assumed public store; that assumption never upgrades
// outputs to a signing permission or a claim of physical durable storage.
type GivenResponsibilityStore interface {
	PersistCandidate(ResponsibilitySnapshot) (ResponsibilitySnapshot, error)
}

type Request struct{ data *requestData }
type Receipt struct{ data *requestData }
type requestData struct {
	owner         *machineState
	epoch         uint64
	before, after localState
	operation     string
	intent        *intentRecord
	intentRecord  []byte
	writing       bool
	receiptIssued bool
	consumed      bool
}

func (r *requestData) snapshot() ResponsibilitySnapshot {
	return ResponsibilitySnapshot{RequestID: r.after.revision, Binding: r.owner.binding, Operation: r.operation,
		Before: r.owner.view(r.before), After: r.owner.view(r.after), CanonicalIntentRecord: append([]byte(nil), r.intentRecord...), Trust: UnverifiedDevelopment}
}
func (r Request) Snapshot() (ResponsibilitySnapshot, bool) {
	if r.data == nil {
		return ResponsibilitySnapshot{}, false
	}
	return r.data.snapshot(), true
}

func (m *Machine) failRequest(r *requestData, err error) {
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.pending != r || s.epoch != r.epoch || s.state.mode != Development {
		return
	}
	if errors.Is(err, ErrUnsupportedAtomicState) {
		s.stop(Halted, "UNSUPPORTED_ATOMIC_STATE")
	} else {
		s.stop(Unknown, "WRITE_UNKNOWN")
	}
}

// Only the external callback is contained. A panic gives no evidence of which
// writes happened, so it becomes an unknown outcome without exposing payloads.
func observeResponsibility(store GivenResponsibilityStore, input ResponsibilitySnapshot) (ack ResponsibilitySnapshot, err error) {
	defer func() {
		if recover() != nil {
			ack = ResponsibilitySnapshot{}
			err = coreReject("RESPONSIBILITY_PANIC")
		}
	}()
	return store.PersistCandidate(input)
}

// Persist calls the external store with no kernel mutex held. A callback may
// stop the owner; a late response cannot reactivate or apply that old request.
// Receipt has no public constructor/data and is bound to this exact request.
func (m *Machine) Persist(request Request, store GivenResponsibilityStore) (Receipt, error) {
	if m == nil || m.data == nil {
		return Receipt{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	r := request.data
	s.mu.Lock()
	if r == nil || r.owner != s || s.pending != r || r.consumed || r.epoch != s.epoch || s.state.mode != Development {
		s.mu.Unlock()
		return Receipt{}, coreReject("REQUEST_OWNER")
	}
	if store == nil {
		s.mu.Unlock()
		return Receipt{}, coreReject("RESPONSIBILITY_STORE_REQUIRED")
	}
	if r.writing || r.receiptIssued {
		s.mu.Unlock()
		return Receipt{}, coreReject("PERSIST_ALREADY_STARTED")
	}
	r.writing = true
	input := r.snapshot()
	s.mu.Unlock()
	ack, err := observeResponsibility(store, input)
	if err != nil {
		m.failRequest(r, err)
		return Receipt{}, err
	}
	// Rebuild expected data from privately owned immutable request state, not
	// the callback's possibly mutated input slices.
	if !reflect.DeepEqual(ack, r.snapshot()) {
		err = coreReject("ACK_CONTENT")
		m.failRequest(r, err)
		return Receipt{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.pending != r || r.consumed || r.epoch != s.epoch || s.state.mode != Development {
		return Receipt{}, coreReject("LATE_ACK")
	}
	r.writing = false
	r.receiptIssued = true
	return Receipt{r}, nil
}

// Acknowledge commits the candidate state only for the matching owned receipt.
// Its optional result is still an unverified candidate intent, never a permit.
func (m *Machine) Acknowledge(receipt Receipt) (CandidateIntent, error) {
	if m == nil || m.data == nil {
		return CandidateIntent{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	r := receipt.data
	if r == nil || r.owner != s || r != s.pending {
		return CandidateIntent{}, coreReject("RECEIPT_OWNER")
	}
	if !r.receiptIssued || r.writing || r.consumed || r.epoch != s.epoch || s.state.mode != Development || s.state.revision != r.before.revision {
		return CandidateIntent{}, coreReject("STALE_RECEIPT")
	}
	r.consumed = true
	s.state = cloneState(r.after)
	s.pending = nil
	if r.intent == nil {
		return CandidateIntent{}, nil
	}
	return CandidateIntent{&candidateIntentData{owner: s, intent: cloneIntent(*r.intent), revision: s.state.revision}}, nil
}

type legacySafetyLogRejector struct{ store *safetylog.Store }

// NewLegacySafetyLogRejector makes the actual compatibility gap executable.
// Preflight performs no AppendIntent: an intent-only ACK cannot satisfy the
// full-state request, and two old appends must not be described as atomic.
func NewLegacySafetyLogRejector(store *safetylog.Store) GivenResponsibilityStore {
	return &legacySafetyLogRejector{store}
}
func (s *legacySafetyLogRejector) PersistCandidate(request ResponsibilitySnapshot) (ResponsibilitySnapshot, error) {
	if s == nil || s.store == nil {
		return ResponsibilitySnapshot{}, coreReject("LEGACY_STORE_REQUIRED")
	}
	view, err := s.store.UnverifiedState()
	if err != nil {
		return ResponsibilitySnapshot{}, err
	}
	if view.Context != request.Binding.Context || view.ConsensusKeyID != request.Binding.ConsensusKeyID {
		return ResponsibilitySnapshot{}, coreReject("LEGACY_BINDING")
	}
	return ResponsibilitySnapshot{}, ErrUnsupportedAtomicState
}
