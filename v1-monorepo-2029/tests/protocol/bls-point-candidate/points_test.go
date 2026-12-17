package pointcandidate

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"sync"
	"testing"
)

type vector struct{ ID, Group, Hex, Expected string }
type document struct {
	Format, Version string
	Vectors         []vector
}

func corpus(t *testing.T) []vector {
	t.Helper()
	file := os.Getenv("SUPERFAST_POINT_VECTORS")
	if file == "" {
		file = "../../vectors/cryptography/bls/point-v0.1.json"
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var doc document
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&doc); err != nil {
		t.Fatal(err)
	}
	if doc.Format != "superfast.f2.point-vectors.v1" || doc.Version != Version || len(doc.Vectors) != 28 {
		t.Fatal("fixture metadata")
	}
	ids := make(map[string]bool)
	for _, v := range doc.Vectors {
		if ids[v.ID] || v.ID == "" || v.Group != "G1" && v.Group != "G2" {
			t.Fatal("fixture ID/group")
		}
		ids[v.ID] = true
	}
	return doc.Vectors
}
func rawHex(t *testing.T, value string) []byte {
	t.Helper()
	b, err := hex.DecodeString(value)
	if err != nil || hex.EncodeToString(b) != value {
		t.Fatal("canonical fixture hex")
	}
	return b
}
func check(t *testing.T, group string, raw []byte, expected string) {
	t.Helper()
	original := bytes.Clone(raw)
	var actual []byte
	var err error
	if group == "G1" {
		var p [48]byte
		p, err = ParsePublicKey(raw)
		actual = p[:]
	} else {
		var p [96]byte
		p, err = ParseSignature(raw)
		actual = p[:]
	}
	if expected == "accepted" {
		if err != nil || !bytes.Equal(raw, actual) {
			t.Fatalf("accepted roundtrip: %v", err)
		}
	} else {
		var failure *Error
		if !errors.As(err, &failure) || failure.Code != expected {
			t.Fatalf("want %s, got %v", expected, err)
		}
		if !bytes.Equal(actual, make([]byte, len(actual))) {
			t.Fatal("partial failure output")
		}
	}
	if !bytes.Equal(raw, original) {
		t.Fatal("input mutated")
	}
}

func TestFixedPointVectors(t *testing.T) {
	for _, v := range corpus(t) {
		t.Run(v.ID, func(t *testing.T) { check(t, v.Group, rawHex(t, v.Hex), v.Expected) })
	}
}

func TestLiteralG1Generator(t *testing.T) {
	// Standard public generator, no secret material or signature verification.
	b := rawHex(t, "97f1d3a73197d7942695638c4fa9ac0fc3688c4f9774b905a14e3a3f171bac586c55e83ff97a1aeffb3af00adb22c6bb")
	check(t, "G1", b, "accepted")
	neg := bytes.Clone(b)
	neg[0] ^= 0x20
	check(t, "G1", neg, "accepted")
}

func TestAllTruncationsAndFlags(t *testing.T) {
	for _, v := range corpus(t) {
		if v.ID != "G1-generator" && v.ID != "G2-generator" {
			continue
		}
		b := rawHex(t, v.Hex)
		for n := 0; n < len(b); n++ {
			check(t, v.Group, b[:n], "LENGTH")
		}
		check(t, v.Group, append(bytes.Clone(b), 0), "LENGTH")
		for mask := byte(0); mask < 8; mask++ {
			changed := bytes.Clone(b)
			changed[0] = (changed[0] & 0x1f) | (mask << 5)
			expected := "accepted"
			if mask&4 == 0 {
				expected = "FLAGS"
			} else if mask&2 != 0 {
				expected = "INFINITY"
			}
			check(t, v.Group, changed, expected)
		}
	}
}

func TestGroupAndOwnershipBoundaries(t *testing.T) {
	for _, v := range corpus(t) {
		if v.ID != "G1-generator" && v.ID != "G2-generator" {
			continue
		}
		b := rawHex(t, v.Hex)
		if v.Group == "G1" {
			check(t, "G2", b, "LENGTH")
			p, err := ParsePublicKey(b)
			if err != nil {
				t.Fatal(err)
			}
			original := bytes.Clone(b)
			b[0] ^= 1
			if !bytes.Equal(p[:], original) {
				t.Fatal("input/output alias")
			}
			p[1] ^= 1
			if b[1] != original[1] {
				t.Fatal("output/input alias")
			}
			check(t, "G1", original, "accepted")
		} else {
			check(t, "G1", b, "LENGTH")
			p, err := ParseSignature(b)
			if err != nil {
				t.Fatal(err)
			}
			original := bytes.Clone(b)
			b[0] ^= 2
			if !bytes.Equal(p[:], original) {
				t.Fatal("input/output alias")
			}
			p[1] ^= 1
			if b[1] != original[1] {
				t.Fatal("output/input alias")
			}
			check(t, "G2", original, "accepted")
		}
	}
}

func TestReadOnlyConcurrency(t *testing.T) {
	var positives []vector
	for _, v := range corpus(t) {
		if v.Expected == "accepted" {
			positives = append(positives, v)
		}
	}
	var wg sync.WaitGroup
	for _, v := range positives {
		b := rawHex(t, v.Hex)
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 16 {
				check(t, v.Group, b, "accepted")
			}
		}()
	}
	wg.Wait()
}
