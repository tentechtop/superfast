// Package accountledger publishes isolated development account projections in
// one in-memory transaction. It is not a chain ledger, signature verifier or
// durable store and is never connected to a production entry point.
package accountledger

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"math"
	"math/big"
	"reflect"
	"sort"
	"sync"

	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/accountwire"
)

const Version = "0.1.0"

// MaxDevelopmentAccounts is a local candidate resource budget, not a network
// account cap. Production limits remain part of the concentrated freeze.
const MaxDevelopmentAccounts = 65536

type Error struct{ Code string }

func (e *Error) Error() string { return "accountledger: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type DevelopmentState struct {
	Scope      accountplan.Scope
	Parameters accountplan.Parameters
	Accounts   []accountplan.Account
	FeeTotalLE [32]byte
}

type StateSnapshot struct {
	Scope      accountplan.Scope
	Parameters accountplan.Parameters
	Accounts   []accountplan.Account // Address-sorted detached values.
	FeeTotalLE [32]byte
	Revision   uint64
	Trust      string
	Durable    bool
}

type state struct {
	scope      accountplan.Scope
	params     accountplan.Parameters
	accounts   map[[20]byte]accountplan.Account
	feeTotalLE [32]byte
	revision   uint64
}

type storeCore struct {
	mu    sync.Mutex
	state *state // Immutable after publication, accessed only under mu.
}

// Store wrappers may be copied: they share the original mutex and state.
// Zero Store has no valid core and all mutating operations refuse.
type Store struct{ core *storeCore }

type preparedData struct {
	owner    *storeCore
	revision uint64
	scope    accountplan.Scope
	params   accountplan.Parameters
	raw      [accountwire.MaxBytes]byte
	rawLen   int
	rawHash  [32]byte
	plan     accountplan.CandidatePlan
	used     bool // Protected by owner.mu, shared by all handle copies.
}

// Prepared has no exported construction, setters, state snapshots or permits.
type Prepared struct{ data *preparedData }

type Receipt struct {
	Raw               []byte
	SenderAfter       accountplan.Account
	RecipientAfter    accountplan.Account
	FeeDebitLE        [32]byte
	FeeTotalLE        [32]byte
	Revision          uint64
	LocalCommitted    bool
	Trust             string
	Durable           bool
	SignatureVerified bool
}

func validParameters(p accountplan.Parameters) bool {
	return p.MinimumBalanceLE != ([32]byte{}) && p.MaxValidSpan > 0 && p.MaxTxUnits > 0 &&
		p.TransferUnits > 0 && p.CloseUnits > 0 && p.TransferUnits <= p.MaxTxUnits && p.CloseUnits <= p.MaxTxUnits
}

// NewDevelopmentStore accepts unverified development givens, not a trusted
// bootstrap or authenticated balance. It never retains caller-owned slices.
func NewDevelopmentStore(given DevelopmentState) (*Store, error) {
	if !validParameters(given.Parameters) {
		return nil, reject("PARAMETERS")
	}
	if len(given.Accounts) > MaxDevelopmentAccounts {
		return nil, reject("ACCOUNT_LIMIT")
	}
	accounts := make(map[[20]byte]accountplan.Account, len(given.Accounts))
	for _, account := range given.Accounts {
		if _, exists := accounts[account.Address]; exists {
			return nil, reject("DUPLICATE_ACCOUNT")
		}
		if _, err := accountplan.Classify(account, given.Parameters.MinimumBalanceLE); err != nil {
			return nil, reject("DEVELOPMENT_ACCOUNT")
		}
		accounts[account.Address] = account
	}
	return &Store{core: &storeCore{state: &state{
		scope: given.Scope, params: given.Parameters, accounts: accounts, feeTotalLE: given.FeeTotalLE,
	}}}, nil
}

func (s *Store) valid() bool { return s != nil && s.core != nil }

func accountAt(current *state, address [20]byte) accountplan.Account {
	if account, exists := current.accounts[address]; exists {
		return account
	}
	return accountplan.Account{Address: address, Category: accountplan.Ordinary, Presence: accountplan.NeverOpened}
}

func planError(err error) error {
	var e *accountplan.Error
	if errors.As(err, &e) {
		return reject("PLAN_" + e.Code)
	}
	return reject("PLAN_INTERNAL")
}

// Prepare resolves sender/recipient and rules from this store, not from caller
// projections or a successful simulation bool. No mutation or authority arises.
func (s *Store) Prepare(raw []byte) (Prepared, error) {
	if !s.valid() {
		return Prepared{}, reject("STORE")
	}
	if len(raw) > accountwire.MaxBytes {
		return Prepared{}, reject("RAW_LIMIT")
	}
	owned := append([]byte(nil), raw...)
	intent, err := accountwire.DecodeIntent(owned, accountwire.DefaultLimits())
	if err != nil {
		return Prepared{}, reject("RAW_INVALID")
	}
	s.core.mu.Lock()
	defer s.core.mu.Unlock()
	current := s.core.state
	plan, err := accountplan.Plan(owned, accountplan.GivenSnapshot{
		Scope: current.scope, Sender: accountAt(current, intent.Sender), Recipient: accountAt(current, intent.Recipient),
	}, current.params)
	if err != nil {
		return Prepared{}, planError(err)
	}
	d := &preparedData{owner: s.core, revision: current.revision, scope: current.scope, params: current.params,
		rawLen: len(owned), rawHash: sha256.Sum256(owned), plan: plan}
	copy(d.raw[:], owned)
	return Prepared{data: d}, nil
}

// Called only while s.core.mu is held. Other-store data is rejected without
// reading its mutable used flag, avoiding a cross-store locking/data race.
func (s *Store) live(handle Prepared) (*preparedData, error) {
	d := handle.data
	if d == nil || d.owner != s.core {
		return nil, reject("HANDLE")
	}
	if d.used {
		return nil, reject("ALREADY_USED")
	}
	current := s.core.state
	if d.revision != current.revision || d.scope != current.scope || d.params != current.params {
		return nil, reject("STALE")
	}
	if d.rawLen < 0 || d.rawLen > accountwire.MaxBytes || sha256.Sum256(d.raw[:d.rawLen]) != d.rawHash {
		return nil, reject("PREPARED_CHANGED")
	}
	return d, nil
}

func (s *Store) Inspect(handle Prepared) (accountplan.Projection, error) {
	if !s.valid() {
		return accountplan.Projection{}, reject("STORE")
	}
	s.core.mu.Lock()
	defer s.core.mu.Unlock()
	d, err := s.live(handle)
	if err != nil {
		return accountplan.Projection{}, err
	}
	projection, ok := d.plan.Snapshot()
	if !ok || !bytes.Equal(projection.Raw, d.raw[:d.rawLen]) {
		return accountplan.Projection{}, reject("PREPARED_CHANGED")
	}
	return projection, nil
}

func addFees(a, b [32]byte) ([32]byte, bool) {
	var abe, bbe [32]byte
	for i := 0; i < 32; i++ {
		abe[31-i], bbe[31-i] = a[i], b[i]
	}
	sum := new(big.Int).Add(new(big.Int).SetBytes(abe[:]), new(big.Int).SetBytes(bbe[:]))
	if sum.BitLen() > 256 {
		return [32]byte{}, false
	}
	var out [32]byte
	be := sum.Bytes()
	for i, value := range be {
		out[len(be)-1-i] = value
	}
	return out, true
}

// Commit checks the exact raw again, replans against owned current state, builds
// an independent whole state and publishes once. On every error, no field,
// nonce, generation, fee, revision or handle consumption is changed.
func (s *Store) Commit(handle Prepared, exactRaw []byte) (Receipt, error) {
	if !s.valid() {
		return Receipt{}, reject("STORE")
	}
	s.core.mu.Lock()
	defer s.core.mu.Unlock()
	d, err := s.live(handle)
	if err != nil {
		return Receipt{}, err
	}
	if !bytes.Equal(exactRaw, d.raw[:d.rawLen]) {
		return Receipt{}, reject("RAW_MISMATCH")
	}
	oldProjection, ok := d.plan.Snapshot()
	if !ok || !bytes.Equal(oldProjection.Raw, d.raw[:d.rawLen]) {
		return Receipt{}, reject("PREPARED_CHANGED")
	}
	current := s.core.state
	recomputed, err := accountplan.Plan(d.raw[:d.rawLen], accountplan.GivenSnapshot{
		Scope: current.scope, Sender: accountAt(current, oldProjection.SenderBefore.Address),
		Recipient: accountAt(current, oldProjection.RecipientBefore.Address),
	}, current.params)
	if err != nil {
		return Receipt{}, planError(err)
	}
	projection, ok := recomputed.Snapshot()
	if !ok || !reflect.DeepEqual(projection, oldProjection) {
		return Receipt{}, reject("PREPARED_CHANGED")
	}
	fees, ok := addFees(current.feeTotalLE, projection.FeeDebitLE)
	if !ok {
		return Receipt{}, reject("FEE_TOTAL_OVERFLOW")
	}
	if current.revision == math.MaxUint64 {
		return Receipt{}, reject("REVISION_EXHAUSTED")
	}
	newCount := len(current.accounts)
	for _, address := range [][20]byte{projection.SenderAfter.Address, projection.RecipientAfter.Address} {
		if _, exists := current.accounts[address]; !exists {
			newCount++
		}
	}
	if newCount > MaxDevelopmentAccounts {
		return Receipt{}, reject("ACCOUNT_LIMIT")
	}
	next := &state{scope: current.scope, params: current.params, feeTotalLE: fees, revision: current.revision + 1,
		accounts: make(map[[20]byte]accountplan.Account, newCount)}
	for address, account := range current.accounts {
		next.accounts[address] = account
	}
	next.accounts[projection.SenderAfter.Address] = projection.SenderAfter
	next.accounts[projection.RecipientAfter.Address] = projection.RecipientAfter
	receipt := Receipt{Raw: append([]byte(nil), d.raw[:d.rawLen]...), SenderAfter: projection.SenderAfter,
		RecipientAfter: projection.RecipientAfter, FeeDebitLE: projection.FeeDebitLE, FeeTotalLE: fees,
		Revision: next.revision, LocalCommitted: true, Trust: "unverified_development_state"}
	// All checks and allocations are finished. No external callback or IO follows.
	s.core.state = next
	d.used = true
	return receipt, nil
}

func (s *Store) Snapshot() (StateSnapshot, bool) {
	if !s.valid() {
		return StateSnapshot{}, false
	}
	s.core.mu.Lock()
	defer s.core.mu.Unlock()
	current := s.core.state
	accounts := make([]accountplan.Account, 0, len(current.accounts))
	for _, account := range current.accounts {
		accounts = append(accounts, account)
	}
	sort.Slice(accounts, func(i, j int) bool { return bytes.Compare(accounts[i].Address[:], accounts[j].Address[:]) < 0 })
	return StateSnapshot{Scope: current.scope, Parameters: current.params, Accounts: accounts,
		FeeTotalLE: current.feeTotalLE, Revision: current.revision, Trust: "unverified_development_state"}, true
}

// AdvanceDevelopmentContext is a local test control, not chain governance.
// It cannot change network identity, roll back height, delete accounts or reset
// sequences. Even an identical update burns older preparation versions.
func (s *Store) AdvanceDevelopmentContext(scope accountplan.Scope, params accountplan.Parameters) error {
	if !s.valid() {
		return reject("STORE")
	}
	s.core.mu.Lock()
	defer s.core.mu.Unlock()
	current := s.core.state
	if !validParameters(params) {
		return reject("PARAMETERS")
	}
	if scope.Network != current.scope.Network || scope.Height < current.scope.Height {
		return reject("CONTEXT")
	}
	if current.revision == math.MaxUint64 {
		return reject("REVISION_EXHAUSTED")
	}
	next := *current // Immutable account map is safely shared until next commit.
	next.scope, next.params, next.revision = scope, params, current.revision+1
	s.core.state = &next
	return nil
}
