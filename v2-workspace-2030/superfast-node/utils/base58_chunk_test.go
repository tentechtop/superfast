package utils

import (
	"bytes"
	"fmt"
	"math/big"
	"math/rand"
	"testing"
)

// Independent digit-at-a-time reference retained to detect changes to public
// keys, transaction IDs, leading zeros and chunk padding at radix boundaries.
func base58DigitReference(value []byte) string {
	x := new(big.Int).SetBytes(value)
	base, mod := big.NewInt(58), new(big.Int)
	var encoded []byte
	for x.Sign() > 0 {
		x.QuoRem(x, base, mod)
		encoded = append(encoded, base58Alphabet[mod.Uint64()])
	}
	for _, v := range value {
		if v != 0 {
			break
		}
		encoded = append(encoded, '1')
	}
	reverseBytesInPlace(encoded)
	return string(encoded)
}

func TestBase58ChunkMatchesDigitReference(t *testing.T) {
	random := rand.New(rand.NewSource(20261025))
	check := func(value []byte) {
		t.Helper()
		before := append([]byte(nil), value...)
		got, want := Base58Encode(value), base58DigitReference(value)
		if got != want {
			t.Fatalf("base58 mismatch length=%d got=%q want=%q", len(value), got, want)
		}
		decoded, err := Base58Decode(got)
		if err != nil || !bytes.Equal(decoded, value) {
			t.Fatalf("decode mismatch: %v", err)
		}
		if !bytes.Equal(value, before) {
			t.Fatal("encoder mutated input")
		}
	}
	for size := 0; size <= 256; size++ {
		for sample := 0; sample < 8; sample++ {
			value := make([]byte, size)
			_, _ = random.Read(value)
			if size > 0 {
				clear(value[:sample%size])
			}
			check(value)
		}
		check(make([]byte, size))
	}
	for digits := 1; digits <= 100; digits++ {
		power := new(big.Int).Exp(big.NewInt(58), big.NewInt(int64(digits)), nil)
		for _, delta := range []int64{-1, 0, 1} {
			check(new(big.Int).Add(power, big.NewInt(delta)).Bytes())
		}
	}
}

func BenchmarkBase58Encoding(b *testing.B) {
	for _, size := range []int{32, 64} {
		value := bytes.Repeat([]byte{0xd7}, size)
		for _, algorithm := range []struct {
			name   string
			encode func([]byte) string
		}{
			{"chunked", Base58Encode}, {"digit_reference", base58DigitReference},
		} {
			b.Run(fmt.Sprintf("%d/%s", size, algorithm.name), func(b *testing.B) {
				b.ReportAllocs()
				for b.Loop() {
					_ = algorithm.encode(value)
				}
			})
		}
	}
}
