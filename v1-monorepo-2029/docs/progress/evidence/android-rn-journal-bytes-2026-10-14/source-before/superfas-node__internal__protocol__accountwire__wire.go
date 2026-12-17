// Package accountwire encodes isolated draft unsigned native account intents.
// Its carriers do not authorize funds, establish transaction validity or mutate
// an account. No signature, transaction ID or production ledger is supplied.
package accountwire

import (
	"fmt"

	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/keyidentity"
)

const Version = "0.1.0"
const FormatVersion uint16 = 1
const magic = "SFTXPRE1"
const (
	IntentPurpose       uint8 = 1
	NativeAccountEntry  uint8 = 1
	NativeTransfer      uint8 = 0
	CloseAccount        uint8 = 1
	HeaderBytes               = 13
	NativeTransferBytes       = 317
	CloseAccountBytes         = 285
	MaxBytes                  = NativeTransferBytes
)

// UnverifiedIntent is a complete unsigned declaration, not an accepted or signed
// transaction. Its u64 and LE256 fields are isolated draft carriers; they do not
// select final ledger widths, fee rules or shared native/EVM nonce semantics.
// All identifiers, accounts, fees and amounts may be zero; reversed declared
// height intervals and maximum integers are syntax, not accepted operations.
// AmountLE is present only for NativeTransfer. CloseAccount requires its unused
// host AmountLE to be zero and declares Recipient for all releasable native funds.
type UnverifiedIntent struct {
	Version            uint16
	Kind               uint8
	Network            keyidentity.NetworkContext
	RulesDigest        [32]byte
	Sender             [20]byte
	Generation         uint64
	Nonce              uint64
	ValidFromHeight    uint64
	ValidThroughHeight uint64
	MaxFeeLE           [32]byte
	ResourceLimit      uint64
	MaxUnitFeeLE       [32]byte
	Recipient          [20]byte
	AmountLE           [32]byte
}

// Limits are per-call tool byte budgets, not production transaction parameters.
// Both must be positive and may only tighten MaxBytes. Encode uses the output
// budget; Decode uses the input budget. Both first validate the complete config.
type Limits struct {
	MaxInputBytes  uint32
	MaxOutputBytes uint32
}

func DefaultLimits() Limits { return Limits{MaxBytes, MaxBytes} }

// Error carries a stable refusal code without input bytes or account contents.
type Error struct{ Code string }

func (e *Error) Error() string { return "accountwire: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

func validateLimits(l Limits) error {
	if l.MaxInputBytes == 0 || l.MaxOutputBytes == 0 || l.MaxInputBytes > MaxBytes || l.MaxOutputBytes > MaxBytes {
		return reject("LIMIT_CONFIG")
	}
	return nil
}

func intentSize(kind uint8) (int, error) {
	switch kind {
	case NativeTransfer:
		return NativeTransferBytes, nil
	case CloseAccount:
		return CloseAccountBytes, nil
	default:
		return 0, reject("KIND")
	}
}

type field struct {
	schema borsh.Schema
	value  any
}

func fixed(b []byte) field {
	return field{borsh.Schema{Kind: "fixedbytes", Length: uint32(len(b))}, b}
}
func number(n uint64) field { return field{borsh.Schema{Kind: "u64"}, n} }
func kindSchema() borsh.Schema {
	return borsh.Schema{Kind: "enum", Variants: []borsh.Schema{{Kind: "unit"}, {Kind: "unit"}}}
}

// EncodeIntent returns fresh complete candidate bytes, or nil on every error.
// Rejection order is LIMIT_CONFIG, VERSION, KIND, LIMIT_OUTPUT, UNUSED_AMOUNT.
// It never signs, hashes, stores, validates fees or changes caller-owned fields.
func EncodeIntent(i UnverifiedIntent, l Limits) ([]byte, error) {
	if err := validateLimits(l); err != nil {
		return nil, err
	}
	if i.Version != FormatVersion {
		return nil, reject("VERSION")
	}
	size, err := intentSize(i.Kind)
	if err != nil {
		return nil, err
	}
	if uint32(size) > l.MaxOutputBytes {
		return nil, reject("LIMIT_OUTPUT")
	}
	if i.Kind == CloseAccount && i.AmountLE != ([32]byte{}) {
		return nil, reject("UNUSED_AMOUNT")
	}
	fields := []field{
		fixed([]byte(magic)),
		{borsh.Schema{Kind: "u16"}, i.Version},
		{borsh.Schema{Kind: "u8"}, IntentPurpose},
		{borsh.Schema{Kind: "u8"}, NativeAccountEntry},
		{kindSchema(), borsh.EnumValue{Index: i.Kind}},
		fixed(i.Network.NetworkID[:]), fixed(i.Network.ChainIDLE[:]), fixed(i.Network.GenesisHash[:]),
		fixed(i.RulesDigest[:]), fixed(i.Sender[:]),
		number(i.Generation), number(i.Nonce), number(i.ValidFromHeight), number(i.ValidThroughHeight),
		fixed(i.MaxFeeLE[:]), number(i.ResourceLimit), fixed(i.MaxUnitFeeLE[:]), fixed(i.Recipient[:]),
	}
	if i.Kind == NativeTransfer {
		fields = append(fields, fixed(i.AmountLE[:]))
	}
	out := make([]byte, 0, size)
	for _, f := range fields {
		b, err := borsh.Encode(f.schema, f.value, borsh.DefaultLimits())
		if err != nil {
			return nil, fmt.Errorf("accountwire primitive: %w", err)
		}
		out = append(out, b...)
	}
	if len(out) != size {
		return nil, reject("LAYOUT")
	}
	return out, nil
}

// header checks budgets and the complete fixed header before any field decode.
// It returns only a known kind whose complete input has the exact expected size.
func header(b []byte, l Limits) (uint8, error) {
	if err := validateLimits(l); err != nil {
		return 0, err
	}
	if uint64(len(b)) > uint64(l.MaxInputBytes) {
		return 0, reject("LIMIT_INPUT")
	}
	if len(b) < HeaderBytes {
		return 0, reject("TRUNCATED")
	}
	if string(b[:8]) != magic {
		return 0, reject("DOMAIN")
	}
	v, err := borsh.Decode(borsh.Schema{Kind: "u16"}, b[8:10], borsh.DefaultLimits())
	if err != nil {
		return 0, fmt.Errorf("accountwire primitive: %w", err)
	}
	if v.(uint16) != FormatVersion {
		return 0, reject("VERSION")
	}
	if b[10] != IntentPurpose {
		return 0, reject("PURPOSE")
	}
	if b[11] != NativeAccountEntry {
		return 0, reject("ENTRY")
	}
	size, err := intentSize(b[12])
	if err != nil {
		return 0, err
	}
	if len(b) < size {
		return 0, reject("TRUNCATED")
	}
	if len(b) > size {
		return 0, reject("TRAILING")
	}
	v, err = borsh.Decode(kindSchema(), b[12:13], borsh.DefaultLimits())
	if err != nil {
		return 0, fmt.Errorf("accountwire primitive: %w", err)
	}
	return v.(borsh.EnumValue).Index, nil
}

// reader exists only after header has validated the complete object width.
// Each value is decoded through the shared strict Borsh primitive entry point.
type reader struct {
	b      []byte
	offset int
}

func (r *reader) take(s borsh.Schema, width int) (any, error) {
	if width < 0 || r.offset < 0 || r.offset > len(r.b) || width > len(r.b)-r.offset {
		return nil, reject("LAYOUT")
	}
	v, err := borsh.Decode(s, r.b[r.offset:r.offset+width], borsh.DefaultLimits())
	if err != nil {
		return nil, fmt.Errorf("accountwire primitive: %w", err)
	}
	r.offset += width
	return v, nil
}

func (r *reader) fixed(dest []byte) error {
	v, err := r.take(borsh.Schema{Kind: "fixedbytes", Length: uint32(len(dest))}, len(dest))
	if err != nil {
		return err
	}
	copy(dest, v.([]byte))
	return nil
}

func (r *reader) number(dest *uint64) error {
	v, err := r.take(borsh.Schema{Kind: "u64"}, 8)
	if err != nil {
		return err
	}
	*dest = v.(uint64)
	return nil
}

// DecodeIntent consumes one exact complete declaration and copies every field.
// All errors return the whole zero value, never a partially populated intent.
// No additional signature suffix, JSON fallback or semantic acceptance exists.
func DecodeIntent(b []byte, l Limits) (UnverifiedIntent, error) {
	kind, err := header(b, l)
	if err != nil {
		return UnverifiedIntent{}, err
	}
	rd := reader{b: b, offset: HeaderBytes}
	i := UnverifiedIntent{Version: FormatVersion, Kind: kind}
	for _, dest := range [][]byte{i.Network.NetworkID[:], i.Network.ChainIDLE[:], i.Network.GenesisHash[:], i.RulesDigest[:], i.Sender[:]} {
		if err := rd.fixed(dest); err != nil {
			return UnverifiedIntent{}, err
		}
	}
	for _, dest := range []*uint64{&i.Generation, &i.Nonce, &i.ValidFromHeight, &i.ValidThroughHeight} {
		if err := rd.number(dest); err != nil {
			return UnverifiedIntent{}, err
		}
	}
	if err := rd.fixed(i.MaxFeeLE[:]); err != nil {
		return UnverifiedIntent{}, err
	}
	if err := rd.number(&i.ResourceLimit); err != nil {
		return UnverifiedIntent{}, err
	}
	for _, dest := range [][]byte{i.MaxUnitFeeLE[:], i.Recipient[:]} {
		if err := rd.fixed(dest); err != nil {
			return UnverifiedIntent{}, err
		}
	}
	if kind == NativeTransfer {
		if err := rd.fixed(i.AmountLE[:]); err != nil {
			return UnverifiedIntent{}, err
		}
	}
	if rd.offset != len(b) {
		return UnverifiedIntent{}, reject("LAYOUT")
	}
	return i, nil
}
