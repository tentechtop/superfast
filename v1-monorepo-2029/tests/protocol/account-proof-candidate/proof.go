// Package accountproof verifies one isolated draft native-account envelope.
// It proves only that a recovered public address matches the complete unsigned
// declaration's sender. It has no signing, wallet permission, accepted-transaction
// type, authoritative state, network submission or balance mutation API.
package accountproof

import (
	"errors"

	"github.com/decred/dcrd/dcrec/secp256k1/v4"
	"github.com/decred/dcrd/dcrec/secp256k1/v4/ecdsa"
	"golang.org/x/crypto/sha3"
	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/borsh"
)

const (
	Version                    = "0.1.0"
	FormatVersion       uint16 = 1
	SignatureSuite      uint16 = 1
	HeaderBytes                = 16
	SignatureBytes             = 65
	PublicKeyBytes             = 65
	NativeTransferBytes        = HeaderBytes + accountwire.NativeTransferBytes + SignatureBytes
	CloseAccountBytes          = HeaderBytes + accountwire.CloseAccountBytes + SignatureBytes
	MaxEnvelopeBytes           = NativeTransferBytes
	envelopeDomain             = "SFTXSEN1"
	signingDomain              = "SFTXSIG1"
	txIDDomain                 = "SFTXID01"
)

// Limits are local tool budgets, not production transaction parameters. The
// zero value is invalid; a caller can only tighten the 398-byte hard cap.
type Limits struct{ MaxEnvelopeBytes int }

func DefaultLimits() Limits { return Limits{MaxEnvelopeBytes: MaxEnvelopeBytes} }

// Error has only a fixed refusal code. It never retains the provider's error,
// envelope bytes, recovered public key or caller's account contents.
type Error struct{ Code string }

func (e *Error) Error() string { return "accountproof: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

// Snapshot is a copied public cryptographic fact, not an authorization. Intent
// and all fixed byte arrays are values. Envelope is a fresh independently owned
// slice on each successful Snapshot call, including calls on copied Matches.
type Snapshot struct {
	Envelope      []byte
	Intent        accountwire.UnverifiedIntent
	PublicKey     [PublicKeyBytes]byte
	Signature     [SignatureBytes]byte
	SigningDigest [32]byte
	CandidateTxID [32]byte
}

type matchState struct {
	envelope      []byte
	intent        accountwire.UnverifiedIntent
	publicKey     [PublicKeyBytes]byte
	signature     [SignatureBytes]byte
	signingDigest [32]byte
	candidateTxID [32]byte
}

// Match has private immutable state created only by VerifyEnvelope. Its zero
// value does not represent a match. Copying it cannot mutate or construct state.
type Match struct{ state *matchState }

func (m Match) Snapshot() (Snapshot, bool) {
	if m.state == nil {
		return Snapshot{}, false
	}
	s := m.state
	return Snapshot{
		Envelope: append([]byte(nil), s.envelope...), Intent: s.intent,
		PublicKey: s.publicKey, Signature: s.signature,
		SigningDigest: s.signingDigest, CandidateTxID: s.candidateTxID,
	}, true
}

func intentError(err error) error {
	var failure *accountwire.Error
	if errors.As(err, &failure) {
		return reject("INTENT_" + failure.Code)
	}
	// Fixed primitive schemas and widths cannot fail after accountwire's strict
	// complete-object checks. Fail closed if that component changes in the future.
	return reject("INTENT_LAYOUT")
}

func fixedNumber(kind string, value any) ([]byte, error) {
	b, err := borsh.Encode(borsh.Schema{Kind: kind}, value, borsh.DefaultLimits())
	if err != nil {
		return nil, reject("INTENT_LAYOUT")
	}
	return b, nil
}

// signingDigest is called only after the exact raw declaration has decoded.
// The prefix integers use the shared Borsh primitive entry point.
func signingDigest(raw []byte) ([32]byte, error) {
	version, err := fixedNumber("u16", FormatVersion)
	if err != nil {
		return [32]byte{}, err
	}
	suite, err := fixedNumber("u16", SignatureSuite)
	if err != nil {
		return [32]byte{}, err
	}
	length, err := fixedNumber("u32", uint32(len(raw)))
	if err != nil {
		return [32]byte{}, err
	}
	h := sha3.NewLegacyKeccak256()
	h.Write([]byte(signingDomain))
	h.Write(version)
	h.Write(suite)
	h.Write(length)
	h.Write(raw)
	var digest [32]byte
	h.Sum(digest[:0])
	return digest, nil
}

// SigningDigest computes only the public candidate signing input. It strictly
// decodes one full old accountwire declaration before hashing. It has no private
// key or signing permission and returns a whole zero digest on every failure.
// Input slices must not be mutated concurrently with this call.
func SigningDigest(raw []byte) ([32]byte, error) {
	if len(raw) > accountwire.MaxBytes {
		return [32]byte{}, reject("INTENT_LIMIT_INPUT")
	}
	message := append([]byte(nil), raw...)
	if _, err := accountwire.DecodeIntent(message, accountwire.DefaultLimits()); err != nil {
		return [32]byte{}, intentError(err)
	}
	return signingDigest(message)
}

func readU16(b []byte) (uint16, error) {
	v, err := borsh.Decode(borsh.Schema{Kind: "u16"}, b, borsh.DefaultLimits())
	if err != nil {
		return 0, reject("INTENT_LAYOUT")
	}
	return v.(uint16), nil
}

func readU32(b []byte) (uint32, error) {
	v, err := borsh.Decode(borsh.Schema{Kind: "u32"}, b, borsh.DefaultLimits())
	if err != nil {
		return 0, reject("INTENT_LAYOUT")
	}
	return v.(uint32), nil
}

func keccak(parts ...[]byte) [32]byte {
	h := sha3.NewLegacyKeccak256()
	for _, part := range parts {
		h.Write(part)
	}
	var digest [32]byte
	h.Sum(digest[:0])
	return digest
}

// VerifyEnvelope validates a complete bounded envelope before public recovery.
// Refusal order is limits, fixed header, declared/full widths, strict old raw,
// r range, s range, low-s, parity, recovery, then sender. No partial match leaks
// on failure. There is no DER, compact-header, Ethereum-v, EIP-712 or JSON fallback.
// Calls are independent and can run concurrently if input slices are not mutated
// concurrently while the initial owned snapshot is copied.
func VerifyEnvelope(envelope []byte, limits Limits) (Match, error) {
	if limits.MaxEnvelopeBytes <= 0 || limits.MaxEnvelopeBytes > MaxEnvelopeBytes {
		return Match{}, reject("LIMIT_CONFIG")
	}
	if len(envelope) > limits.MaxEnvelopeBytes {
		return Match{}, reject("LIMIT_INPUT")
	}
	if len(envelope) < HeaderBytes {
		return Match{}, reject("TRUNCATED")
	}
	if string(envelope[:8]) != envelopeDomain {
		return Match{}, reject("DOMAIN")
	}
	version, err := readU16(envelope[8:10])
	if err != nil {
		return Match{}, err
	}
	if version != FormatVersion {
		return Match{}, reject("VERSION")
	}
	suite, err := readU16(envelope[10:12])
	if err != nil {
		return Match{}, err
	}
	if suite != SignatureSuite {
		return Match{}, reject("SUITE")
	}
	rawLength, err := readU32(envelope[12:16])
	if err != nil {
		return Match{}, err
	}
	if rawLength != accountwire.NativeTransferBytes && rawLength != accountwire.CloseAccountBytes {
		return Match{}, reject("RAW_LENGTH")
	}
	completeLength := HeaderBytes + int(rawLength) + SignatureBytes
	if len(envelope) < completeLength {
		return Match{}, reject("TRUNCATED")
	}
	if len(envelope) > completeLength {
		return Match{}, reject("TRAILING")
	}
	// Budgets and exact widths precede allocation, raw parsing and cryptography.
	// One owned envelope supplies the intent, signature, digest and candidate ID.
	message := append([]byte(nil), envelope...)
	rawEnd := HeaderBytes + int(rawLength)
	raw := message[HeaderBytes:rawEnd]
	intent, err := accountwire.DecodeIntent(raw, accountwire.DefaultLimits())
	if err != nil {
		return Match{}, intentError(err)
	}
	var signature [SignatureBytes]byte
	copy(signature[:], message[rawEnd:])
	var r, s secp256k1.ModNScalar
	if overflow := r.SetByteSlice(signature[:32]); overflow || r.IsZero() {
		return Match{}, reject("R_RANGE")
	}
	if overflow := s.SetByteSlice(signature[32:64]); overflow || s.IsZero() {
		return Match{}, reject("S_RANGE")
	}
	if s.IsOverHalfOrder() {
		return Match{}, reject("HIGH_S")
	}
	if signature[64] > 1 {
		return Match{}, reject("RECOVERY_ID")
	}
	digest, err := signingDigest(raw)
	if err != nil {
		return Match{}, err
	}
	// Decred's compact header is internal adaptation only: 27 + parity means
	// uncompressed recovery with x=r. No compression or x-overflow bit is accepted.
	var compact [SignatureBytes]byte
	compact[0] = 27 + signature[64]
	copy(compact[1:33], signature[:32])
	copy(compact[33:], signature[32:64])
	publicKey, compressed, err := ecdsa.RecoverCompact(compact[:], digest[:])
	if err != nil || compressed || publicKey == nil {
		return Match{}, reject("RECOVERY")
	}
	if !ecdsa.NewSignature(&r, &s).Verify(digest[:], publicKey) {
		return Match{}, reject("RECOVERY")
	}
	publicBytes := publicKey.SerializeUncompressed()
	if len(publicBytes) != PublicKeyBytes || publicBytes[0] != 4 {
		return Match{}, reject("RECOVERY")
	}
	addressDigest := keccak(publicBytes[1:])
	var address [20]byte
	copy(address[:], addressDigest[12:])
	if address != intent.Sender {
		return Match{}, reject("SIGNER_MISMATCH")
	}
	var canonicalPublic [PublicKeyBytes]byte
	copy(canonicalPublic[:], publicBytes)
	return Match{state: &matchState{
		envelope: message, intent: intent, publicKey: canonicalPublic,
		signature: signature, signingDigest: digest,
		candidateTxID: keccak([]byte(txIDDomain), message),
	}}, nil
}
