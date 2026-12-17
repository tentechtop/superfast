// Package safetyrecord encodes draft local safety-journal events. Every event is
// unverified: its bytes do not authorize a signature, prove trusted history,
// establish a quorum or determine a consensus lock/finality rule.
package safetyrecord

import (
	"fmt"

	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/contextwire"
)

const Version = "0.1.0"
const FormatVersion uint16 = 1
const magic = "SFSAF001"

const (
	HeaderBytes  = 11
	ContextBytes = 200
	BindBytes    = HeaderBytes + ContextBytes + 32
	HaltBytes    = HeaderBytes + 1
	// HardMaxBytes is a local component budget, not a chain resource parameter.
	HardMaxBytes uint32 = HeaderBytes + 4 + contextwire.CommitBytes
)

type Kind uint8

const (
	KindBind   Kind = 1
	KindIntent Kind = 2
	KindHalt   Kind = 3
)

type HaltReason uint8

const (
	HaltIO           HaltReason = 1
	HaltRollback     HaltReason = 2
	HaltHistoryGap   HaltReason = 3
	HaltFenceLoss    HaltReason = 4
	HaltOperatorStop HaltReason = 5
)

// UnverifiedBinding preserves all seven Context fields and an opaque key ID.
// Neither the key ID nor the context is authenticated by this package.
type UnverifiedBinding struct {
	Context        contextwire.Context
	ConsensusKeyID [32]byte
}

// UnverifiedEvent is a tagged union. Bind uses Binding; Intent uses the entire
// canonical preimage; Halt uses Reason. Inactive fields must be zero/empty.
// COMMIT syntax does not require a preceding local PREPARE intent.
type UnverifiedEvent struct {
	Kind     Kind
	Binding  UnverifiedBinding
	Preimage []byte
	Reason   HaltReason
}

// Limits must be positive and can only tighten the fixed local hard budget.
type Limits struct{ MaxBytes uint32 }

func DefaultLimits() Limits { return Limits{HardMaxBytes} }

type Error struct{ Code string }

func (e *Error) Error() string { return "safetyrecord: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

func checkLimits(l Limits) error {
	if l.MaxBytes == 0 || l.MaxBytes > HardMaxBytes {
		return reject("BUDGET")
	}
	return nil
}

func checkSize(size int, l Limits) error {
	if uint64(size) > uint64(l.MaxBytes) {
		return reject("LIMIT")
	}
	return nil
}

func primitiveLimits() borsh.Limits {
	l := borsh.DefaultLimits()
	l.MaxInputBytes = HardMaxBytes
	l.MaxOutputBytes = HardMaxBytes
	l.MaxCollectionBytes = contextwire.MaxBytes
	l.MaxFixedBytes = 32
	return l
}

type field struct {
	schema borsh.Schema
	value  any
}

func fixed(b []byte) field {
	return field{borsh.Schema{Kind: "fixedbytes", Length: uint32(len(b))}, b}
}

// contextFields mirrors the existing contextwire field order with the same
// bounded Borsh primitives. It adds no validity or activation rules.
func contextFields(c contextwire.Context) []field {
	return []field{
		fixed(c.NetworkID[:]), fixed(c.ChainIDLE[:]), fixed(c.GenesisHash[:]),
		{borsh.Schema{Kind: "u64"}, c.Height},
		fixed(c.RulesDigest[:]), fixed(c.SetDigest[:]), fixed(c.ParentHash[:]),
	}
}

func validatePreimage(raw []byte) error {
	var err error
	switch len(raw) {
	case contextwire.PrepareBytes:
		_, err = contextwire.DecodePrepare(raw)
	case contextwire.CommitBytes:
		_, err = contextwire.DecodeCommit(raw)
	case contextwire.ExitBytes:
		_, err = contextwire.DecodeExit(raw)
	default:
		return reject("PREIMAGE_SIZE")
	}
	if err != nil {
		return fmt.Errorf("safetyrecord preimage: %w", err)
	}
	return nil
}

func validReason(reason HaltReason) bool {
	return reason >= HaltIO && reason <= HaltOperatorStop
}

// Encode returns new canonical bytes. It checks budgets and union shape before
// encoding; it never changes the input. Concurrent input mutation is unsupported.
func Encode(event UnverifiedEvent, limits Limits) ([]byte, error) {
	if err := checkLimits(limits); err != nil {
		return nil, err
	}
	var size int
	var payload []field
	switch event.Kind {
	case KindBind:
		if len(event.Preimage) != 0 || event.Reason != 0 {
			return nil, reject("UNION")
		}
		size = BindBytes
		if err := checkSize(size, limits); err != nil {
			return nil, err
		}
		payload = append(contextFields(event.Binding.Context), fixed(event.Binding.ConsensusKeyID[:]))
	case KindIntent:
		if event.Binding != (UnverifiedBinding{}) || event.Reason != 0 {
			return nil, reject("UNION")
		}
		if uint64(len(event.Preimage)) > uint64(contextwire.MaxBytes) {
			return nil, reject("LIMIT")
		}
		size = HeaderBytes + 4 + len(event.Preimage)
		if err := checkSize(size, limits); err != nil {
			return nil, err
		}
		if err := validatePreimage(event.Preimage); err != nil {
			return nil, err
		}
		payload = []field{{borsh.Schema{Kind: "bytes"}, event.Preimage}}
	case KindHalt:
		if event.Binding != (UnverifiedBinding{}) || len(event.Preimage) != 0 {
			return nil, reject("UNION")
		}
		if !validReason(event.Reason) {
			return nil, reject("REASON")
		}
		size = HaltBytes
		if err := checkSize(size, limits); err != nil {
			return nil, err
		}
		payload = []field{{borsh.Schema{Kind: "u8"}, uint8(event.Reason)}}
	default:
		return nil, reject("KIND")
	}
	fields := []field{
		fixed([]byte(magic)), {borsh.Schema{Kind: "u16"}, FormatVersion},
		{borsh.Schema{Kind: "u8"}, uint8(event.Kind)},
	}
	fields = append(fields, payload...)
	out := make([]byte, 0, size)
	for _, f := range fields {
		b, err := borsh.Encode(f.schema, f.value, primitiveLimits())
		if err != nil {
			return nil, fmt.Errorf("safetyrecord primitive: %w", err)
		}
		out = append(out, b...)
	}
	if len(out) != size {
		return nil, reject("LAYOUT")
	}
	return out, nil
}

func exactSize(actual, expected int) error {
	if actual < expected {
		return reject("TRUNCATED")
	}
	if actual > expected {
		return reject("TRAILING")
	}
	return nil
}

// Decode accepts one complete event and returns copied, unverified data. Any
// failure returns the zero event. The complete input budget is checked before
// field allocation; declared lengths can never expand the fixed budget.
func Decode(wire []byte, limits Limits) (UnverifiedEvent, error) {
	if err := checkLimits(limits); err != nil {
		return UnverifiedEvent{}, err
	}
	if err := checkSize(len(wire), limits); err != nil {
		return UnverifiedEvent{}, err
	}
	if len(wire) < HeaderBytes {
		return UnverifiedEvent{}, reject("TRUNCATED")
	}
	if string(wire[:8]) != magic {
		return UnverifiedEvent{}, reject("DOMAIN")
	}
	v, err := borsh.Decode(borsh.Schema{Kind: "u16"}, wire[8:10], primitiveLimits())
	if err != nil {
		return UnverifiedEvent{}, err
	}
	if v.(uint16) != FormatVersion {
		return UnverifiedEvent{}, reject("VERSION")
	}
	kind := Kind(wire[10])
	switch kind {
	case KindBind:
		if err := exactSize(len(wire), BindBytes); err != nil {
			return UnverifiedEvent{}, err
		}
		binding, err := decodeBinding(wire[HeaderBytes:])
		if err != nil {
			return UnverifiedEvent{}, err
		}
		return UnverifiedEvent{Kind: kind, Binding: binding}, nil
	case KindIntent:
		if len(wire) < HeaderBytes+4 {
			return UnverifiedEvent{}, reject("TRUNCATED")
		}
		length, err := borsh.Decode(borsh.Schema{Kind: "u32"}, wire[HeaderBytes:HeaderBytes+4], primitiveLimits())
		if err != nil {
			return UnverifiedEvent{}, err
		}
		l := length.(uint32)
		if l != contextwire.PrepareBytes && l != contextwire.CommitBytes && l != contextwire.ExitBytes {
			return UnverifiedEvent{}, reject("PREIMAGE_SIZE")
		}
		if err := exactSize(len(wire), HeaderBytes+4+int(l)); err != nil {
			return UnverifiedEvent{}, err
		}
		if err := validatePreimage(wire[HeaderBytes+4:]); err != nil {
			return UnverifiedEvent{}, err
		}
		raw, err := borsh.Decode(borsh.Schema{Kind: "bytes"}, wire[HeaderBytes:], primitiveLimits())
		if err != nil {
			return UnverifiedEvent{}, err
		}
		return UnverifiedEvent{Kind: kind, Preimage: raw.([]byte)}, nil
	case KindHalt:
		if err := exactSize(len(wire), HaltBytes); err != nil {
			return UnverifiedEvent{}, err
		}
		reason := HaltReason(wire[HeaderBytes])
		if !validReason(reason) {
			return UnverifiedEvent{}, reject("REASON")
		}
		return UnverifiedEvent{Kind: kind, Reason: reason}, nil
	default:
		return UnverifiedEvent{}, reject("KIND")
	}
}

// decodeBinding is called only after the entire fixed size has been checked.
func decodeBinding(raw []byte) (UnverifiedBinding, error) {
	var out UnverifiedBinding
	offset := 0
	id := func(destination *[32]byte) error {
		v, err := borsh.Decode(borsh.Schema{Kind: "fixedbytes", Length: 32}, raw[offset:offset+32], primitiveLimits())
		if err != nil {
			return err
		}
		copy(destination[:], v.([]byte))
		offset += 32
		return nil
	}
	for _, destination := range []*[32]byte{&out.Context.NetworkID, &out.Context.ChainIDLE, &out.Context.GenesisHash} {
		if err := id(destination); err != nil {
			return UnverifiedBinding{}, err
		}
	}
	h, err := borsh.Decode(borsh.Schema{Kind: "u64"}, raw[offset:offset+8], primitiveLimits())
	if err != nil {
		return UnverifiedBinding{}, err
	}
	out.Context.Height = h.(uint64)
	offset += 8
	for _, destination := range []*[32]byte{&out.Context.RulesDigest, &out.Context.SetDigest, &out.Context.ParentHash, &out.ConsensusKeyID} {
		if err := id(destination); err != nil {
			return UnverifiedBinding{}, err
		}
	}
	return out, nil
}
