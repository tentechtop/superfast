// Package accountplan calculates isolated draft account projections from given
// unauthenticated state. A candidate is neither a trusted simulation nor an
// accepted transaction, and this package cannot apply, sign or submit it.
package accountplan

import (
	"errors"
	"math"
	"math/big"

	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/keyidentity"
)

const Version = "0.1.0"

const (
	Ordinary    uint8 = 0
	NeverOpened uint8 = 0
	Open        uint8 = 1
	Tombstone   uint8 = 2
)

// Scope and every account/parameter below are given declarations. They do not
// prove an authoritative state root, historical rules or transaction authority.
type Scope struct {
	Network     keyidentity.NetworkContext
	RulesDigest [32]byte
	Height      uint64
}

type Account struct {
	Address    [20]byte
	Category   uint8
	Presence   uint8
	BalanceLE  [32]byte
	NextNonce  uint64
	Generation uint64
}

type GivenSnapshot struct {
	Scope     Scope
	Sender    Account
	Recipient Account
}

type Parameters struct {
	MinimumBalanceLE [32]byte
	MaxValidSpan     uint64
	MaxTxUnits       uint64
	TransferUnits    uint64
	CloseUnits       uint64
	UnitPriceLE      [32]byte
}

type GivenClass string

const (
	Nonexistent  GivenClass = "nonexistent"
	Active       GivenClass = "active"
	Closed       GivenClass = "closed"
	Insufficient GivenClass = "insufficient"
)

// Error has a fixed refusal code, without supplied bytes, addresses or amounts.
type Error struct{ Code string }

func (e *Error) Error() string { return "accountplan: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

func integer(le [32]byte) *big.Int {
	var be [32]byte
	for i := range le {
		be[31-i] = le[i]
	}
	return new(big.Int).SetBytes(be[:])
}

// Only callers whose intermediate has already been bounded may encode it.
func little(n *big.Int) [32]byte {
	var out [32]byte
	b := n.Bytes()
	for i := range b {
		out[i] = b[len(b)-1-i]
	}
	return out
}

func validateParameters(p Parameters) error {
	if integer(p.MinimumBalanceLE).Sign() == 0 || p.MaxValidSpan == 0 || p.MaxTxUnits == 0 ||
		p.TransferUnits == 0 || p.CloseUnits == 0 || p.TransferUnits > p.MaxTxUnits || p.CloseUnits > p.MaxTxUnits {
		return reject("PARAMETERS")
	}
	return nil
}

func validateAccount(a Account) error {
	if a.Category != Ordinary {
		return reject("GIVEN_ACCOUNT")
	}
	zero := a.BalanceLE == ([32]byte{})
	switch a.Presence {
	case NeverOpened:
		if !zero || a.NextNonce != 0 || a.Generation != 0 {
			return reject("GIVEN_ACCOUNT")
		}
	case Open:
		if zero {
			return reject("GIVEN_ACCOUNT")
		}
	case Tombstone:
		if !zero || a.NextNonce == 0 || a.Generation == 0 {
			return reject("GIVEN_ACCOUNT")
		}
	default:
		return reject("GIVEN_ACCOUNT")
	}
	return nil
}

func classifyValid(a Account, minimum [32]byte) GivenClass {
	switch a.Presence {
	case NeverOpened:
		return Nonexistent
	case Tombstone:
		return Closed
	default:
		if integer(a.BalanceLE).Cmp(integer(minimum)) >= 0 {
			return Active
		}
		return Insufficient
	}
}

// Classify validates the given ordinary metadata before classifying its balance.
// A zero minimum is PARAMETERS; malformed metadata is GIVEN_ACCOUNT. Neither a
// class nor a nil error authenticates the metadata or establishes history.
func Classify(a Account, minimum [32]byte) (GivenClass, error) {
	if minimum == ([32]byte{}) {
		return "", reject("PARAMETERS")
	}
	if err := validateAccount(a); err != nil {
		return "", err
	}
	return classifyValid(a, minimum), nil
}

// Projection is a detached candidate description. Applied and SignatureVerified
// are always false; the classes and arithmetic only describe unverified givens.
type Projection struct {
	Raw                  []byte
	Scope                Scope
	Parameters           Parameters
	SenderBefore         Account
	SenderAfter          Account
	RecipientBefore      Account
	RecipientAfter       Account
	SenderClassBefore    GivenClass
	SenderClassAfter     GivenClass
	RecipientClassBefore GivenClass
	RecipientClassAfter  GivenClass
	UnitsCharged         uint64
	FeeDebitLE           [32]byte
	TransferredLE        [32]byte
	Meaning              string
	Trust                string
	Applied              bool
	SignatureVerified    bool
}

type planData struct {
	projection Projection
	raw        [accountwire.MaxBytes]byte
	rawLength  uint16
}

// CandidatePlan has no exported data or application capability. Its zero value
// has no snapshot. Copying the plan does not make any externally mutable alias.
type CandidatePlan struct{ data *planData }

// Snapshot returns fresh raw bytes and value copies. The bool only indicates
// candidate data exists; it is never a submission, signing or funds permission.
func (p CandidatePlan) Snapshot() (Projection, bool) {
	if p.data == nil {
		return Projection{}, false
	}
	out := p.data.projection
	out.Raw = make([]byte, int(p.data.rawLength))
	copy(out.Raw, p.data.raw[:p.data.rawLength])
	return out, true
}

func rawError(err error) error {
	var e *accountwire.Error
	if errors.As(err, &e) {
		return reject("RAW_" + e.Code)
	}
	return reject("RAW_INTERNAL")
}

// Plan checks parameters, complete syntax, given metadata, scope, validity,
// supported paths, sender sequence, metering, sender debit and recipient credit
// in that exact order. Every refusal returns the whole zero CandidatePlan and
// changes no inputs. It does not verify a signature or publish intermediate state.
func Plan(raw []byte, given GivenSnapshot, params Parameters) (CandidatePlan, error) {
	if err := validateParameters(params); err != nil {
		return CandidatePlan{}, err
	}
	// Do not copy an unbounded carrier; preserve the old decoder's size refusal.
	if len(raw) > accountwire.MaxBytes {
		_, err := accountwire.DecodeIntent(raw, accountwire.DefaultLimits())
		return CandidatePlan{}, rawError(err)
	}
	ownedRaw := append([]byte(nil), raw...)
	i, err := accountwire.DecodeIntent(ownedRaw, accountwire.DefaultLimits())
	if err != nil {
		return CandidatePlan{}, rawError(err)
	}
	if err := validateAccount(given.Sender); err != nil {
		return CandidatePlan{}, err
	}
	if err := validateAccount(given.Recipient); err != nil {
		return CandidatePlan{}, err
	}
	if i.Network != given.Scope.Network || i.RulesDigest != given.Scope.RulesDigest ||
		i.Sender != given.Sender.Address || i.Generation != given.Sender.Generation || i.Nonce != given.Sender.NextNonce ||
		i.Recipient != given.Recipient.Address {
		return CandidatePlan{}, reject("SCOPE_MISMATCH")
	}
	if i.ValidFromHeight > i.ValidThroughHeight || given.Scope.Height < i.ValidFromHeight ||
		given.Scope.Height > i.ValidThroughHeight || i.ValidThroughHeight-i.ValidFromHeight > params.MaxValidSpan {
		return CandidatePlan{}, reject("VALIDITY")
	}
	closing := i.Kind == accountwire.CloseAccount
	if i.Sender == i.Recipient {
		if closing {
			return CandidatePlan{}, reject("SELF_CLOSE")
		}
		return CandidatePlan{}, reject("UNSUPPORTED_SELF_TRANSFER")
	}
	amount := integer(i.AmountLE)
	if !closing && amount.Sign() == 0 {
		return CandidatePlan{}, reject("UNSUPPORTED_ZERO_TRANSFER")
	}
	if given.Sender.Presence != Open {
		return CandidatePlan{}, reject("SENDER_NOT_OPEN")
	}
	senderBalance, recipientBalance := integer(given.Sender.BalanceLE), integer(given.Recipient.BalanceLE)
	minimum := integer(params.MinimumBalanceLE)
	if !closing && senderBalance.Cmp(minimum) < 0 {
		return CandidatePlan{}, reject("SENDER_INSUFFICIENT")
	}
	if given.Sender.NextNonce == math.MaxUint64 {
		return CandidatePlan{}, reject("NONCE_EXHAUSTED")
	}
	if closing && given.Sender.Generation == math.MaxUint64 {
		return CandidatePlan{}, reject("GENERATION_EXHAUSTED")
	}
	units := params.TransferUnits
	if closing {
		units = params.CloseUnits
	}
	if i.ResourceLimit == 0 || i.ResourceLimit > params.MaxTxUnits || units > i.ResourceLimit {
		return CandidatePlan{}, reject("RESOURCE_LIMIT")
	}
	price := integer(params.UnitPriceLE)
	if price.Cmp(integer(i.MaxUnitFeeLE)) > 0 {
		return CandidatePlan{}, reject("UNIT_PRICE")
	}
	fee := new(big.Int).Mul(new(big.Int).SetUint64(units), price)
	if fee.BitLen() > 256 {
		return CandidatePlan{}, reject("FEE_OVERFLOW")
	}
	if fee.Cmp(integer(i.MaxFeeLE)) > 0 {
		return CandidatePlan{}, reject("MAX_FEE")
	}
	debit := new(big.Int).Set(fee)
	if !closing {
		debit.Add(debit, amount)
	}
	if debit.Cmp(senderBalance) > 0 {
		return CandidatePlan{}, reject("INSUFFICIENT_BALANCE")
	}
	senderAfter := new(big.Int).Sub(senderBalance, debit)
	transferred := new(big.Int).Set(amount)
	if closing {
		transferred.Set(senderAfter)
		senderAfter.SetUint64(0)
	} else {
		if senderAfter.Sign() == 0 {
			return CandidatePlan{}, reject("REQUIRES_CLOSE_PATH")
		}
		if senderAfter.Cmp(minimum) < 0 {
			return CandidatePlan{}, reject("SENDER_MINIMUM")
		}
	}
	recipientAfter := new(big.Int).Add(recipientBalance, transferred)
	if recipientAfter.BitLen() > 256 {
		return CandidatePlan{}, reject("RECIPIENT_OVERFLOW")
	}
	if transferred.Sign() > 0 && given.Recipient.Presence != Open && recipientAfter.Cmp(minimum) < 0 {
		return CandidatePlan{}, reject("RECIPIENT_MINIMUM")
	}
	if closing && transferred.Sign() == 0 && given.Recipient.Presence != Open {
		return CandidatePlan{}, reject("UNSUPPORTED_ZERO_CLOSE_CREDIT")
	}
	// This assertion uses wide intermediate sums, never modular LE256 arithmetic.
	before := new(big.Int).Add(senderBalance, recipientBalance)
	after := new(big.Int).Add(senderAfter, recipientAfter)
	after.Add(after, fee)
	if before.Cmp(after) != 0 {
		return CandidatePlan{}, reject("INTERNAL_CONSERVATION")
	}
	sa, ra := given.Sender, given.Recipient
	sa.BalanceLE, ra.BalanceLE = little(senderAfter), little(recipientAfter)
	sa.NextNonce++
	if closing {
		sa.Presence = Tombstone
		sa.Generation++
	}
	if transferred.Sign() > 0 {
		ra.Presence = Open
	}
	p := Projection{
		Scope: given.Scope, Parameters: params,
		SenderBefore: given.Sender, SenderAfter: sa, RecipientBefore: given.Recipient, RecipientAfter: ra,
		SenderClassBefore: classifyValid(given.Sender, params.MinimumBalanceLE), SenderClassAfter: classifyValid(sa, params.MinimumBalanceLE),
		RecipientClassBefore: classifyValid(given.Recipient, params.MinimumBalanceLE), RecipientClassAfter: classifyValid(ra, params.MinimumBalanceLE),
		UnitsCharged: units, FeeDebitLE: little(fee), TransferredLE: little(transferred),
		Meaning: "candidate_plan", Trust: "unverified_given_state", Applied: false, SignatureVerified: false,
	}
	d := &planData{projection: p, rawLength: uint16(len(ownedRaw))}
	copy(d.raw[:], ownedRaw)
	return CandidatePlan{data: d}, nil
}
