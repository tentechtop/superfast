package keyidentity

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"os"
	"reflect"
	"strconv"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/contextwire"
)

type fixture struct {
	Vectors []struct {
		Name, Kind, WireHex, SHA256Hex, SignatureHex, SignedWireHex string
		Fields                                                      map[string]string
		SignatureValid                                              bool
	}
	PointVectors []struct {
		Name, EncodedHex     string
		AllowIdentity, Valid bool
	}
}

func contextwireForTest(n NetworkContext) contextwire.Context {
	return contextwire.Context{NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash, Height: math.MaxUint64, RulesDigest: [32]byte{1}, SetDigest: [32]byte{2}, ParentHash: [32]byte{3}}
}
func fixtures(t *testing.T) fixture {
	t.Helper()
	p := os.Getenv("SUPERFAST_KEYIDENTITY_VECTORS")
	if p == "" {
		p = "../../../../tests/vectors/encoding/key-identity-v0.1.json"
	}
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	var f fixture
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	if len(f.Vectors) != 15 || len(f.PointVectors) != 10 {
		t.Fatal("fixed fixture coverage changed")
	}
	return f
}
func raw(t *testing.T, s string) []byte {
	t.Helper()
	b, err := hex.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func fill(t *testing.T, dest []byte, s string) {
	t.Helper()
	b := raw(t, s)
	if len(b) != len(dest) {
		t.Fatal("fixture width")
	}
	copy(dest, b)
}
func network(t *testing.T, f map[string]string) NetworkContext {
	t.Helper()
	var n NetworkContext
	fill(t, n.NetworkID[:], f["networkIDHex"])
	fill(t, n.ChainIDLE[:], f["chainIDLEHex"])
	fill(t, n.GenesisHash[:], f["genesisHashHex"])
	return n
}
func declaration(t *testing.T, f map[string]string) UnverifiedDeclaration {
	t.Helper()
	d := UnverifiedDeclaration{Version: FormatVersion, Network: network(t, f)}
	fill(t, d.ValidatorID[:], f["validatorIDHex"])
	fill(t, d.DeclarerPublicKey[:], f["declarerPublicKeyHex"])
	fill(t, d.BLSPublicKey[:], f["blsPublicKeyHex"])
	var err error
	d.Nonce, err = strconv.ParseUint(f["nonce"], 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	d.ActivationHeight, err = strconv.ParseUint(f["activationHeight"], 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	return d
}
func signedFixture(t *testing.T) UnverifiedSignedDeclaration {
	t.Helper()
	for _, v := range fixtures(t).Vectors {
		if v.Name == "declaration-distinct" {
			d := UnverifiedSignedDeclaration{Declaration: declaration(t, v.Fields)}
			fill(t, d.Signature[:], v.SignatureHex)
			return d
		}
	}
	t.Fatal("missing declaration")
	return UnverifiedSignedDeclaration{}
}
func expectCode(t *testing.T, err error, code string) {
	t.Helper()
	var e *Error
	if !errors.As(err, &e) || e.Code != code {
		t.Fatalf("want %s got %v", code, err)
	}
}

func TestIndependentFixedVectors(t *testing.T) {
	l := DefaultLimits()
	for _, v := range fixtures(t).Vectors {
		t.Run(v.Name, func(t *testing.T) {
			want := raw(t, v.WireHex)
			switch v.Kind {
			case "node":
				k := NodeKey{Version: FormatVersion, Network: network(t, v.Fields)}
				fill(t, k.PublicKey[:], v.Fields["publicKeyHex"])
				b, err := EncodeNodeKey(k, l)
				if err != nil || !bytes.Equal(b, want) {
					t.Fatalf("node bytes: %v", err)
				}
				out, err := DecodeNodeKey(want, l)
				if err != nil || out != k {
					t.Fatalf("node decode: %v", err)
				}
				id, err := NodeFingerprint(k, l)
				if err != nil || !bytes.Equal(id[:], raw(t, v.SHA256Hex)) {
					t.Fatalf("node fingerprint: %v", err)
				}
			case "bls":
				k := BLSKey{Version: FormatVersion, Network: network(t, v.Fields)}
				fill(t, k.PublicKey[:], v.Fields["publicKeyHex"])
				b, err := EncodeBLSKey(k, l)
				if err != nil || !bytes.Equal(b, want) {
					t.Fatalf("bls bytes: %v", err)
				}
				out, err := DecodeBLSKey(want, l)
				if err != nil || out != k {
					t.Fatalf("bls decode: %v", err)
				}
				id, err := BLSKeyID(k, l)
				if err != nil || !bytes.Equal(id[:], raw(t, v.SHA256Hex)) {
					t.Fatalf("bls keyID: %v", err)
				}
			case "declaration":
				d := declaration(t, v.Fields)
				b, err := EncodeDeclaration(d, l)
				if err != nil || !bytes.Equal(b, want) {
					t.Fatalf("declaration bytes: %v", err)
				}
				out, err := DecodeDeclaration(want, l)
				if err != nil || out != d {
					t.Fatalf("declaration decode: %v", err)
				}
				s := UnverifiedSignedDeclaration{Declaration: d}
				fill(t, s.Signature[:], v.SignatureHex)
				b, err = EncodeSignedDeclaration(s, l)
				if err != nil || !bytes.Equal(b, raw(t, v.SignedWireHex)) {
					t.Fatalf("signed bytes: %v", err)
				}
				so, err := DecodeSignedDeclaration(b, l)
				if err != nil || so != s {
					t.Fatalf("signed decode: %v", err)
				}
				err = VerifyDeclarationSignature(s, d.Network, l)
				if (err == nil) != v.SignatureValid {
					t.Fatalf("signature expected %v got %v", v.SignatureValid, err)
				}
			default:
				t.Fatal("unknown fixture kind")
			}
		})
	}
}

func TestStrictFixedWidthAndHeaders(t *testing.T) {
	l := DefaultLimits()
	signed := signedFixture(t)
	d, _ := EncodeDeclaration(signed.Declaration, l)
	s, _ := EncodeSignedDeclaration(signed, l)
	n, _ := EncodeNodeKey(NodeKey{Version: 1}, l)
	b, _ := EncodeBLSKey(BLSKey{Version: 1}, l)
	cases := []struct {
		name   string
		bytes  []byte
		decode func([]byte) (any, error)
	}{
		{"node", n, func(x []byte) (any, error) { return DecodeNodeKey(x, l) }},
		{"bls", b, func(x []byte) (any, error) { return DecodeBLSKey(x, l) }},
		{"declaration", d, func(x []byte) (any, error) { return DecodeDeclaration(x, l) }},
		{"signed", s, func(x []byte) (any, error) { return DecodeSignedDeclaration(x, l) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			for length := 0; length < len(c.bytes); length++ {
				out, err := c.decode(c.bytes[:length])
				if err == nil || !reflect.ValueOf(out).IsZero() {
					t.Fatalf("short prefix %d accepted/partial", length)
				}
			}
			for _, m := range []struct {
				offset int
				code   string
			}{{0, "DOMAIN"}, {8, "VERSION"}, {10, "PURPOSE"}, {11, "SUITE"}, {12, "SUITE"}} {
				bad := append([]byte(nil), c.bytes...)
				bad[m.offset] ^= 128
				out, err := c.decode(bad)
				expectCode(t, err, m.code)
				if !reflect.ValueOf(out).IsZero() {
					t.Fatal("header returned partial")
				}
			}
			_, err := c.decode(append(append([]byte(nil), c.bytes...), 0))
			if len(c.bytes) == MaxBytes {
				expectCode(t, err, "LIMIT_INPUT")
			} else {
				expectCode(t, err, "TRAILING")
			}
		})
	}
	_, err := DecodeNodeKey(b, l)
	expectCode(t, err, "PURPOSE")
	_, err = DecodeDeclaration(s, l)
	expectCode(t, err, "TRAILING")
	_, err = DecodeSignedDeclaration(d, l)
	expectCode(t, err, "TRUNCATED")
}

func TestEveryDeclarationFieldBindsSignature(t *testing.T) {
	original := signedFixture(t)
	mutations := []struct {
		name   string
		mutate func(*UnverifiedDeclaration)
	}{
		{"network", func(d *UnverifiedDeclaration) { d.Network.NetworkID[31] ^= 128 }},
		{"chain-high-bit", func(d *UnverifiedDeclaration) { d.Network.ChainIDLE[31] ^= 128 }},
		{"genesis", func(d *UnverifiedDeclaration) { d.Network.GenesisHash[0] ^= 1 }},
		{"validator", func(d *UnverifiedDeclaration) { d.ValidatorID[0] ^= 1 }},
		{"declarer", func(d *UnverifiedDeclaration) { d.DeclarerPublicKey[0] ^= 1 }},
		{"bls", func(d *UnverifiedDeclaration) { d.BLSPublicKey[47] ^= 1 }},
		{"nonce-high-bit", func(d *UnverifiedDeclaration) { d.Nonce ^= uint64(1) << 63 }},
		{"activation-high-bit", func(d *UnverifiedDeclaration) { d.ActivationHeight ^= uint64(1) << 63 }},
	}
	for _, m := range mutations {
		t.Run(m.name, func(t *testing.T) {
			d := original
			m.mutate(&d.Declaration)
			// Even when supplied expected network is changed to match the claim,
			// the old signature must fail against the actual new declaration.
			if err := VerifyDeclarationSignature(d, d.Declaration.Network, DefaultLimits()); err == nil {
				t.Fatal("field change retained signature")
			}
		})
	}
	wrongExpected := original.Declaration.Network
	wrongExpected.ChainIDLE[0] ^= 1
	expectCode(t, VerifyDeclarationSignature(original, wrongExpected, DefaultLimits()), "CONTEXT")
	d := original
	d.Declaration.Version = 0
	expectCode(t, VerifyDeclarationSignature(d, d.Declaration.Network, DefaultLimits()), "VERSION")
}

func TestFingerprintPurposeNetworkAndKeySeparation(t *testing.T) {
	d := signedFixture(t).Declaration
	k := NodeKey{Version: 1, Network: d.Network, PublicKey: d.DeclarerPublicKey}
	base, err := NodeFingerprint(k, DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	for _, mutate := range []func(*NodeKey){
		func(k *NodeKey) { k.Network.NetworkID[0] ^= 1 },
		func(k *NodeKey) { k.Network.ChainIDLE[31] ^= 128 },
		func(k *NodeKey) { k.Network.GenesisHash[31] ^= 1 },
		func(k *NodeKey) { k.PublicKey[31] ^= 1 },
	} {
		changed := k
		mutate(&changed)
		id, err := NodeFingerprint(changed, DefaultLimits())
		if err != nil || id == base {
			t.Fatalf("binding: %v", err)
		}
	}
	bls := BLSKey{Version: 1, Network: d.Network, PublicKey: d.BLSPublicKey}
	id, err := BLSKeyID(bls, DefaultLimits())
	if err != nil || id == base {
		t.Fatalf("purpose separation: %v", err)
	}
	// No height/rules/set/local connection counter is included in network key
	// identity: explicit extraction uses only the three network identifiers.
	c := NetworkFromContext(contextwireForTest(d.Network))
	if c != d.Network {
		t.Fatal("network extraction")
	}
	k.Version = math.MaxUint16
	zero, err := NodeFingerprint(k, DefaultLimits())
	expectCode(t, err, "VERSION")
	if zero != [32]byte{} {
		t.Fatal("failed hash returned partial")
	}
}

func TestStrictEdwardsPointProfile(t *testing.T) {
	for _, v := range fixtures(t).PointVectors {
		t.Run(v.Name, func(t *testing.T) {
			if (strictEdPoint(raw(t, v.EncodedHex), v.AllowIdentity) == nil) != v.Valid {
				t.Fatal("point profile mismatch")
			}
		})
	}
	for _, n := range []int{0, 31, 33, 1024} {
		expectCode(t, strictEdPoint(make([]byte, n), false), "POINT_LENGTH")
	}
}

func TestLimitsAndCopies(t *testing.T) {
	s := signedFixture(t)
	b, _ := EncodeSignedDeclaration(s, DefaultLimits())
	for _, l := range []Limits{{}, {0, 301}, {301, 0}, {302, 301}, {301, 302}} {
		_, err := DecodeSignedDeclaration(b, l)
		expectCode(t, err, "LIMIT_CONFIG")
		out, err := EncodeSignedDeclaration(s, l)
		expectCode(t, err, "LIMIT_CONFIG")
		if out != nil {
			t.Fatal("invalid budget output")
		}
		expectCode(t, VerifyDeclarationSignature(s, s.Declaration.Network, l), "LIMIT_CONFIG")
	}
	l := DefaultLimits()
	l.MaxInputBytes = 300
	_, err := DecodeSignedDeclaration(b, l)
	expectCode(t, err, "LIMIT_INPUT")
	l = DefaultLimits()
	l.MaxOutputBytes = 300
	out, err := EncodeSignedDeclaration(s, l)
	expectCode(t, err, "LIMIT_OUTPUT")
	if out != nil {
		t.Fatal("partial signed output")
	}
	l = DefaultLimits()
	l.MaxOutputBytes = 236
	expectCode(t, VerifyDeclarationSignature(s, s.Declaration.Network, l), "LIMIT_OUTPUT")
	copied, err := DecodeSignedDeclaration(b, DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	b[13] ^= 128
	b[237] ^= 128
	if copied != s {
		t.Fatal("decoded object aliases input")
	}
	a, _ := EncodeSignedDeclaration(s, DefaultLimits())
	a[13] ^= 128
	a2, _ := EncodeSignedDeclaration(s, DefaultLimits())
	if a2[13] == a[13] {
		t.Fatal("outputs alias")
	}
}

func TestSyntaxAndSignatureDoNotGrantAuthority(t *testing.T) {
	for _, v := range fixtures(t).Vectors {
		if v.Name != "declaration-invalid-bls-not-authority" {
			continue
		}
		s := UnverifiedSignedDeclaration{Declaration: declaration(t, v.Fields)}
		fill(t, s.Signature[:], v.SignatureHex)
		if s.Declaration.BLSPublicKey != [48]byte{} || s.Declaration.ValidatorID != [32]byte{} {
			t.Fatal("fixture")
		}
		if err := VerifyDeclarationSignature(s, s.Declaration.Network, DefaultLimits()); err != nil {
			t.Fatal(err)
		}
		// This nil result intentionally cannot be a registration approval:
		// a zero BLS carrier is not a valid point or verified PoP key.
		return
	}
	t.Fatal("missing authority-boundary fixture")
}

func TestConcurrentReadOnlyUse(t *testing.T) {
	s := signedFixture(t)
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 4 {
				if err := VerifyDeclarationSignature(s, s.Declaration.Network, DefaultLimits()); err != nil {
					t.Error(err)
				}
				_, err := BLSKeyID(BLSKey{Version: 1, Network: s.Declaration.Network, PublicKey: s.Declaration.BLSPublicKey}, DefaultLimits())
				if err != nil {
					t.Error(err)
				}
			}
		}()
	}
	wg.Wait()
}
