// Package accountjournal synchronously journals isolated Linux development
// account inputs and replays unverified given state. It does not authenticate
// accounts, verify signatures, finalize a block or authorize funds.
package accountjournal

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"math"
	"sync"

	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/durablelog"
)

const Version = "0.1.0"
const developmentTrust = "unverified_development_state"

type Error struct{ Code string }

func (e *Error) Error() string { return "accountjournal: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type StateView struct {
	Scope             accountplan.Scope
	Parameters        accountplan.Parameters
	Accounts          []accountplan.Account
	FeeTotalLE        [32]byte
	Revision          uint64
	Namespace         [32]byte
	BootstrapID       [32]byte
	Meaning           string
	Trust             string
	LocalDurable      bool
	SignatureVerified bool
	Finalized         bool
	FundsAuthorized   bool
}

type SubmissionView struct {
	Raw               []byte
	RawID             [32]byte
	Revision          uint64
	SenderAfter       accountplan.Account
	RecipientAfter    accountplan.Account
	FeeDebitLE        [32]byte
	FeeTotalLE        [32]byte
	Meaning           string
	Trust             string
	LocalDurable      bool
	SignatureVerified bool
	Finalized         bool
	FundsAuthorized   bool
}

// ReplayView is copied local data, never a live Append receipt or authority.
type ReplayView struct {
	Raw               []byte
	RawID             [32]byte
	Revision          uint64
	SenderAfter       accountplan.Account
	RecipientAfter    accountplan.Account
	FeeDebitLE        [32]byte
	FeeTotalLE        [32]byte
	Meaning           string
	Trust             string
	LocalDurable      bool
	SignatureVerified bool
	Finalized         bool
	FundsAuthorized   bool
}

type entry struct {
	raw            [accountwire.MaxBytes]byte
	rawLength      uint16
	rawID          [32]byte
	revision       uint64
	senderAfter    accountplan.Account
	recipientAfter accountplan.Account
	feeDebitLE     [32]byte
	feeTotalLE     [32]byte
}

// Receipt has private construction. Only a successful live Append returns it;
// snapshots and reopened records never manufacture one.
type Receipt struct{ data *entry }

func (r Receipt) View() (SubmissionView, error) {
	if r.data == nil {
		return SubmissionView{}, reject("RECEIPT")
	}
	d := r.data
	raw := make([]byte, int(d.rawLength))
	copy(raw, d.raw[:d.rawLength])
	return SubmissionView{Raw: raw, RawID: d.rawID, Revision: d.revision, SenderAfter: d.senderAfter,
		RecipientAfter: d.recipientAfter, FeeDebitLE: d.feeDebitLE, FeeTotalLE: d.feeTotalLE,
		Meaning: "development_append_receipt", Trust: developmentTrust, LocalDurable: true}, nil
}

type journalIO interface {
	Append([]byte) (durablelog.Receipt, error)
	Records() ([]durablelog.Record, error)
	Close() error
}

type journalState struct {
	snapshot accountledger.StateSnapshot // Immutable after publication.
	history  map[[32]byte]*entry         // Immutable after publication.
	logBytes uint64
}
type storeCore struct {
	mu          sync.Mutex
	log         journalIO
	state       *journalState
	limits      durablelog.Limits
	namespace   [32]byte
	bootstrapID [32]byte
	closed      bool
	poisoned    bool
}

// Store copies share the original mutex, state, close and poison markers.
type Store struct{ core *storeCore }

type logOpener func(string, string, durablelog.Header, durablelog.Limits) (journalIO, error)

// OpenDevelopment fixes the given scope and parameters, binds their complete
// canonical bootstrap and requires strict complete replay of the actual log.
// It never creates directories, repairs tails, changes modes or authenticates
// the bootstrap. Production entry points do not call this candidate API.
func OpenDevelopment(directory, name string, namespace [32]byte, given accountledger.DevelopmentState, limits durablelog.Limits) (*Store, error) {
	return openDevelopmentWithLog(directory, name, namespace, given, limits, func(directory, name string, h durablelog.Header, l durablelog.Limits) (journalIO, error) {
		return durablelog.Open(directory, name, h, l)
	})
}

// The private seam permits same-package error-path tests. No public caller can
// provide a log, callback, prepared object or mutable store to this module.
func openDevelopmentWithLog(directory, name string, namespace [32]byte, given accountledger.DevelopmentState, limits durablelog.Limits, opener logOpener) (*Store, error) {
	if namespace == ([32]byte{}) {
		return nil, reject("NAMESPACE")
	}
	bootstrap, err := accountledger.NewDevelopmentStore(given)
	if err != nil {
		return nil, ledgerError("BOOTSTRAP_", err)
	}
	snapshot, ok := bootstrap.Snapshot()
	if !ok {
		return nil, reject("BOOTSTRAP_INTERNAL")
	}
	id := bootstrapID(namespace, snapshot)
	h := durablelog.Header{NetworkID: snapshot.Scope.Network.NetworkID, ChainIDLE: snapshot.Scope.Network.ChainIDLE,
		GenesisHash: snapshot.Scope.Network.GenesisHash, JournalID: id}
	log, err := opener(directory, name, h, limits)
	if err != nil {
		return nil, logError(err)
	}
	complete := false
	defer func() {
		if !complete {
			_ = log.Close()
		}
	}()
	records, err := log.Records()
	if err != nil {
		return nil, logError(err)
	}
	current := &journalState{snapshot: snapshot, history: make(map[[32]byte]*entry, len(records)), logBytes: durablelog.HeaderSize}
	for index, record := range records {
		revision, raw, err := readFrame(record.Payload())
		if err != nil {
			return nil, err
		}
		expected := uint64(index) + 1
		if revision != expected || record.Sequence() != expected {
			return nil, reject("REPLAY_REVISION")
		}
		rawID := sha256.Sum256(raw)
		if old, found := current.history[rawID]; found {
			if bytes.Equal(raw, old.raw[:old.rawLength]) {
				return nil, reject("REPLAY_DUPLICATE")
			}
			return nil, reject("REPLAY_RAW_ID_COLLISION")
		}
		nextSnapshot, data, err := shadow(current.snapshot, raw, revision)
		if err != nil {
			return nil, replayError(err)
		}
		// Nothing in the replay prefix has been exposed. This map is private and
		// may be assembled in place until the complete Open is published.
		current.history[rawID] = data
		current.snapshot = nextSnapshot
		current.logBytes += uint64(durablelog.RecordOverhead + appendHeaderBytes + len(raw))
	}
	core := &storeCore{log: log, state: current, limits: limits, namespace: namespace, bootstrapID: id}
	complete = true
	return &Store{core: core}, nil
}

func ledgerError(prefix string, err error) error {
	var e *accountledger.Error
	if errors.As(err, &e) {
		return reject(prefix + e.Code)
	}
	return reject(prefix + "INTERNAL")
}
func replayError(err error) error {
	var e *Error
	if errors.As(err, &e) && len(e.Code) > len("LEDGER_") && e.Code[:len("LEDGER_")] == "LEDGER_" {
		return reject("REPLAY_" + e.Code)
	}
	return reject("REPLAY_INTERNAL")
}
func logError(err error) error {
	switch {
	case errors.Is(err, durablelog.ErrUnsupported):
		return reject("LOG_UNSUPPORTED")
	case err == durablelog.ErrLimits:
		return reject("LOG_LIMIT")
	case errors.Is(err, durablelog.ErrPath):
		return reject("LOG_PATH")
	case errors.Is(err, durablelog.ErrLocked):
		return reject("LOG_LOCKED")
	case errors.Is(err, durablelog.ErrHeader):
		return reject("LOG_HEADER")
	case errors.Is(err, durablelog.ErrCorrupt):
		return reject("LOG_CORRUPT")
	case errors.Is(err, durablelog.ErrIO):
		return reject("LOG_IO")
	case errors.Is(err, durablelog.ErrClosed):
		return reject("LOG_CLOSED")
	case errors.Is(err, durablelog.ErrPoisoned):
		return reject("LOG_POISONED")
	default:
		return reject("LOG_INTERNAL")
	}
}

func (s *Store) valid() bool { return s != nil && s.core != nil }
func (c *storeCore) usable() error {
	if c.closed {
		return reject("CLOSED")
	}
	if c.poisoned {
		return reject("POISONED")
	}
	return nil
}

func ownedUnsigned(raw []byte) ([]byte, error) {
	if len(raw) > accountwire.MaxBytes {
		return nil, reject("RAW_LIMIT")
	}
	owned := append([]byte(nil), raw...)
	if _, err := accountwire.DecodeIntent(owned, accountwire.DefaultLimits()); err != nil {
		return nil, reject("RAW_INVALID")
	}
	return owned, nil
}

// shadow finishes every account, fee, revision and allocation precondition
// without altering live state. Its old store is private and discarded.
func shadow(current accountledger.StateSnapshot, raw []byte, revision uint64) (accountledger.StateSnapshot, *entry, error) {
	store, err := accountledger.NewDevelopmentStore(accountledger.DevelopmentState{Scope: current.Scope, Parameters: current.Parameters,
		Accounts: current.Accounts, FeeTotalLE: current.FeeTotalLE})
	if err != nil {
		return accountledger.StateSnapshot{}, nil, ledgerError("LEDGER_", err)
	}
	prepared, err := store.Prepare(raw)
	if err != nil {
		return accountledger.StateSnapshot{}, nil, ledgerError("LEDGER_", err)
	}
	receipt, err := store.Commit(prepared, raw)
	if err != nil {
		return accountledger.StateSnapshot{}, nil, ledgerError("LEDGER_", err)
	}
	snapshot, ok := store.Snapshot()
	if !ok || snapshot.Revision != 1 || receipt.Revision != 1 || !bytes.Equal(receipt.Raw, raw) ||
		snapshot.Scope != current.Scope || snapshot.Parameters != current.Parameters || snapshot.FeeTotalLE != receipt.FeeTotalLE {
		return accountledger.StateSnapshot{}, nil, reject("SHADOW_INTERNAL")
	}
	snapshot.Revision = revision
	data := &entry{rawLength: uint16(len(raw)), rawID: sha256.Sum256(raw), revision: revision,
		senderAfter: receipt.SenderAfter, recipientAfter: receipt.RecipientAfter, feeDebitLE: receipt.FeeDebitLE, feeTotalLE: receipt.FeeTotalLE}
	copy(data.raw[:], raw)
	return snapshot, data, nil
}

// Submit publishes only after this instance's actual synchronous Append returns
// success. Duplicate raws never charge or append; any unknown IO completion
// poisons all successful state/query operations, retaining no success receipt.
func (s *Store) Submit(raw []byte) (Receipt, error) {
	if !s.valid() {
		return Receipt{}, reject("STORE")
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return Receipt{}, err
	}
	owned, err := ownedUnsigned(raw)
	if err != nil {
		return Receipt{}, err
	}
	id := sha256.Sum256(owned)
	current := c.state
	if old, found := current.history[id]; found {
		if bytes.Equal(owned, old.raw[:old.rawLength]) {
			return Receipt{}, reject("DUPLICATE_RAW")
		}
		return Receipt{}, reject("RAW_ID_COLLISION")
	}
	if current.snapshot.Revision == math.MaxUint64 {
		return Receipt{}, reject("REVISION_EXHAUSTED")
	}
	nextSnapshot, data, err := shadow(current.snapshot, owned, current.snapshot.Revision+1)
	if err != nil {
		return Receipt{}, err
	}
	frame := appendFrame(owned, data.revision)
	wireBytes := uint64(len(frame)) + durablelog.RecordOverhead
	if uint64(len(frame)) > uint64(c.limits.MaxPayloadBytes) || uint64(len(current.history)) >= c.limits.MaxRecords ||
		current.logBytes > c.limits.MaxLogBytes || wireBytes > c.limits.MaxLogBytes-current.logBytes {
		return Receipt{}, reject("LOG_LIMIT")
	}
	history := make(map[[32]byte]*entry, len(current.history)+1)
	for rawID, old := range current.history {
		history[rawID] = old
	}
	history[id] = data
	next := &journalState{snapshot: nextSnapshot, history: history, logBytes: current.logBytes + wireBytes}
	// The real dependency may allocate its own Record, but every new-layer
	// state/index/receipt allocation and validation is already finished.
	if _, err := c.log.Append(frame); err != nil {
		if err != durablelog.ErrLimits {
			c.poisoned = true
		}
		return Receipt{}, logError(err)
	}
	c.state = next
	return Receipt{data: data}, nil
}

func (s *Store) Snapshot() (StateView, error) {
	if !s.valid() {
		return StateView{}, reject("STORE")
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return StateView{}, err
	}
	current := c.state.snapshot
	accounts := make([]accountplan.Account, len(current.Accounts))
	copy(accounts, current.Accounts)
	return StateView{Scope: current.Scope, Parameters: current.Parameters, Accounts: accounts, FeeTotalLE: current.FeeTotalLE,
		Revision: current.Revision, Namespace: c.namespace, BootstrapID: c.bootstrapID, Meaning: "development_journal_state",
		Trust: developmentTrust, LocalDurable: true}, nil
}

func (s *Store) LookupRaw(raw []byte) (ReplayView, bool, error) {
	if !s.valid() {
		return ReplayView{}, false, reject("STORE")
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return ReplayView{}, false, err
	}
	owned, err := ownedUnsigned(raw)
	if err != nil {
		return ReplayView{}, false, err
	}
	id := sha256.Sum256(owned)
	data, found := c.state.history[id]
	if !found {
		return ReplayView{}, false, nil
	}
	if !bytes.Equal(owned, data.raw[:data.rawLength]) {
		return ReplayView{}, false, reject("RAW_ID_COLLISION")
	}
	resultRaw := make([]byte, int(data.rawLength))
	copy(resultRaw, data.raw[:data.rawLength])
	return ReplayView{Raw: resultRaw, RawID: data.rawID, Revision: data.revision, SenderAfter: data.senderAfter,
		RecipientAfter: data.recipientAfter, FeeDebitLE: data.feeDebitLE, FeeTotalLE: data.feeTotalLE,
		Meaning: "development_replay_view", Trust: developmentTrust, LocalDurable: true}, true, nil
}

func (s *Store) Close() error {
	if !s.valid() {
		return reject("STORE")
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return reject("CLOSED")
	}
	c.closed = true
	if err := c.log.Close(); err != nil {
		c.poisoned = true
		return logError(err)
	}
	return nil
}
