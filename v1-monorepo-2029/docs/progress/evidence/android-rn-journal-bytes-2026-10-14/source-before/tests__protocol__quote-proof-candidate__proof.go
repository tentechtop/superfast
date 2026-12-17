// Package quoteproof is an isolated draft adapter for cryptographic matches
// between one PoP-verified BLS key and a complete raw quote declaration.
// It does not accept reports, establish authority or select a production suite.
package quoteproof

import (
	"crypto/sha256"
	"fmt"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/keyidentity"
	"superfast.local/node/internal/protocol/quotewire"
)

const (
	Version                   = "0.1.0"
	FormatVersion      uint16 = 1
	QuoteKeyPurpose    uint8  = 1
	QuoteKeySuite      uint16 = 1 // This candidate's independent MinPK/POP namespace.
	QuoteKeyNameBytes         = 165
	SignatureBytes            = 96
	HardMaxReportBytes uint32 = quotewire.MaxBytes
	quoteKeyMagic             = "SFQKEY01"
)

// Limits are local per-report work budgets, never chain or population limits.
// The zero value is invalid; callers can only tighten the 541-byte hard cap.
type Limits struct{ MaxReportBytes uint32 }

func DefaultLimits() Limits { return Limits{MaxReportBytes: HardMaxReportBytes} }

// Error has a stable outer category and may retain a component error. Neither
// the outer nor the retained component error includes caller input bytes.
type Error struct {
	Code  string
	cause error
}

func (e *Error) Error() string { return "quoteproof: " + e.Code }
func (e *Error) Unwrap() error { return e.cause }
func reject(code string, cause error) error {
	return &Error{Code: code, cause: cause}
}

func validLimits(l Limits) bool {
	return l.MaxReportBytes > 0 && l.MaxReportBytes <= HardMaxReportBytes
}

type keyNameField struct {
	schema borsh.Schema
	value  any
}

func keyNameFixed(value []byte) keyNameField {
	return keyNameField{borsh.Schema{Kind: "fixedbytes", Length: uint32(len(value))}, value}
}

func canonicalQuoteKeyID(network keyidentity.NetworkContext, keyVersion uint64, canonical [48]byte) ([32]byte, error) {
	fields := []keyNameField{
		keyNameFixed([]byte(quoteKeyMagic)),
		{borsh.Schema{Kind: "u16"}, FormatVersion},
		{borsh.Schema{Kind: "u8"}, QuoteKeyPurpose},
		{borsh.Schema{Kind: "u16"}, QuoteKeySuite},
		keyNameFixed(network.NetworkID[:]), keyNameFixed(network.ChainIDLE[:]), keyNameFixed(network.GenesisHash[:]),
		{borsh.Schema{Kind: "u64"}, keyVersion},
		keyNameFixed(canonical[:]),
	}
	encoded := make([]byte, 0, QuoteKeyNameBytes)
	for _, field := range fields {
		part, err := borsh.Encode(field.schema, field.value, borsh.DefaultLimits())
		if err != nil {
			return [32]byte{}, reject("KEY_NAME", err)
		}
		encoded = append(encoded, part...)
	}
	if len(encoded) != QuoteKeyNameBytes {
		return [32]byte{}, reject("KEY_NAME", nil)
	}
	return sha256.Sum256(encoded), nil
}

// QuoteKeyID names this canonical PoP-verified key, network and declared key
// version in the separate SFQKEY01 candidate namespace. A name does not assert
// that the network, version, reporter, market or historical key is authorized.
// This is deliberately different from the older keyidentity.BLSKeyID carrier.
func QuoteKeyID(network keyidentity.NetworkContext, keyVersion uint64, key verify.VerifiedKey) ([32]byte, error) {
	canonical, err := key.Bytes()
	if err != nil {
		return [32]byte{}, reject("UNVERIFIED_KEY", err)
	}
	return canonicalQuoteKeyID(network, keyVersion, canonical)
}

type matchState struct {
	report     quotewire.UnverifiedReport
	reportID   [32]byte
	quoteKeyID [32]byte
}

// CryptographicMatch has private immutable state created only by VerifyRaw.
// It asserts only the exact raw-message signature fact and candidate key-name
// relation, never an AcceptedReport, ValidPrice, owner, stake or historical key.
// Its zero value is invalid. Every getter returns a value copy, not state access.
type CryptographicMatch struct{ state *matchState }

func (m CryptographicMatch) Report() (quotewire.UnverifiedReport, error) {
	if m.state == nil {
		return quotewire.UnverifiedReport{}, reject("UNINITIALIZED_MATCH", nil)
	}
	return m.state.report, nil
}

func (m CryptographicMatch) ReportID() ([32]byte, error) {
	if m.state == nil {
		return [32]byte{}, reject("UNINITIALIZED_MATCH", nil)
	}
	return m.state.reportID, nil
}

func (m CryptographicMatch) QuoteKeyID() ([32]byte, error) {
	if m.state == nil {
		return [32]byte{}, reject("UNINITIALIZED_MATCH", nil)
	}
	return m.state.quoteKeyID, nil
}

// VerifyRaw matches a single PoP-verified key against the complete canonical
// SFQUOTE1 raw message using the older isolated standard MinPK POP verifier.
// It never signs ReportID, prehashes the message, adds a second prefix, accepts
// multiple signers or receives an "already verified" boolean or a raw key.
// expectedNetwork and expectedKeyVersion are caller assertions, not anchors of
// chain authority. A cryptographic match leaves all report semantics unverified.
// Calls are independent and safe concurrently if input slices are not mutated
// concurrently during copying. All failures return the zero match.
func VerifyRaw(raw []byte, expectedNetwork keyidentity.NetworkContext, expectedKeyVersion uint64,
	key verify.VerifiedKey, signature []byte, limits Limits) (CryptographicMatch, error) {
	if !validLimits(limits) {
		return CryptographicMatch{}, reject("LIMITS", nil)
	}
	if uint64(len(raw)) > uint64(limits.MaxReportBytes) {
		return CryptographicMatch{}, reject("RESOURCE", nil)
	}
	if len(signature) != SignatureBytes {
		return CryptographicMatch{}, reject("SIGNATURE_LENGTH", nil)
	}
	// After fixed length checks, hold one owned snapshot for decoding, hashing
	// and pairing. Returned facts cannot be changed by later caller mutations.
	message := append([]byte(nil), raw...)
	var canonicalSignature [SignatureBytes]byte
	copy(canonicalSignature[:], signature)
	report, err := quotewire.DecodeReport(message, quotewire.Limits{
		MaxInputBytes: limits.MaxReportBytes, MaxOutputBytes: quotewire.MaxBytes,
	})
	if err != nil {
		return CryptographicMatch{}, reject("REPORT", err)
	}
	if report.Network != expectedNetwork {
		return CryptographicMatch{}, reject("NETWORK", nil)
	}
	if report.ReporterKeyVersion != expectedKeyVersion {
		return CryptographicMatch{}, reject("KEY_VERSION", nil)
	}
	canonicalKey, err := key.Bytes()
	if err != nil {
		return CryptographicMatch{}, reject("UNVERIFIED_KEY", err)
	}
	quoteKeyID, err := canonicalQuoteKeyID(report.Network, report.ReporterKeyVersion, canonicalKey)
	if err != nil {
		return CryptographicMatch{}, err
	}
	if report.ReporterKeyID != quoteKeyID {
		return CryptographicMatch{}, reject("KEY_ID", nil)
	}
	v, err := verify.New(verify.Limits{MaxSigners: 1, MaxMessageBytes: limits.MaxReportBytes})
	if err != nil {
		return CryptographicMatch{}, reject("BACKEND", fmt.Errorf("verifier initialization: %w", err))
	}
	if err := v.FastAggregateVerify([]verify.VerifiedKey{key}, message, canonicalSignature[:]); err != nil {
		return CryptographicMatch{}, reject("SIGNATURE", err)
	}
	return CryptographicMatch{state: &matchState{
		report: report, reportID: sha256.Sum256(message), quoteKeyID: quoteKeyID,
	}}, nil
}
