// Package pricequantum converts untrusted source decimal text to an exact,
// positive unsigned integer using caller-supplied decimal places. Its tool
// carrier and budgets do not select a market unit or authenticate a price.
package pricequantum

import (
	"errors"
	"math/big"
	"strings"

	"superfast.local/node/internal/protocol/quotemedian"
)

const (
	Version     = "0.1.0"
	MaxDecimals = uint8(18)
	MaxRawBytes = 256
)

var (
	ErrSyntax    = errors.New("pricequantum: unsupported decimal source syntax")
	ErrPrecision = errors.New("pricequantum: source precision exceeds supplied decimal places")
	ErrZero      = errors.New("pricequantum: price must be positive")
	ErrOverflow  = errors.New("pricequantum: integer exceeds unsigned 256-bit carrier")
	ErrLimits    = errors.New("pricequantum: exceeded tool budget")
)

// Parse returns raw * 10^decimals exactly, without rounding or binary floating
// point. The integer part is "0" or starts with a nonzero ASCII digit. An
// optional fraction must contain at least one ASCII digit; its trailing zeros
// do not consume precision. Signs, whitespace, exponents and leading integer
// zeros are rejected. Every error returns the zero carrier.
//
// Limits are checked before syntax; valid syntax is checked before precision,
// then positive value and 256-bit range. decimals is a caller-supplied source
// conversion setting, not an authenticated protocol market definition.
func Parse(raw string, decimals uint8) (quotemedian.Uint256, error) {
	if len(raw) > MaxRawBytes || decimals > MaxDecimals {
		return quotemedian.Uint256{}, ErrLimits
	}
	if raw == "" {
		return quotemedian.Uint256{}, ErrSyntax
	}

	integer, fraction := raw, ""
	if dot := strings.IndexByte(raw, '.'); dot >= 0 {
		integer, fraction = raw[:dot], raw[dot+1:]
		if fraction == "" {
			return quotemedian.Uint256{}, ErrSyntax
		}
	}
	if integer == "" || (len(integer) > 1 && integer[0] == '0') {
		return quotemedian.Uint256{}, ErrSyntax
	}
	for _, part := range []string{integer, fraction} {
		for i := 0; i < len(part); i++ {
			if part[i] < '0' || part[i] > '9' {
				return quotemedian.Uint256{}, ErrSyntax
			}
		}
	}
	fraction = strings.TrimRight(fraction, "0")
	if len(fraction) > int(decimals) {
		return quotemedian.Uint256{}, ErrPrecision
	}

	value, ok := new(big.Int).SetString(integer+fraction, 10)
	if !ok { // All accepted parts contain only ASCII digits.
		return quotemedian.Uint256{}, ErrSyntax
	}
	if value.Sign() == 0 {
		return quotemedian.Uint256{}, ErrZero
	}
	scale := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(int(decimals)-len(fraction))), nil)
	value.Mul(value, scale)
	if value.BitLen() > 256 {
		return quotemedian.Uint256{}, ErrOverflow
	}
	var result quotemedian.Uint256
	value.FillBytes(result[:])
	return result, nil
}
