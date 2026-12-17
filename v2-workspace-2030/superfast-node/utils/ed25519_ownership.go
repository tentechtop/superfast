package utils

import (
	"bytes"
	"crypto/ed25519"

	"filippo.io/edwards25519"
)

// ValidEd25519OwnershipPublicKey is the stricter public-key policy for the new
// node ownership/login declarations. It deliberately does not change legacy
// transaction or consensus signature verification. Standard Ed25519 Verify alone
// does not prove private-key possession when the supplied public key is identity
// or another small-order point.
func ValidEd25519OwnershipPublicKey(public []byte) bool {
	if len(public) != ed25519.PublicKeySize {
		return false
	}
	point, err := new(edwards25519.Point).SetBytes(public)
	if err != nil || !bytes.Equal(point.Bytes(), public) {
		return false
	}
	return new(edwards25519.Point).MultByCofactor(point).Equal(edwards25519.NewIdentityPoint()) != 1
}
