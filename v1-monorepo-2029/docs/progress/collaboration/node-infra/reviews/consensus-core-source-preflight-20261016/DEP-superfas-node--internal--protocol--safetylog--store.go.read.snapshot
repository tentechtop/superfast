// Package safetylog persists a bounded, unverified single-key/single-context
// intent journal. It does not implement Safe1, locks, signing or voting rights.
package safetylog

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
	"superfast.local/node/internal/protocol/safetyrecord"
)

const journalNamespace = "SFSAFETYJOURNAL01"

var (
	ErrBinding         = errors.New("safetylog: context or key binding mismatch")
	ErrJournal         = errors.New("safetylog: invalid journal semantics")
	ErrIntent          = errors.New("safetylog: invalid intent")
	ErrAlreadyRecorded = errors.New("safetylog: identical event already recorded")
	ErrConflict        = errors.New("safetylog: conflicting intent at recorded slot")
	ErrExited          = errors.New("safetylog: intent is below recorded exit boundary")
	ErrHalted          = errors.New("safetylog: durable halt is recorded")
	ErrPrefix          = errors.New("safetylog: observed prefix is absent or different")
	ErrClosed          = errors.New("safetylog: closed")
	ErrPoisoned        = errors.New("safetylog: prior append was not accepted")
	ErrReceipt         = errors.New("safetylog: append receipt did not bind this request")
)

// PrefixConstraint is an optional caller-supplied observation, not an
// authenticated or fresh checkpoint. Sequence must refer to an existing record
// (at least 1); missing/different records fail Open before initialization writes.
type PrefixConstraint struct {
	Sequence uint64
	Digest   [32]byte
}

// UnverifiedIntent contains copied canonical PREPARE, COMMIT or EXIT bytes. The
// record's phase and view are bookkeeping, never a signing permission.
type UnverifiedIntent struct {
	Purpose  uint8
	View     uint64
	Preimage []byte
}

// UnverifiedState is an observed local journal view. It is neither trusted
// history nor a complete recovery image. Halted describes an explicit durable
// local Halt record; false does not establish that this key may safely sign.
type UnverifiedState struct {
	ConsensusKeyID [32]byte
	Context        contextwire.Context
	ExitedBelow    uint64
	Halted         bool
	HaltReason     safetyrecord.HaltReason
	Intents        []UnverifiedIntent
	Sequence       uint64
	Digest         [32]byte
}

// Store copies share private state, mutex, underlying inode lock and all
// closed/poisoned markers. The Log itself is not exposed for arbitrary append.
type Store struct{ state *storeState }

type slot struct {
	purpose uint8
	view    uint64
}

type journal interface {
	Append([]byte) (durablelog.Receipt, error)
	Records() ([]durablelog.Record, error)
	Close() error
}

type storeState struct {
	mu       sync.Mutex
	log      journal
	view     UnverifiedState
	slots    map[slot][]byte
	closed   bool
	poisoned bool
}

// Open uses durablelog's real Linux synchronous file/directory boundary and
// pathname/permission/inode restrictions. Header network fields and a versioned
// full-Context/keyID namespace bind bytes, not authenticated identity or history.
// No record is repaired, skipped, removed, or automatically interpreted as a
// signing entitlement. A supplied prefix is checked against existing records.
func Open(directory, name string, keyID [32]byte, context contextwire.Context, limits durablelog.Limits, prefix *PrefixConstraint) (*Store, error) {
	bind, header, err := binding(keyID, context)
	if err != nil {
		return nil, err
	}
	// Snapshot before opening; callers must not concurrently modify arguments.
	var expected *PrefixConstraint
	if prefix != nil {
		copy := *prefix
		if copy.Sequence == 0 {
			return nil, ErrPrefix
		}
		expected = &copy
		// Do not create a new header merely to discover that an observed
		// record is absent. This read-only preflight uses the same trusted,
		// unchanged-path premise as durablelog; it is not an atomic global
		// path/key fence against hostile removal or replacement.
		if _, err := os.Lstat(filepath.Join(directory, name)); err != nil {
			return nil, ErrPrefix
		}
	}
	l, err := durablelog.Open(directory, name, header, limits)
	if err != nil {
		return nil, err
	}
	return openJournal(l, keyID, context, bind, expected)
}

func binding(keyID [32]byte, context contextwire.Context) ([]byte, durablelog.Header, error) {
	b, err := safetyrecord.Encode(safetyrecord.UnverifiedEvent{
		Kind: safetyrecord.KindBind,
		Binding: safetyrecord.UnverifiedBinding{
			Context: context, ConsensusKeyID: keyID,
		},
	}, safetyrecord.DefaultLimits())
	if err != nil {
		return nil, durablelog.Header{}, err
	}
	domain := make([]byte, 0, len(journalNamespace)+len(b))
	domain = append(domain, journalNamespace...)
	domain = append(domain, b...)
	header := durablelog.Header{
		NetworkID: context.NetworkID, ChainIDLE: context.ChainIDLE,
		GenesisHash: context.GenesisHash, JournalID: sha256.Sum256(domain),
	}
	return b, header, nil
}

// openJournal is private injection for same-package error-propagation tests.
// Production Open always passes a real durablelog; no in-memory fallback exists.
func openJournal(l journal, keyID [32]byte, context contextwire.Context, bind []byte, prefix *PrefixConstraint) (*Store, error) {
	s := &Store{state: &storeState{
		log: l, view: UnverifiedState{ConsensusKeyID: keyID, Context: context},
		slots: make(map[slot][]byte),
	}}
	ok := false
	defer func() {
		if !ok {
			_ = l.Close()
		}
	}()
	records, err := l.Records()
	if err != nil {
		return nil, err
	}
	// Validate the entire semantic image before any initialization append.
	for i, r := range records {
		payload := r.Payload()
		event, err := safetyrecord.Decode(payload, safetyrecord.DefaultLimits())
		if err != nil {
			return nil, fmt.Errorf("%w: %w", ErrJournal, err)
		}
		if i == 0 {
			if event.Kind != safetyrecord.KindBind || !bytes.Equal(payload, bind) {
				return nil, ErrBinding
			}
		} else {
			if s.state.view.Halted {
				return nil, ErrJournal
			}
			switch event.Kind {
			case safetyrecord.KindIntent:
				intent, err := s.state.previewIntent(event.Preimage)
				if err != nil {
					return nil, fmt.Errorf("%w: %w", ErrJournal, err)
				}
				s.state.applyIntent(intent)
			case safetyrecord.KindHalt:
				s.state.view.Halted = true
				s.state.view.HaltReason = event.Reason
			default:
				return nil, ErrJournal
			}
		}
		s.state.view.Sequence = r.Sequence()
		s.state.view.Digest = r.Digest()
	}
	if prefix != nil {
		if prefix.Sequence == 0 || prefix.Sequence > uint64(len(records)) ||
			records[prefix.Sequence-1].Sequence() != prefix.Sequence ||
			records[prefix.Sequence-1].Digest() != prefix.Digest {
			return nil, ErrPrefix
		}
	}
	if len(records) == 0 {
		if _, err := s.state.append(bind); err != nil {
			return nil, err
		}
	}
	ok = true
	return s, nil
}

func (s *storeState) stateError() error {
	if s.closed || s.log == nil {
		return ErrClosed
	}
	if s.poisoned {
		return ErrPoisoned
	}
	return nil
}

func decodeIntent(raw []byte) (UnverifiedIntent, contextwire.Context, error) {
	if len(raw) < 11 || len(raw) > contextwire.MaxBytes {
		return UnverifiedIntent{}, contextwire.Context{}, ErrIntent
	}
	var context contextwire.Context
	var view uint64
	switch raw[10] {
	case contextwire.PreparePurpose:
		p, err := contextwire.DecodePrepare(raw)
		if err != nil {
			return UnverifiedIntent{}, contextwire.Context{}, fmt.Errorf("%w: %w", ErrIntent, err)
		}
		context, view = p.Context, p.View
	case contextwire.CommitPurpose:
		p, err := contextwire.DecodeCommit(raw)
		if err != nil {
			return UnverifiedIntent{}, contextwire.Context{}, fmt.Errorf("%w: %w", ErrIntent, err)
		}
		context, view = p.Context, p.View
	case contextwire.ExitPurpose:
		p, err := contextwire.DecodeExit(raw)
		if err != nil {
			return UnverifiedIntent{}, contextwire.Context{}, fmt.Errorf("%w: %w", ErrIntent, err)
		}
		context, view = p.Context, p.TargetView
	default:
		return UnverifiedIntent{}, contextwire.Context{}, ErrIntent
	}
	return UnverifiedIntent{Purpose: raw[10], View: view, Preimage: append([]byte(nil), raw...)}, context, nil
}

func (s *storeState) previewIntent(raw []byte) (UnverifiedIntent, error) {
	intent, context, err := decodeIntent(raw)
	if err != nil {
		return UnverifiedIntent{}, err
	}
	if context != s.view.Context {
		return UnverifiedIntent{}, ErrBinding
	}
	k := slot{intent.Purpose, intent.View}
	if previous, exists := s.slots[k]; exists {
		if bytes.Equal(previous, intent.Preimage) {
			return UnverifiedIntent{}, ErrAlreadyRecorded
		}
		return UnverifiedIntent{}, ErrConflict
	}
	if intent.Purpose != contextwire.ExitPurpose && intent.View < s.view.ExitedBelow {
		return UnverifiedIntent{}, ErrExited
	}
	return intent, nil
}

func (s *storeState) applyIntent(intent UnverifiedIntent) {
	// These slices are private copies; exported snapshots copy them again.
	s.slots[slot{intent.Purpose, intent.View}] = intent.Preimage
	s.view.Intents = append(s.view.Intents, intent)
	if intent.Purpose == contextwire.ExitPurpose && intent.View > s.view.ExitedBelow {
		s.view.ExitedBelow = intent.View
	}
}

func (s *storeState) append(payload []byte) (durablelog.Receipt, error) {
	r, err := s.log.Append(payload)
	if err != nil {
		// Even an error reported after the underlying complete write is an
		// uncertain result. Never apply preview or fabricate an old receipt.
		s.poisoned = true
		return durablelog.Receipt{}, err
	}
	sequence, sequenceErr := r.Sequence()
	digest, digestErr := r.Digest()
	actual, payloadErr := r.Payload()
	if sequenceErr != nil || digestErr != nil || payloadErr != nil ||
		sequence != s.view.Sequence+1 || !bytes.Equal(actual, payload) {
		s.poisoned = true
		return durablelog.Receipt{}, ErrReceipt
	}
	s.view.Sequence, s.view.Digest = sequence, digest
	return r, nil
}

// AppendIntent records one exact canonical preimage, synchronously before
// applying this instance's local view. COMMIT does not require a local PREPARE;
// neither operation validates a QC, lock, Safe1 or full consensus entry. Equal
// repeats return ErrAlreadyRecorded with a zero receipt and no new append.
func (s *Store) AppendIntent(raw []byte) (durablelog.Receipt, error) {
	if s == nil || s.state == nil {
		return durablelog.Receipt{}, ErrClosed
	}
	s.state.mu.Lock()
	defer s.state.mu.Unlock()
	if err := s.state.stateError(); err != nil {
		return durablelog.Receipt{}, err
	}
	if s.state.view.Halted {
		return durablelog.Receipt{}, ErrHalted
	}
	intent, err := s.state.previewIntent(raw)
	if err != nil {
		return durablelog.Receipt{}, err
	}
	payload, err := safetyrecord.Encode(safetyrecord.UnverifiedEvent{
		Kind: safetyrecord.KindIntent, Preimage: intent.Preimage,
	}, safetyrecord.DefaultLimits())
	if err != nil {
		return durablelog.Receipt{}, err
	}
	r, err := s.state.append(payload)
	if err != nil {
		return durablelog.Receipt{}, err
	}
	s.state.applyIntent(intent)
	return r, nil
}

// Halt is an explicit local operation; untrusted input rejection never calls
// it automatically. Only a completed synchronous append makes Halted true.
// There is no Reset. Unknown completion poisons this Store and is a continuing
// host recovery prerequisite even after Close/Open.
func (s *Store) Halt(reason safetyrecord.HaltReason) (durablelog.Receipt, error) {
	if s == nil || s.state == nil {
		return durablelog.Receipt{}, ErrClosed
	}
	s.state.mu.Lock()
	defer s.state.mu.Unlock()
	if err := s.state.stateError(); err != nil {
		return durablelog.Receipt{}, err
	}
	if s.state.view.Halted {
		if s.state.view.HaltReason == reason {
			return durablelog.Receipt{}, ErrAlreadyRecorded
		}
		return durablelog.Receipt{}, ErrHalted
	}
	payload, err := safetyrecord.Encode(safetyrecord.UnverifiedEvent{
		Kind: safetyrecord.KindHalt, Reason: reason,
	}, safetyrecord.DefaultLimits())
	if err != nil {
		return durablelog.Receipt{}, err
	}
	r, err := s.state.append(payload)
	if err != nil {
		return durablelog.Receipt{}, err
	}
	s.state.view.Halted, s.state.view.HaltReason = true, reason
	return r, nil
}

// UnverifiedState returns only copied local observations. After uncertain I/O
// it refuses to expose an old view as if it were the entire new disk state.
func (s *Store) UnverifiedState() (UnverifiedState, error) {
	if s == nil || s.state == nil {
		return UnverifiedState{}, ErrClosed
	}
	s.state.mu.Lock()
	defer s.state.mu.Unlock()
	if err := s.state.stateError(); err != nil {
		return UnverifiedState{}, err
	}
	out := s.state.view
	out.Intents = make([]UnverifiedIntent, len(s.state.view.Intents))
	for i, intent := range s.state.view.Intents {
		out.Intents[i] = UnverifiedIntent{intent.Purpose, intent.View, append([]byte(nil), intent.Preimage...)}
	}
	return out, nil
}

// ReplayRecords is copied data from the same opened journal. It cannot create
// a fresh Receipt or authorize a new signature from a replayed record.
func (s *Store) ReplayRecords() ([]durablelog.Record, error) {
	if s == nil || s.state == nil {
		return nil, ErrClosed
	}
	s.state.mu.Lock()
	defer s.state.mu.Unlock()
	if err := s.state.stateError(); err != nil {
		return nil, err
	}
	return s.state.log.Records()
}

func (s *Store) Close() error {
	if s == nil || s.state == nil {
		return ErrClosed
	}
	s.state.mu.Lock()
	defer s.state.mu.Unlock()
	if s.state.closed {
		return ErrClosed
	}
	s.state.closed = true
	return s.state.log.Close()
}
