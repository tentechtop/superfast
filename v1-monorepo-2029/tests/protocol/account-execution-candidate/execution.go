// Package accountexecution joins an existing signature-matching candidate to an
// owned development account store. Local publication is not durable, finalized,
// production-accepted or authorized spending. There is no signing or IO API.
package accountexecution

import (
	"bytes"
	"strings"
	"sync"

	accountproof "superfast.local/node/account-proof-candidate"
	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/accountwire"
)

const Version = "0.1.0"

type Error struct{ Code string }

func (e *Error) Error() string { return "accountexecution: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type executorCore struct {
	mu    sync.Mutex
	store *accountledger.Store
}

// Executor copies share one core and mutex. The store is private and cannot be
// supplied, extracted or replaced by a caller. A zero Executor has no ability.
type Executor struct{ core *executorCore }

type preparedData struct {
	owner         *executorCore
	envelope      [accountproof.MaxEnvelopeBytes]byte
	envelopeLen   int
	raw           [accountwire.MaxBytes]byte
	rawLen        int
	publicKey     [accountproof.PublicKeyBytes]byte
	signingDigest [32]byte
	candidateTxID [32]byte
	ledger        accountledger.Prepared
	used          bool // Accessed only under owner.mu, including handle copies.
}

// PreparedEnvelope cannot be externally constructed into a successful handle.
// It retains no caller-owned byte slice, ledger pointer or signing permission.
type PreparedEnvelope struct{ data *preparedData }

type PreparedSnapshot struct {
	Envelope           []byte
	Raw                []byte
	CandidateTxID      [32]byte
	PublicKey          [accountproof.PublicKeyBytes]byte
	SigningDigest      [32]byte
	Projection         accountplan.Projection
	CryptographicMatch bool
}

type DevelopmentReceipt struct {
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
	CryptographicMatch bool
	LocalCommitted     bool
	Trust              string
	Durable            bool
	Finalized          bool
	ProductionAccepted bool
	FundsAuthorized    bool
}

func NewDevelopmentExecutor(given accountledger.DevelopmentState) (*Executor, error) {
	store, err := accountledger.NewDevelopmentStore(given)
	if err != nil {
		return nil, ledgerError(err)
	}
	return &Executor{core: &executorCore{store: store}}, nil
}

func (e *Executor) valid() bool { return e != nil && e.core != nil && e.core.store != nil }

// This check is made only under e.core.mu. Foreign used state is never read or
// locked; owner identity is checked first, preserving executor -> store ordering.
func (e *Executor) live(handle PreparedEnvelope) (*preparedData, error) {
	d := handle.data
	if d == nil || d.owner != e.core {
		return nil, reject("HANDLE")
	}
	if d.used {
		return nil, reject("ALREADY_USED")
	}
	return d, nil
}

// PrepareEnvelope uses only the exact old opaque Match's owned envelope. Caller
// input must not be mutated concurrently; no supplied projection or bool is used.
func (e *Executor) PrepareEnvelope(envelope []byte, limits accountproof.Limits) (PreparedEnvelope, error) {
	if !e.valid() {
		return PreparedEnvelope{}, reject("EXECUTOR")
	}
	e.core.mu.Lock()
	defer e.core.mu.Unlock()
	match, err := accountproof.VerifyEnvelope(envelope, limits)
	if err != nil {
		return PreparedEnvelope{}, proofError(err)
	}
	public, ok := match.Snapshot()
	if !ok || (len(public.Envelope) != accountproof.NativeTransferBytes && len(public.Envelope) != accountproof.CloseAccountBytes) {
		return PreparedEnvelope{}, reject("INTERNAL")
	}
	raw := public.Envelope[accountproof.HeaderBytes : len(public.Envelope)-accountproof.SignatureBytes]
	ledger, err := e.core.store.Prepare(raw)
	if err != nil {
		return PreparedEnvelope{}, ledgerError(err)
	}
	d := &preparedData{
		owner: e.core, envelopeLen: len(public.Envelope), rawLen: len(raw),
		publicKey: public.PublicKey, signingDigest: public.SigningDigest,
		candidateTxID: public.CandidateTxID, ledger: ledger,
	}
	copy(d.envelope[:], public.Envelope)
	copy(d.raw[:], raw)
	return PreparedEnvelope{data: d}, nil
}

// Inspect returns separate copies for envelope, raw and projection.Raw. A real
// cryptographic match never upgrades the old projection's false flags or trust.
func (e *Executor) Inspect(handle PreparedEnvelope) (PreparedSnapshot, error) {
	if !e.valid() {
		return PreparedSnapshot{}, reject("EXECUTOR")
	}
	e.core.mu.Lock()
	defer e.core.mu.Unlock()
	d, err := e.live(handle)
	if err != nil {
		return PreparedSnapshot{}, err
	}
	projection, err := e.core.store.Inspect(d.ledger)
	if err != nil {
		return PreparedSnapshot{}, ledgerError(err)
	}
	return PreparedSnapshot{
		Envelope: append([]byte(nil), d.envelope[:d.envelopeLen]...),
		Raw:      append([]byte(nil), d.raw[:d.rawLen]...), CandidateTxID: d.candidateTxID,
		PublicKey: d.publicKey, SigningDigest: d.signingDigest,
		Projection: projection, CryptographicMatch: true,
	}, nil
}

// CommitEnvelope checks every complete-envelope byte before the old store
// replans and publishes once. Envelope mismatch never consumes either handle.
func (e *Executor) CommitEnvelope(handle PreparedEnvelope, exactEnvelope []byte) (DevelopmentReceipt, error) {
	if !e.valid() {
		return DevelopmentReceipt{}, reject("EXECUTOR")
	}
	e.core.mu.Lock()
	defer e.core.mu.Unlock()
	d, err := e.live(handle)
	if err != nil {
		return DevelopmentReceipt{}, err
	}
	if len(exactEnvelope) > accountproof.MaxEnvelopeBytes {
		return DevelopmentReceipt{}, reject("ENVELOPE_LIMIT")
	}
	if !bytes.Equal(exactEnvelope, d.envelope[:d.envelopeLen]) {
		return DevelopmentReceipt{}, reject("ENVELOPE_MISMATCH")
	}
	projection, err := e.core.store.Inspect(d.ledger)
	if err != nil {
		return DevelopmentReceipt{}, ledgerError(err)
	}
	// Allocate this layer's independent output before the store publication.
	// After success only value copies and the shared used flag are written.
	receipt := DevelopmentReceipt{
		Envelope: append([]byte(nil), d.envelope[:d.envelopeLen]...),
		Raw:      append([]byte(nil), d.raw[:d.rawLen]...), CandidateTxID: d.candidateTxID,
		PublicKey: d.publicKey, SigningDigest: d.signingDigest,
		Scope: projection.Scope, Parameters: projection.Parameters,
		CryptographicMatch: true, LocalCommitted: true, Trust: "unverified_development_state",
	}
	committed, err := e.core.store.Commit(d.ledger, d.raw[:d.rawLen])
	if err != nil {
		return DevelopmentReceipt{}, ledgerError(err)
	}
	receipt.SenderAfter = committed.SenderAfter
	receipt.RecipientAfter = committed.RecipientAfter
	receipt.FeeDebitLE = committed.FeeDebitLE
	receipt.FeeTotalLE = committed.FeeTotalLE
	receipt.Revision = committed.Revision
	d.used = true
	return receipt, nil
}

// Snapshot exposes only a detached copy of the owned, given development state.
func (e *Executor) Snapshot() (accountledger.StateSnapshot, bool) {
	if !e.valid() {
		return accountledger.StateSnapshot{}, false
	}
	e.core.mu.Lock()
	defer e.core.mu.Unlock()
	return e.core.store.Snapshot()
}

// AdvanceDevelopmentContext is an explicit local test control, not governance,
// chain synchronization or state authority. Older preparations become stale.
func (e *Executor) AdvanceDevelopmentContext(scope accountplan.Scope, parameters accountplan.Parameters) error {
	if !e.valid() {
		return reject("EXECUTOR")
	}
	e.core.mu.Lock()
	defer e.core.mu.Unlock()
	if err := e.core.store.AdvanceDevelopmentContext(scope, parameters); err != nil {
		return ledgerError(err)
	}
	return nil
}

func wireCode(code string) bool {
	switch code {
	case "LIMIT_CONFIG", "KIND", "VERSION", "LIMIT_OUTPUT", "UNUSED_AMOUNT", "LAYOUT",
		"LIMIT_INPUT", "TRUNCATED", "DOMAIN", "PURPOSE", "ENTRY", "TRAILING":
		return true
	}
	return false
}

func proofError(err error) error {
	if failure, ok := err.(*accountproof.Error); ok && failure != nil {
		code := failure.Code
		switch code {
		case "LIMIT_CONFIG", "LIMIT_INPUT", "TRUNCATED", "DOMAIN", "VERSION", "SUITE",
			"RAW_LENGTH", "TRAILING", "R_RANGE", "S_RANGE", "HIGH_S", "RECOVERY_ID", "RECOVERY", "SIGNER_MISMATCH":
			return reject("PROOF_" + code)
		}
		if strings.HasPrefix(code, "INTENT_") && wireCode(strings.TrimPrefix(code, "INTENT_")) {
			return reject("PROOF_" + code)
		}
	}
	return reject("INTERNAL")
}

func planCode(code string) bool {
	switch code {
	case "PARAMETERS", "GIVEN_ACCOUNT", "SCOPE_MISMATCH", "VALIDITY", "SELF_CLOSE",
		"UNSUPPORTED_SELF_TRANSFER", "UNSUPPORTED_ZERO_TRANSFER", "SENDER_NOT_OPEN", "SENDER_INSUFFICIENT",
		"NONCE_EXHAUSTED", "GENERATION_EXHAUSTED", "RESOURCE_LIMIT", "UNIT_PRICE", "FEE_OVERFLOW", "MAX_FEE",
		"INSUFFICIENT_BALANCE", "REQUIRES_CLOSE_PATH", "SENDER_MINIMUM", "RECIPIENT_OVERFLOW",
		"RECIPIENT_MINIMUM", "UNSUPPORTED_ZERO_CLOSE_CREDIT", "INTERNAL_CONSERVATION", "RAW_INTERNAL", "INTERNAL":
		return true
	}
	return strings.HasPrefix(code, "RAW_") && wireCode(strings.TrimPrefix(code, "RAW_"))
}

func ledgerError(err error) error {
	if failure, ok := err.(*accountledger.Error); ok && failure != nil {
		code := failure.Code
		switch code {
		case "PARAMETERS", "ACCOUNT_LIMIT", "DUPLICATE_ACCOUNT", "DEVELOPMENT_ACCOUNT", "STORE", "RAW_LIMIT",
			"RAW_INVALID", "HANDLE", "ALREADY_USED", "STALE", "PREPARED_CHANGED", "RAW_MISMATCH",
			"FEE_TOTAL_OVERFLOW", "REVISION_EXHAUSTED", "CONTEXT":
			return reject("LEDGER_" + code)
		}
		if strings.HasPrefix(code, "PLAN_") && planCode(strings.TrimPrefix(code, "PLAN_")) {
			return reject("LEDGER_" + code)
		}
	}
	return reject("INTERNAL")
}
