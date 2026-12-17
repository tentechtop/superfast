// Package quotewire encodes an isolated draft unsigned quote declaration.
// It grants no report qualification, accepted price, signature or chain use.
package quotewire

import (
	"crypto/sha256"
	"fmt"

	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/keyidentity"
)

const Version = "0.1.0"
const FormatVersion uint16 = 1
const magic = "SFQUOTE1"
const (
	ReportPurpose              uint8 = 1
	ReportWithoutTimeBytes           = 533
	ReportWithTimeBytes              = 541
	SourcePublishTimeTagOffset       = 508
	MaxBytes                         = ReportWithTimeBytes
)

// OptionalUnixMillis is a Borsh Option<u64> host carrier. An absent value must
// have Value == 0; presence with Value == 0 is distinct from absence.
type OptionalUnixMillis struct {
	Present bool
	Value   uint64
}

// UnverifiedReport binds declarations, not their truth or historical authority.
// Zero identifiers, zero prices, all uint8 decimals and reversed declared height
// intervals are syntax values only; this package supplies no semantic acceptance.
// PriceLE is a full unsigned 256-bit little-endian fixed carrier. It is not the
// big-endian quotemedian.Uint256 representation and requires explicit conversion.
// Source/observation identifiers and commitments select no hash or proof scheme.
// CollectedAt is a declarer's clock claim, never a substitute for publish time.
type UnverifiedReport struct {
	Version                       uint16
	Network                       keyidentity.NetworkContext
	RulesDigest                   [32]byte
	MarketID                      [32]byte
	MarketEpoch                   uint64
	Round                         uint64
	ReportNonce                   uint64
	StakeSnapshotHeight           uint64
	StakeSnapshotDigest           [32]byte
	ValidatorID                   [32]byte
	ReporterKeyID                 [32]byte
	ReporterKeyVersion            uint64
	SourceID                      [32]byte
	SourceEpoch                   uint64
	SourceInstrumentID            [32]byte
	PriceUnitID                   [32]byte
	PriceDecimals                 uint8
	PriceLE                       [32]byte
	ObservationScopeID            [32]byte
	ObservationCommitment         [32]byte
	SourcePublishTime             OptionalUnixMillis
	DeclaredCollectedAtUnixMillis uint64
	DeclaredValidFromHeight       uint64
	DeclaredValidThroughHeight    uint64
}

// Limits are per-object tool budgets, not production population or chain limits.
// Both values must be positive and can only tighten the 541-byte hard cap.
type Limits struct {
	MaxInputBytes  uint32
	MaxOutputBytes uint32
}

func DefaultLimits() Limits { return Limits{MaxBytes, MaxBytes} }

type Error struct{ Code string }

func (e *Error) Error() string { return "quotewire: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

func validateLimits(l Limits) error {
	if l.MaxInputBytes == 0 || l.MaxOutputBytes == 0 || l.MaxInputBytes > MaxBytes || l.MaxOutputBytes > MaxBytes {
		return reject("LIMIT_CONFIG")
	}
	return nil
}

type field struct {
	schema borsh.Schema
	value  any
}

func fixed(b []byte) field {
	return field{borsh.Schema{Kind: "fixedbytes", Length: uint32(len(b))}, b}
}
func number(n uint64) field { return field{borsh.Schema{Kind: "u64"}, n} }
func timeSchema() borsh.Schema {
	leaf := borsh.Schema{Kind: "u64"}
	return borsh.Schema{Kind: "option", Value: &leaf}
}

// EncodeReport returns fresh complete candidate bytes or nil on every error.
// It does not sign, verify, accept, cache, timestamp or store this declaration.
func EncodeReport(r UnverifiedReport, l Limits) ([]byte, error) {
	if err := validateLimits(l); err != nil {
		return nil, err
	}
	size := ReportWithoutTimeBytes
	if r.SourcePublishTime.Present {
		size = ReportWithTimeBytes
	}
	if uint32(size) > l.MaxOutputBytes {
		return nil, reject("LIMIT_OUTPUT")
	}
	if r.Version != FormatVersion {
		return nil, reject("VERSION")
	}
	if !r.SourcePublishTime.Present && r.SourcePublishTime.Value != 0 {
		return nil, reject("OPTION_VALUE")
	}
	var sourceTime any
	if r.SourcePublishTime.Present {
		sourceTime = borsh.Some{Value: r.SourcePublishTime.Value}
	}
	fields := []field{
		fixed([]byte(magic)),
		{borsh.Schema{Kind: "u16"}, r.Version},
		{borsh.Schema{Kind: "u8"}, ReportPurpose},
		fixed(r.Network.NetworkID[:]), fixed(r.Network.ChainIDLE[:]), fixed(r.Network.GenesisHash[:]),
		fixed(r.RulesDigest[:]), fixed(r.MarketID[:]),
		number(r.MarketEpoch), number(r.Round), number(r.ReportNonce), number(r.StakeSnapshotHeight),
		fixed(r.StakeSnapshotDigest[:]), fixed(r.ValidatorID[:]), fixed(r.ReporterKeyID[:]), number(r.ReporterKeyVersion),
		fixed(r.SourceID[:]), number(r.SourceEpoch), fixed(r.SourceInstrumentID[:]), fixed(r.PriceUnitID[:]),
		{borsh.Schema{Kind: "u8"}, r.PriceDecimals},
		fixed(r.PriceLE[:]), fixed(r.ObservationScopeID[:]), fixed(r.ObservationCommitment[:]),
		{timeSchema(), sourceTime},
		number(r.DeclaredCollectedAtUnixMillis), number(r.DeclaredValidFromHeight), number(r.DeclaredValidThroughHeight),
	}
	out := make([]byte, 0, size)
	for _, f := range fields {
		b, err := borsh.Encode(f.schema, f.value, borsh.DefaultLimits())
		if err != nil {
			return nil, fmt.Errorf("quotewire primitive: %w", err)
		}
		out = append(out, b...)
	}
	if len(out) != size {
		return nil, reject("LAYOUT")
	}
	return out, nil
}

// ReportID is SHA256 over the complete canonical unsigned EncodeReport bytes.
// It names this declaration only: it is no signature, nonce check, proof of
// ownership/qualification, accepted history or authenticated market price.
func ReportID(r UnverifiedReport, l Limits) ([32]byte, error) {
	b, err := EncodeReport(r, l)
	if err != nil {
		return [32]byte{}, err
	}
	return sha256.Sum256(b), nil
}

func header(b []byte, l Limits) error {
	if err := validateLimits(l); err != nil {
		return err
	}
	if uint64(len(b)) > uint64(l.MaxInputBytes) {
		return reject("LIMIT_INPUT")
	}
	if len(b) < 11 {
		return reject("TRUNCATED")
	}
	if string(b[:8]) != magic {
		return reject("DOMAIN")
	}
	v, err := borsh.Decode(borsh.Schema{Kind: "u16"}, b[8:10], borsh.DefaultLimits())
	if err != nil {
		return fmt.Errorf("quotewire primitive: %w", err)
	}
	if v.(uint16) != FormatVersion {
		return reject("VERSION")
	}
	if b[10] != ReportPurpose {
		return reject("PURPOSE")
	}
	if len(b) < ReportWithoutTimeBytes {
		return reject("TRUNCATED")
	}
	if len(b) != ReportWithoutTimeBytes && len(b) != ReportWithTimeBytes {
		return reject("LENGTH")
	}
	switch b[SourcePublishTimeTagOffset] {
	case 0:
		if len(b) != ReportWithoutTimeBytes {
			return reject("TRAILING")
		}
	case 1:
		if len(b) != ReportWithTimeBytes {
			return reject("TRUNCATED")
		}
	default:
		return reject("TAG")
	}
	return nil
}

// reader is constructed only after complete canonical object width and tag
// validation. Every field goes through the shared strict Borsh primitive API.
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
		return nil, fmt.Errorf("quotewire primitive: %w", err)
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

// DecodeReport copies every field into an Unverified value, or returns that
// type's zero value with an error. It consumes exactly one complete object and
// never falls back to JSON or interprets an arbitrary signature/proof suffix.
func DecodeReport(b []byte, l Limits) (UnverifiedReport, error) {
	if err := header(b, l); err != nil {
		return UnverifiedReport{}, err
	}
	rd := reader{b: b, offset: 11}
	r := UnverifiedReport{Version: FormatVersion}
	for _, dest := range [][]byte{r.Network.NetworkID[:], r.Network.ChainIDLE[:], r.Network.GenesisHash[:], r.RulesDigest[:], r.MarketID[:]} {
		if err := rd.fixed(dest); err != nil {
			return UnverifiedReport{}, err
		}
	}
	for _, dest := range []*uint64{&r.MarketEpoch, &r.Round, &r.ReportNonce, &r.StakeSnapshotHeight} {
		if err := rd.number(dest); err != nil {
			return UnverifiedReport{}, err
		}
	}
	for _, dest := range [][]byte{r.StakeSnapshotDigest[:], r.ValidatorID[:], r.ReporterKeyID[:]} {
		if err := rd.fixed(dest); err != nil {
			return UnverifiedReport{}, err
		}
	}
	if err := rd.number(&r.ReporterKeyVersion); err != nil {
		return UnverifiedReport{}, err
	}
	if err := rd.fixed(r.SourceID[:]); err != nil {
		return UnverifiedReport{}, err
	}
	if err := rd.number(&r.SourceEpoch); err != nil {
		return UnverifiedReport{}, err
	}
	for _, dest := range [][]byte{r.SourceInstrumentID[:], r.PriceUnitID[:]} {
		if err := rd.fixed(dest); err != nil {
			return UnverifiedReport{}, err
		}
	}
	v, err := rd.take(borsh.Schema{Kind: "u8"}, 1)
	if err != nil {
		return UnverifiedReport{}, err
	}
	r.PriceDecimals = v.(uint8)
	for _, dest := range [][]byte{r.PriceLE[:], r.ObservationScopeID[:], r.ObservationCommitment[:]} {
		if err := rd.fixed(dest); err != nil {
			return UnverifiedReport{}, err
		}
	}
	timeWidth := 1
	if b[SourcePublishTimeTagOffset] == 1 {
		timeWidth = 9
	}
	v, err = rd.take(timeSchema(), timeWidth)
	if err != nil {
		return UnverifiedReport{}, err
	}
	if v != nil {
		r.SourcePublishTime = OptionalUnixMillis{Present: true, Value: v.(borsh.Some).Value.(uint64)}
	}
	for _, dest := range []*uint64{&r.DeclaredCollectedAtUnixMillis, &r.DeclaredValidFromHeight, &r.DeclaredValidThroughHeight} {
		if err := rd.number(dest); err != nil {
			return UnverifiedReport{}, err
		}
	}
	if rd.offset != len(b) {
		return UnverifiedReport{}, reject("LAYOUT")
	}
	return r, nil
}
