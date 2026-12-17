package utils

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"testing"

	"filippo.io/edwards25519"
)

func TestEd25519OwnershipRejectsIdentityForgeryWithoutChangingLegacyVerify(t *testing.T) {
	identity := make([]byte, ed25519.PublicKeySize)
	identity[0] = 1
	forged := make([]byte, ed25519.SignatureSize)
	forged[0] = 1 // R = identity, S = 0. No private key exists in this fixture.
	message := []byte("superfast.node.deployment.owner.v1\nsynthetic regression only\n")
	if !ed25519.Verify(identity, message, forged) || !Ed25519Verify(identity, message, forged) {
		t.Fatal("regression no longer demonstrates the standard/legacy verifier boundary")
	}
	if ValidEd25519OwnershipPublicKey(identity) {
		t.Fatal("ownership admitted an identity point with keyless valid signatures")
	}
}

func TestEd25519OwnershipRejectsAllEightTorsionPoints(t *testing.T) {
	// Order-eight fixture from filippo.io/edwards25519 v1.2.0 extra_test.go,
	// TestMultByCofactor. Enumerate its subgroup with the maintained library.
	raw, _ := hex.DecodeString("26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85")
	generator, err := new(edwards25519.Point).SetBytes(raw)
	if err != nil {
		t.Fatal(err)
	}
	point := edwards25519.NewIdentityPoint()
	seen := make(map[string]bool)
	for index := 0; index < 8; index++ {
		encoded := point.Bytes()
		if seen[string(encoded)] {
			t.Fatal("torsion fixture did not enumerate eight distinct points")
		}
		seen[string(encoded)] = true
		if ValidEd25519OwnershipPublicKey(encoded) {
			t.Fatalf("small-order ownership key accepted at subgroup element %d", index)
		}
		point.Add(point, generator)
	}
	if point.Equal(edwards25519.NewIdentityPoint()) != 1 {
		t.Fatal("torsion fixture did not close after eight additions")
	}
}

func TestEd25519OwnershipRejectsNonCanonicalMalformedAndAcceptsWalletKeys(t *testing.T) {
	for _, text := range []string{
		"edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f", // y = p, noncanonical zero.
		"eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f", // y = p + 1, noncanonical identity.
		"0100000000000000000000000000000000000000000000000000000000000080", // Negative zero x.
		"efffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f", // Upstream invalid-point fixture.
	} {
		raw, _ := hex.DecodeString(text)
		if ValidEd25519OwnershipPublicKey(raw) {
			t.Fatal("noncanonical or off-curve ownership public key accepted")
		}
	}
	for _, raw := range [][]byte{nil, {}, make([]byte, 31), make([]byte, 33), make([]byte, 64)} {
		if ValidEd25519OwnershipPublicKey(raw) {
			t.Fatal("wrong-length ownership public key accepted")
		}
	}
	for index := 0; index < 128; index++ {
		seed := sha256.Sum256([]byte(fmt.Sprintf("synthetic-ownership-key-%d", index)))
		private := ed25519.NewKeyFromSeed(seed[:])
		public := private.Public().(ed25519.PublicKey)
		if !ValidEd25519OwnershipPublicKey(public) {
			t.Fatal("normal wallet-generated public key rejected")
		}
		message := []byte("synthetic owner declaration")
		if !ed25519.Verify(public, message, ed25519.Sign(private, message)) || bytes.Equal(public, make([]byte, 32)) {
			t.Fatal("wallet fixture is not an ordinary valid Ed25519 key")
		}
	}
}
