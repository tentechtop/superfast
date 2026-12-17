// Package accountsignedjournal persists isolated development envelopes through
// the old signature/execution candidates and one synchronous Linux log. Matching
// and local durability do not authenticate initial state or authorize funds.
package accountsignedjournal

import (
	"bytes"
	"errors"
	"math"
	"strings"
	"sync"

	accountexecution "superfast.local/node/account-execution-candidate"
	accountproof "superfast.local/node/account-proof-candidate"
	"superfast.local/node/internal/protocol/accountjournal"
	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/durablelog"
)

const Version = "0.1.0"
const developmentTrust = "unverified_development_state"

type Error struct{ Code string }

func (e *Error) Error() string { return "accountsignedjournal: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type StateView struct {
	Scope              accountplan.Scope
	Parameters         accountplan.Parameters
	Accounts           []accountplan.Account
	FeeTotalLE         [32]byte
	Revision           uint64
	Namespace          [32]byte
	BaseBootstrapID    [32]byte
	JournalID          [32]byte
	Meaning            string
	Trust              string
	LocalDurable       bool
	Finalized          bool
	ProductionAccepted bool
	FundsAuthorized    bool
}

type SubmissionView struct {
	Envelope           []byte
	Raw                []byte
	CandidateTxID      [32]byte
	PublicKey          [accountproof.PublicKeyBytes]byte
	SigningDigest      [32]byte
	Scope              accountplan.Scope
	Parameters         accountplan.Parameters
	SenderAfter        accountplan.Account
	RecipientAfter     accountplan.Account
	FeeDebitLE         [32]byte
	FeeTotalLE         [32]byte
	Revision           uint64
	Meaning            string
	Trust              string
	LocalDurable       bool
	CryptographicMatch bool
	Finalized          bool
	ProductionAccepted bool
	FundsAuthorized    bool
}

// ReplayView is a distinct copied historical view. It cannot be converted into
// an opaque live Receipt by any exported construction or method.
type ReplayView SubmissionView

type entry struct {
	envelope       [accountproof.MaxEnvelopeBytes]byte
	envelopeLength uint16
	raw            [accountwire.MaxBytes]byte
	rawLength      uint16
	candidateTxID  [32]byte
	publicKey      [accountproof.PublicKeyBytes]byte
	signingDigest  [32]byte
	scope          accountplan.Scope
	parameters     accountplan.Parameters
	senderAfter    accountplan.Account
	recipientAfter accountplan.Account
	feeDebitLE     [32]byte
	feeTotalLE     [32]byte
	revision       uint64
}

func (d *entry) view(meaning string) SubmissionView {
	envelope := make([]byte, int(d.envelopeLength))
	copy(envelope, d.envelope[:d.envelopeLength])
	raw := make([]byte, int(d.rawLength))
	copy(raw, d.raw[:d.rawLength])
	return SubmissionView{Envelope: envelope, Raw: raw, CandidateTxID: d.candidateTxID, PublicKey: d.publicKey,
		SigningDigest: d.signingDigest, Scope: d.scope, Parameters: d.parameters, SenderAfter: d.senderAfter,
		RecipientAfter: d.recipientAfter, FeeDebitLE: d.feeDebitLE, FeeTotalLE: d.feeTotalLE, Revision: d.revision,
		Meaning: meaning, Trust: developmentTrust, LocalDurable: true, CryptographicMatch: true}
}

type Receipt struct{ data *entry }

// View preserves only this receipt's past real Append ACK, including after
// Close/poison. It never attests the current store or grants another operation.
func (r Receipt) View() (SubmissionView, error) {
	if r.data == nil {
		return SubmissionView{}, reject("RECEIPT")
	}
	return r.data.view("development_signed_append_receipt"), nil
}

type journalIO interface {
	Append([]byte) (durablelog.Receipt, error)
	Records() ([]durablelog.Record, error)
	Close() error
}
type logOpener func(string, string, durablelog.Header, durablelog.Limits) (journalIO, error)

type journalState struct {
	snapshot accountledger.StateSnapshot
	history  map[[32]byte]*entry // Immutable after publication.
	logBytes uint64
}
type storeCore struct {
	mu              sync.Mutex
	log             journalIO
	state           *journalState
	limits          durablelog.Limits
	namespace       [32]byte
	baseBootstrapID [32]byte
	journalID       [32]byte
	closed          bool
	poisoned        bool
}

// Copies share all lifetime and publication state. No old store or executor is
// accepted from or returned to external callers.
type Store struct{ core *storeCore }

// DevelopmentIdentity reuses the existing complete canonical bootstrap and
// private signed-journal domain. It opens no log and returns copied values only;
// these IDs do not authenticate state or grant a store, receipt or funds right.
func DevelopmentIdentity(namespace [32]byte, given accountledger.DevelopmentState) (baseBootstrapID, journalID [32]byte, err error) {
	base, err := accountjournal.DevelopmentBootstrapID(namespace, given)
	if err != nil {
		return [32]byte{}, [32]byte{}, err
	}
	return base, signedJournalID(base), nil
}

func OpenDevelopment(directory, name string, namespace [32]byte, given accountledger.DevelopmentState, limits durablelog.Limits) (*Store, error) {
	return openDevelopmentWithLog(directory, name, namespace, given, limits, func(directory, name string, h durablelog.Header, l durablelog.Limits) (journalIO, error) {
		return durablelog.Open(directory, name, h, l)
	})
}

// Private seam is available only to same-package fault consumers. The exported
// Open always gets the actual old Linux log with its lock and sync boundary.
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
	ownedGiven := accountledger.DevelopmentState{Scope: snapshot.Scope, Parameters: snapshot.Parameters, Accounts: snapshot.Accounts, FeeTotalLE: snapshot.FeeTotalLE}
	base, err := accountjournal.DevelopmentBootstrapID(namespace, ownedGiven)
	if err != nil {
		return nil, reject("BOOTSTRAP_INTERNAL")
	}
	id := signedJournalID(base)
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
		revision, storedID, envelope, err := readFrame(record.Payload())
		if err != nil {
			return nil, err
		}
		expected := uint64(index) + 1
		if revision != expected || record.Sequence() != expected {
			return nil, reject("REPLAY_REVISION")
		}
		public, err := verifyOwned(envelope)
		if err != nil {
			return nil, replayError(err)
		}
		if storedID != public.CandidateTxID {
			return nil, reject("REPLAY_TXID")
		}
		if old, found := current.history[storedID]; found {
			if bytes.Equal(public.Envelope, old.envelope[:old.envelopeLength]) {
				return nil, reject("REPLAY_DUPLICATE")
			}
			return nil, reject("REPLAY_TXID_COLLISION")
		}
		nextSnapshot, data, err := shadow(current.snapshot, public, revision)
		if err != nil {
			return nil, replayError(err)
		}
		// This prefix is wholly private until complete replay has succeeded.
		current.history[storedID] = data
		current.snapshot = nextSnapshot
		current.logBytes += uint64(durablelog.RecordOverhead + appendHeaderBytes + len(public.Envelope))
	}
	core := &storeCore{log: log, state: current, limits: limits, namespace: namespace, baseBootstrapID: base, journalID: id}
	complete = true
	return &Store{core: core}, nil
}

func ledgerError(prefix string, err error) error {
	if e, ok := err.(*accountledger.Error); ok && e != nil {
		return reject(prefix + e.Code)
	}
	return reject(prefix + "INTERNAL")
}
func executionError(err error) error {
	if e, ok := err.(*accountexecution.Error); ok && e != nil {
		return reject("EXECUTION_" + e.Code)
	}
	return reject("SHADOW_INTERNAL")
}
func replayError(err error) error {
	if e, ok := err.(*Error); ok && e != nil {
		if strings.HasPrefix(e.Code, "PROOF_") || strings.HasPrefix(e.Code, "EXECUTION_") {
			return reject("REPLAY_" + e.Code)
		}
	}
	return reject("REPLAY_INTERNAL")
}
func logError(err error) error {
	switch {
	case err == durablelog.ErrLimits:
		return reject("LOG_LIMIT")
	case errors.Is(err, durablelog.ErrUnsupported):
		return reject("LOG_UNSUPPORTED")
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

func verifyOwned(envelope []byte) (accountproof.Snapshot, error) {
	if len(envelope) > accountproof.MaxEnvelopeBytes {
		return accountproof.Snapshot{}, reject("ENVELOPE_LIMIT")
	}
	owned := append([]byte(nil), envelope...)
	match, err := accountproof.VerifyEnvelope(owned, accountproof.DefaultLimits())
	if err != nil {
		if e, ok := err.(*accountproof.Error); ok && e != nil {
			return accountproof.Snapshot{}, reject("PROOF_" + e.Code)
		}
		return accountproof.Snapshot{}, reject("SHADOW_INTERNAL")
	}
	public, ok := match.Snapshot()
	if !ok || !bytes.Equal(public.Envelope, owned) ||
		(len(public.Envelope) != accountproof.NativeTransferBytes && len(public.Envelope) != accountproof.CloseAccountBytes) {
		return accountproof.Snapshot{}, reject("SHADOW_INTERNAL")
	}
	return public, nil
}

// A fresh private executor owns only the current given snapshot. Its successful
// memory commit precedes IO and cannot change the actual published store.
func shadow(current accountledger.StateSnapshot, public accountproof.Snapshot, revision uint64) (accountledger.StateSnapshot, *entry, error) {
	executor, err := accountexecution.NewDevelopmentExecutor(accountledger.DevelopmentState{Scope: current.Scope, Parameters: current.Parameters,
		Accounts: current.Accounts, FeeTotalLE: current.FeeTotalLE})
	if err != nil {
		return accountledger.StateSnapshot{}, nil, executionError(err)
	}
	prepared, err := executor.PrepareEnvelope(public.Envelope, accountproof.DefaultLimits())
	if err != nil {
		return accountledger.StateSnapshot{}, nil, executionError(err)
	}
	inspected, err := executor.Inspect(prepared)
	if err != nil {
		return accountledger.StateSnapshot{}, nil, executionError(err)
	}
	raw := public.Envelope[accountproof.HeaderBytes : len(public.Envelope)-accountproof.SignatureBytes]
	if !inspected.CryptographicMatch || !bytes.Equal(inspected.Envelope, public.Envelope) || !bytes.Equal(inspected.Raw, raw) ||
		!bytes.Equal(inspected.Projection.Raw, raw) || inspected.CandidateTxID != public.CandidateTxID ||
		inspected.PublicKey != public.PublicKey || inspected.SigningDigest != public.SigningDigest ||
		inspected.Projection.Scope != current.Scope || inspected.Projection.Parameters != current.Parameters ||
		inspected.Projection.Applied || inspected.Projection.SignatureVerified {
		return accountledger.StateSnapshot{}, nil, reject("SHADOW_INTERNAL")
	}
	receipt, err := executor.CommitEnvelope(prepared, public.Envelope)
	if err != nil {
		return accountledger.StateSnapshot{}, nil, executionError(err)
	}
	snapshot, ok := executor.Snapshot()
	if !ok || snapshot.Revision != 1 || receipt.Revision != 1 || !bytes.Equal(receipt.Envelope, public.Envelope) || !bytes.Equal(receipt.Raw, raw) ||
		receipt.CandidateTxID != public.CandidateTxID || receipt.PublicKey != public.PublicKey || receipt.SigningDigest != public.SigningDigest ||
		receipt.Scope != current.Scope || receipt.Parameters != current.Parameters || snapshot.Scope != current.Scope || snapshot.Parameters != current.Parameters ||
		snapshot.FeeTotalLE != receipt.FeeTotalLE || !receipt.CryptographicMatch || !receipt.LocalCommitted || receipt.Trust != developmentTrust ||
		receipt.Durable || receipt.Finalized || receipt.ProductionAccepted || receipt.FundsAuthorized {
		return accountledger.StateSnapshot{}, nil, reject("SHADOW_INTERNAL")
	}
	snapshot.Revision = revision
	data := &entry{envelopeLength: uint16(len(public.Envelope)), rawLength: uint16(len(raw)), candidateTxID: public.CandidateTxID,
		publicKey: public.PublicKey, signingDigest: public.SigningDigest, scope: receipt.Scope, parameters: receipt.Parameters,
		senderAfter: receipt.SenderAfter, recipientAfter: receipt.RecipientAfter, feeDebitLE: receipt.FeeDebitLE, feeTotalLE: receipt.FeeTotalLE, revision: revision}
	copy(data.envelope[:], public.Envelope)
	copy(data.raw[:], raw)
	return snapshot, data, nil
}

func (s *Store) SubmitEnvelope(envelope []byte) (Receipt, error) {
	if !s.valid() {
		return Receipt{}, reject("STORE")
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return Receipt{}, err
	}
	public, err := verifyOwned(envelope)
	if err != nil {
		return Receipt{}, err
	}
	id := public.CandidateTxID
	current := c.state
	if old, found := current.history[id]; found {
		if bytes.Equal(public.Envelope, old.envelope[:old.envelopeLength]) {
			return Receipt{}, reject("DUPLICATE_ENVELOPE")
		}
		return Receipt{}, reject("TXID_COLLISION")
	}
	if current.snapshot.Revision == math.MaxUint64 {
		return Receipt{}, reject("REVISION_EXHAUSTED")
	}
	nextSnapshot, data, err := shadow(current.snapshot, public, current.snapshot.Revision+1)
	if err != nil {
		return Receipt{}, err
	}
	frame := appendFrame(public.Envelope, id, data.revision)
	wireBytes := uint64(len(frame)) + durablelog.RecordOverhead
	if uint64(len(frame)) > uint64(c.limits.MaxPayloadBytes) || uint64(len(current.history)) >= c.limits.MaxRecords ||
		current.logBytes > c.limits.MaxLogBytes || wireBytes > c.limits.MaxLogBytes-current.logBytes {
		return Receipt{}, reject("LOG_LIMIT")
	}
	history := make(map[[32]byte]*entry, len(current.history)+1)
	for txID, old := range current.history {
		history[txID] = old
	}
	history[id] = data
	next := &journalState{snapshot: nextSnapshot, history: history, logBytes: current.logBytes + wireBytes}
	// New-layer outputs are fully allocated. The old log retains its separately
	// documented post-sync Record allocation/OOM boundary.
	if _, err := c.log.Append(frame); err != nil {
		if err != durablelog.ErrLimits {
			c.poisoned = true
		}
		return Receipt{}, logError(err)
	}
	c.state = next
	return Receipt{data: data}, nil
}

func (s *Store) LookupEnvelope(envelope []byte) (ReplayView, bool, error) {
	if !s.valid() {
		return ReplayView{}, false, reject("STORE")
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return ReplayView{}, false, err
	}
	public, err := verifyOwned(envelope)
	if err != nil {
		return ReplayView{}, false, err
	}
	data, found := c.state.history[public.CandidateTxID]
	if !found {
		return ReplayView{}, false, nil
	}
	if !bytes.Equal(public.Envelope, data.envelope[:data.envelopeLength]) {
		return ReplayView{}, false, reject("TXID_COLLISION")
	}
	return ReplayView(data.view("development_signed_replay_view")), true, nil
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
		Revision: current.Revision, Namespace: c.namespace, BaseBootstrapID: c.baseBootstrapID, JournalID: c.journalID,
		Meaning: "development_signed_journal_state", Trust: developmentTrust, LocalDurable: true}, nil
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
