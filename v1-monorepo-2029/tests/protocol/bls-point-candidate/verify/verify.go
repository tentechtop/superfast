// Package verify is an isolated BLS12-381 MinPK proof-of-possession candidate.
// It authenticates cryptographic statements, not registration, stake, QCs or
// chain finality. It has no signing or key-generation API.
package verify

import (
	pointcandidate "superfast.local/bls-point-candidate"

	bls "github.com/consensys/gnark-crypto/ecc/bls12-381"
)

const (
	Version = "0.1.0"

	// These are local verification work budgets, not protocol validator limits.
	HardMaxSigners      uint32 = 16384
	HardMaxMessageBytes uint32 = 65536

	// Exact standard POP-suite ASCII bytes, with no trailing NUL or newline.
	signatureDST = "BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
	proofDST     = "BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_"
)

// Limits bound work performed by this offline candidate. All fields must be
// positive and at most their hard limits; callers can only tighten them.
type Limits struct {
	MaxSigners      uint32
	MaxMessageBytes uint32
}

func DefaultLimits() Limits {
	return Limits{MaxSigners: HardMaxSigners, MaxMessageBytes: HardMaxMessageBytes}
}

// Error reports a stable failure category without including input bytes.
type Error struct {
	Code  string
	cause error
}

func (e *Error) Error() string              { return "blsverify: " + e.Code }
func (e *Error) Unwrap() error              { return e.cause }
func reject(code string, cause error) error { return &Error{Code: code, cause: cause} }

func validLimits(l Limits) bool {
	return l.MaxSigners > 0 && l.MaxSigners <= HardMaxSigners &&
		l.MaxMessageBytes > 0 && l.MaxMessageBytes <= HardMaxMessageBytes
}

// Verifier has immutable copied limits and is safe for concurrent read-only
// calls. Callers must not concurrently mutate their input slices.
type Verifier struct{ limits Limits }

func New(limits Limits) (*Verifier, error) {
	if !validLimits(limits) {
		return nil, reject("LIMITS", nil)
	}
	return &Verifier{limits: limits}, nil
}

func (v *Verifier) initialized() bool { return v != nil && validLimits(v.limits) }

type verifiedState struct {
	canonical [48]byte
	point     bls.G1Affine
}

// VerifiedKey can only be created successfully by VerifyPoP. Its state is
// private, copied and immutable; a zero value is unverified and rejected.
// It asserts the standard PoP fact for this exact suite and canonical key only.
// It does not assert a network identity, owner, registration or historical stake.
type VerifiedKey struct{ state *verifiedState }

// Bytes returns a copy of the canonical public key, never mutable internal state.
func (k VerifiedKey) Bytes() ([48]byte, error) {
	if k.state == nil {
		return [48]byte{}, reject("UNVERIFIED_KEY", nil)
	}
	return k.state.canonical, nil
}

// VerifyPoP verifies a proof over the canonical 48-byte public key using the
// fixed standard proof DST. No caller-provided "already verified" flag exists.
func (v *Verifier) VerifyPoP(publicKey, proof []byte) (VerifiedKey, error) {
	if !v.initialized() {
		return VerifiedKey{}, reject("UNINITIALIZED", nil)
	}
	canonical, err := pointcandidate.ParsePublicKey(publicKey)
	if err != nil {
		return VerifiedKey{}, reject("PUBLIC_KEY", err)
	}
	canonicalProof, err := pointcandidate.ParseSignature(proof)
	if err != nil {
		return VerifiedKey{}, reject("PROOF", err)
	}
	var keyPoint bls.G1Affine
	var proofPoint bls.G2Affine
	if n, err := keyPoint.SetBytes(canonical[:]); err != nil || n != len(canonical) {
		return VerifiedKey{}, reject("BACKEND", err)
	}
	if n, err := proofPoint.SetBytes(canonicalProof[:]); err != nil || n != len(canonicalProof) {
		return VerifiedKey{}, reject("BACKEND", err)
	}
	accepted, err := verifyPair(keyPoint, proofPoint, canonical[:], proofDST)
	if err != nil {
		return VerifiedKey{}, err
	}
	if !accepted {
		return VerifiedKey{}, reject("POP", nil)
	}
	return VerifiedKey{state: &verifiedState{canonical: canonical, point: keyPoint}}, nil
}

// FastAggregateVerify requires a nonempty set of distinct PoP-verified keys and
// a single exact raw message shared by all signers. It never prehashes or adds a
// local network prefix. STATUS messages with differing contents do not qualify.
func (v *Verifier) FastAggregateVerify(keys []VerifiedKey, message, signature []byte) error {
	if !v.initialized() {
		return reject("UNINITIALIZED", nil)
	}
	// Check lengths before any proportional allocation, point work or hashing.
	if len(keys) == 0 {
		return reject("EMPTY_SIGNERS", nil)
	}
	if uint64(len(keys)) > uint64(v.limits.MaxSigners) ||
		uint64(len(message)) > uint64(v.limits.MaxMessageBytes) {
		return reject("RESOURCE", nil)
	}
	seen := make(map[[48]byte]struct{}, len(keys))
	var aggregateJac bls.G1Jac
	for _, key := range keys {
		if key.state == nil {
			return reject("UNVERIFIED_KEY", nil)
		}
		if _, duplicate := seen[key.state.canonical]; duplicate {
			return reject("DUPLICATE_KEY", nil)
		}
		seen[key.state.canonical] = struct{}{}
		aggregateJac.AddMixed(&key.state.point)
	}
	var aggregate bls.G1Affine
	aggregate.FromJacobian(&aggregateJac)
	if aggregate.IsInfinity() {
		return reject("AGGREGATE_IDENTITY", nil)
	}
	// Each summand is already a verified subgroup key; retain explicit checks
	// at the pairing boundary because the backend does not perform them.
	if !aggregate.IsOnCurve() || !aggregate.IsInSubGroup() {
		return reject("BACKEND", nil)
	}
	canonicalSignature, err := pointcandidate.ParseSignature(signature)
	if err != nil {
		return reject("SIGNATURE", err)
	}
	var signaturePoint bls.G2Affine
	if n, err := signaturePoint.SetBytes(canonicalSignature[:]); err != nil || n != len(canonicalSignature) {
		return reject("BACKEND", err)
	}
	accepted, err := verifyPair(aggregate, signaturePoint, message, signatureDST)
	if err != nil {
		return err
	}
	if !accepted {
		return reject("VERIFY", nil)
	}
	return nil
}

func verifyPair(key bls.G1Affine, signature bls.G2Affine, message []byte, dst string) (bool, error) {
	if key.IsInfinity() || !key.IsOnCurve() || !key.IsInSubGroup() ||
		signature.IsInfinity() || !signature.IsOnCurve() || !signature.IsInSubGroup() {
		return false, reject("BACKEND", nil)
	}
	hashed, err := bls.HashToG2(message, []byte(dst))
	if err != nil {
		return false, reject("HASH", err)
	}
	if hashed.IsInfinity() || !hashed.IsOnCurve() || !hashed.IsInSubGroup() {
		return false, reject("HASH", nil)
	}
	_, _, generator, _ := bls.Generators()
	var negativeGenerator bls.G1Affine
	negativeGenerator.Neg(&generator)
	accepted, err := bls.PairingCheck(
		[]bls.G1Affine{key, negativeGenerator}, []bls.G2Affine{hashed, signature},
	)
	if err != nil {
		return false, reject("BACKEND", err)
	}
	return accepted, nil
}
