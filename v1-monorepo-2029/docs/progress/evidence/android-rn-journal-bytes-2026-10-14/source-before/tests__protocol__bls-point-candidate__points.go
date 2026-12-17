// Package pointcandidate is an isolated offline strict compressed-point parser.
// Accepted points are not verified signatures, PoPs, registered keys or QCs.
package pointcandidate

import (
	"bytes"

	bls "github.com/consensys/gnark-crypto/ecc/bls12-381"
)

const Version = "0.1.0"

type Error struct{ Code string }

func (e *Error) Error() string { return "pointcandidate: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

func header(input []byte, size int) error {
	if len(input) != size {
		return reject("LENGTH")
	}
	// Require a compressed, non-identity carrier. No uncompressed fallback.
	if input[0]&0x80 == 0 {
		return reject("FLAGS")
	}
	if input[0]&0x40 != 0 {
		return reject("INFINITY")
	}
	return nil
}

func ParsePublicKey(input []byte) ([48]byte, error) {
	if err := header(input, 48); err != nil {
		return [48]byte{}, err
	}
	var p bls.G1Affine
	consumed, err := p.SetBytes(input) // Default subgroup checks remain enabled.
	if err != nil || consumed != len(input) || !p.IsOnCurve() || !p.IsInSubGroup() {
		return [48]byte{}, reject("POINT")
	}
	if p.IsInfinity() {
		return [48]byte{}, reject("INFINITY")
	}
	out := p.Bytes()
	if !bytes.Equal(out[:], input) {
		return [48]byte{}, reject("CANONICAL")
	}
	return out, nil
}

// ParseSignature only validates a G2 carrier, not the signed message or proof.
func ParseSignature(input []byte) ([96]byte, error) {
	if err := header(input, 96); err != nil {
		return [96]byte{}, err
	}
	var p bls.G2Affine
	consumed, err := p.SetBytes(input)
	if err != nil || consumed != len(input) || !p.IsOnCurve() || !p.IsInSubGroup() {
		return [96]byte{}, reject("POINT")
	}
	if p.IsInfinity() {
		return [96]byte{}, reject("INFINITY")
	}
	out := p.Bytes()
	if !bytes.Equal(out[:], input) {
		return [96]byte{}, reject("CANONICAL")
	}
	return out, nil
}
