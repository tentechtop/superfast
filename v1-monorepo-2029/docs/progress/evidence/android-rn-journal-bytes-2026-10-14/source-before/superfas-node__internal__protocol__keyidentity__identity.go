// Package keyidentity implements isolated draft key-name and declaration bytes.
// It does not establish stake, registration, activation, or historical authority.
package keyidentity

import (
	"crypto/ed25519"
	"crypto/sha256"
	"fmt"

	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/contextwire"
)

const Version = "0.1.0"
const FormatVersion uint16 = 1
const magic = "SFKEYI01"
const (
	NodePurpose            uint8  = 1
	BLSPurpose             uint8  = 2
	DeclarationPurpose     uint8  = 3
	NodeSuite              uint16 = 1 // Ed25519 public-key carrier.
	BLSSuite               uint16 = 2 // MinPK/POP compressed G1 public-key carrier.
	DeclarationSuite       uint16 = 3 // Pure Ed25519 declaration with a BLS carrier.
	NodeBytes                     = 141
	BLSBytes                      = 157
	DeclarationBytes              = 237
	SignedDeclarationBytes        = 301
	MaxBytes                      = SignedDeclarationBytes
)

// NetworkContext names a network using explicit opaque identifiers. ChainIDLE
// is a full unsigned 256-bit integer, exactly 32 little-endian bytes.
type NetworkContext struct {
	NetworkID   [32]byte
	ChainIDLE   [32]byte
	GenesisHash [32]byte
}

func NetworkFromContext(c contextwire.Context) NetworkContext {
	return NetworkContext{c.NetworkID, c.ChainIDLE, c.GenesisHash}
}

type NodeKey struct {
	Version   uint16
	Network   NetworkContext
	PublicKey [32]byte
}

type BLSKey struct {
	Version   uint16
	Network   NetworkContext
	PublicKey [48]byte
}

// UnverifiedDeclaration is a signed statement candidate, not a registration.
// DeclarerPublicKey is an independent node Ed25519 identity, not a wallet key
// or an authenticated owner of ValidatorID. Nonce and ActivationHeight are
// declared numbers only: this package has no authoritative state to check them.
type UnverifiedDeclaration struct {
	Version           uint16
	Network           NetworkContext
	ValidatorID       [32]byte
	DeclarerPublicKey [32]byte
	BLSPublicKey      [48]byte
	Nonce             uint64
	ActivationHeight  uint64
}

type UnverifiedSignedDeclaration struct {
	Declaration UnverifiedDeclaration
	Signature   [64]byte
}

// Limits are fixed-object component budgets, not protocol population limits.
// The zero value is invalid; callers can only tighten the defaults.
type Limits struct {
	MaxInputBytes  uint32
	MaxOutputBytes uint32
}

func DefaultLimits() Limits { return Limits{MaxBytes, MaxBytes} }

type Error struct{ Code string }

func (e *Error) Error() string { return "keyidentity: " + e.Code }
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
func networkFields(n NetworkContext) []field {
	return []field{fixed(n.NetworkID[:]), fixed(n.ChainIDLE[:]), fixed(n.GenesisHash[:])}
}

func encode(version uint16, purpose uint8, suite uint16, size int, fields []field, l Limits) ([]byte, error) {
	if err := validateLimits(l); err != nil {
		return nil, err
	}
	if uint32(size) > l.MaxOutputBytes {
		return nil, reject("LIMIT_OUTPUT")
	}
	if version != FormatVersion {
		return nil, reject("VERSION")
	}
	all := []field{fixed([]byte(magic)), {borsh.Schema{Kind: "u16"}, version}, {borsh.Schema{Kind: "u8"}, purpose}, {borsh.Schema{Kind: "u16"}, suite}}
	all = append(all, fields...)
	out := make([]byte, 0, size)
	for _, f := range all {
		b, err := borsh.Encode(f.schema, f.value, borsh.DefaultLimits())
		if err != nil {
			return nil, fmt.Errorf("keyidentity primitive: %w", err)
		}
		out = append(out, b...)
	}
	if len(out) != size {
		return nil, reject("LAYOUT")
	}
	return out, nil
}

func EncodeNodeKey(k NodeKey, l Limits) ([]byte, error) {
	return encode(k.Version, NodePurpose, NodeSuite, NodeBytes, append(networkFields(k.Network), fixed(k.PublicKey[:])), l)
}
func EncodeBLSKey(k BLSKey, l Limits) ([]byte, error) {
	return encode(k.Version, BLSPurpose, BLSSuite, BLSBytes, append(networkFields(k.Network), fixed(k.PublicKey[:])), l)
}
func EncodeDeclaration(d UnverifiedDeclaration, l Limits) ([]byte, error) {
	fields := append(networkFields(d.Network), fixed(d.ValidatorID[:]), fixed(d.DeclarerPublicKey[:]), fixed(d.BLSPublicKey[:]), number(d.Nonce), number(d.ActivationHeight))
	return encode(d.Version, DeclarationPurpose, DeclarationSuite, DeclarationBytes, fields, l)
}
func EncodeSignedDeclaration(d UnverifiedSignedDeclaration, l Limits) ([]byte, error) {
	if err := validateLimits(l); err != nil {
		return nil, err
	}
	if l.MaxOutputBytes < SignedDeclarationBytes {
		return nil, reject("LIMIT_OUTPUT")
	}
	b, err := EncodeDeclaration(d.Declaration, l)
	if err != nil {
		return nil, err
	}
	out := make([]byte, SignedDeclarationBytes)
	copy(out, b)
	copy(out[DeclarationBytes:], d.Signature[:])
	return out, nil
}

// Fingerprints identify the exact carrier bytes in a network and purpose.
// They do not validate a curve point, PoP, ownership, or any historical record.
func NodeFingerprint(k NodeKey, l Limits) ([32]byte, error) {
	b, err := EncodeNodeKey(k, l)
	if err != nil {
		return [32]byte{}, err
	}
	return sha256.Sum256(b), nil
}
func BLSKeyID(k BLSKey, l Limits) ([32]byte, error) {
	b, err := EncodeBLSKey(k, l)
	if err != nil {
		return [32]byte{}, err
	}
	return sha256.Sum256(b), nil
}

func header(b []byte, purpose uint8, suite uint16, size int, l Limits) error {
	if err := validateLimits(l); err != nil {
		return err
	}
	if uint64(len(b)) > uint64(l.MaxInputBytes) {
		return reject("LIMIT_INPUT")
	}
	if len(b) < 13 {
		return reject("TRUNCATED")
	}
	if string(b[:8]) != magic {
		return reject("DOMAIN")
	}
	v, err := borsh.Decode(borsh.Schema{Kind: "u16"}, b[8:10], borsh.DefaultLimits())
	if err != nil {
		return err
	}
	if v.(uint16) != FormatVersion {
		return reject("VERSION")
	}
	if b[10] != purpose {
		return reject("PURPOSE")
	}
	v, err = borsh.Decode(borsh.Schema{Kind: "u16"}, b[11:13], borsh.DefaultLimits())
	if err != nil {
		return err
	}
	if v.(uint16) != suite {
		return reject("SUITE")
	}
	if len(b) < size {
		return reject("TRUNCATED")
	}
	if len(b) > size {
		return reject("TRAILING")
	}
	return nil
}

// All field reads occur after the fixed complete width has been checked.
type reader struct {
	b      []byte
	offset int
}

func (r *reader) fixed(dest []byte) error {
	v, err := borsh.Decode(borsh.Schema{Kind: "fixedbytes", Length: uint32(len(dest))}, r.b[r.offset:r.offset+len(dest)], borsh.DefaultLimits())
	if err != nil {
		return err
	}
	copy(dest, v.([]byte))
	r.offset += len(dest)
	return nil
}
func (r *reader) number() (uint64, error) {
	v, err := borsh.Decode(borsh.Schema{Kind: "u64"}, r.b[r.offset:r.offset+8], borsh.DefaultLimits())
	if err != nil {
		return 0, err
	}
	r.offset += 8
	return v.(uint64), nil
}
func (r *reader) network() (NetworkContext, error) {
	var n NetworkContext
	for _, p := range []*[32]byte{&n.NetworkID, &n.ChainIDLE, &n.GenesisHash} {
		if err := r.fixed(p[:]); err != nil {
			return NetworkContext{}, err
		}
	}
	return n, nil
}
func DecodeNodeKey(b []byte, l Limits) (NodeKey, error) {
	if err := header(b, NodePurpose, NodeSuite, NodeBytes, l); err != nil {
		return NodeKey{}, err
	}
	r := reader{b, 13}
	n, err := r.network()
	if err != nil {
		return NodeKey{}, err
	}
	k := NodeKey{Version: FormatVersion, Network: n}
	if err := r.fixed(k.PublicKey[:]); err != nil {
		return NodeKey{}, err
	}
	return k, nil
}
func DecodeBLSKey(b []byte, l Limits) (BLSKey, error) {
	if err := header(b, BLSPurpose, BLSSuite, BLSBytes, l); err != nil {
		return BLSKey{}, err
	}
	r := reader{b, 13}
	n, err := r.network()
	if err != nil {
		return BLSKey{}, err
	}
	k := BLSKey{Version: FormatVersion, Network: n}
	if err := r.fixed(k.PublicKey[:]); err != nil {
		return BLSKey{}, err
	}
	return k, nil
}
func readDeclaration(b []byte) (UnverifiedDeclaration, error) {
	r := reader{b, 13}
	n, err := r.network()
	if err != nil {
		return UnverifiedDeclaration{}, err
	}
	d := UnverifiedDeclaration{Version: FormatVersion, Network: n}
	for _, dest := range [][]byte{d.ValidatorID[:], d.DeclarerPublicKey[:], d.BLSPublicKey[:]} {
		if err := r.fixed(dest); err != nil {
			return UnverifiedDeclaration{}, err
		}
	}
	d.Nonce, err = r.number()
	if err != nil {
		return UnverifiedDeclaration{}, err
	}
	d.ActivationHeight, err = r.number()
	if err != nil {
		return UnverifiedDeclaration{}, err
	}
	return d, nil
}
func DecodeDeclaration(b []byte, l Limits) (UnverifiedDeclaration, error) {
	if err := header(b, DeclarationPurpose, DeclarationSuite, DeclarationBytes, l); err != nil {
		return UnverifiedDeclaration{}, err
	}
	return readDeclaration(b)
}
func DecodeSignedDeclaration(b []byte, l Limits) (UnverifiedSignedDeclaration, error) {
	if err := header(b, DeclarationPurpose, DeclarationSuite, SignedDeclarationBytes, l); err != nil {
		return UnverifiedSignedDeclaration{}, err
	}
	d, err := readDeclaration(b[:DeclarationBytes])
	if err != nil {
		return UnverifiedSignedDeclaration{}, err
	}
	out := UnverifiedSignedDeclaration{Declaration: d}
	copy(out.Signature[:], b[DeclarationBytes:])
	return out, nil
}

// VerifyDeclarationSignature proves only that this precise declaration satisfies
// the draft strict public-point profile and pure Ed25519 signature equation.
// A nil error is never a stake/PoP/nonce/activation/registration approval.
// The caller-supplied expected network is an assumption, not a trust anchor.
func VerifyDeclarationSignature(d UnverifiedSignedDeclaration, expected NetworkContext, l Limits) error {
	b, err := EncodeDeclaration(d.Declaration, l)
	if err != nil {
		return err
	}
	if d.Declaration.Network != expected {
		return reject("CONTEXT")
	}
	if err := strictEdPoint(d.Declaration.DeclarerPublicKey[:], false); err != nil {
		return reject("DECLARER_POINT")
	}
	if err := strictEdPoint(d.Signature[:32], true); err != nil {
		return reject("SIGNATURE_POINT")
	}
	if littleInteger(d.Signature[32:]).Cmp(edOrder()) >= 0 {
		return reject("SIGNATURE_SCALAR")
	}
	if !ed25519.Verify(ed25519.PublicKey(d.Declaration.DeclarerPublicKey[:]), b, d.Signature[:]) {
		return reject("SIGNATURE")
	}
	return nil
}
