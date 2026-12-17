package pricequantum_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"os"
	"strings"
	"testing"

	"superfast.local/node/internal/protocol/quotemedian"
	"superfast.local/node/internal/sources/pricequantum"
)

const maximum = "115792089237316195423570985008687907853269984665640564039457584007913129639935"

func decimalCarrier(t *testing.T, value string) quotemedian.Uint256 {
	t.Helper()
	integer, ok := new(big.Int).SetString(value, 10)
	if !ok || integer.Sign() <= 0 || integer.BitLen() > 256 {
		t.Fatalf("invalid independent expected integer %q", value)
	}
	var out quotemedian.Uint256
	integer.FillBytes(out[:])
	return out
}

func assertParse(t *testing.T, raw string, decimals uint8, expected string, wantErr error) {
	t.Helper()
	got, err := pricequantum.Parse(raw, decimals)
	if wantErr != nil {
		if !errors.Is(err, wantErr) || got != (quotemedian.Uint256{}) {
			t.Fatalf("Parse(%q, %d) = %x, %v; want zero, %v", raw, decimals, got, err, wantErr)
		}
		return
	}
	want := decimalCarrier(t, expected)
	if err != nil || got != want {
		t.Fatalf("Parse(%q, %d) = %x, %v; want %x", raw, decimals, got, err, want)
	}
}

func TestExactScalingAndTrailingZeros(t *testing.T) {
	cases := []struct {
		raw      string
		decimals uint8
		want     string
	}{
		{"1", 0, "1"},
		{"100", 0, "100"},
		{"123.456", 3, "123456"},
		{"123.456000", 3, "123456"},
		{"1.000000000000000000000", 0, "1"},
		{"0.125", 6, "125000"},
		{"1.000000000000000001", 18, "1000000000000000001"},
		{"0.000000000000000001", 18, "1"},
		{"999999999999999999.999999999999999999", 18, "999999999999999999999999999999999999"},
	}
	for _, test := range cases {
		t.Run(test.raw, func(t *testing.T) { assertParse(t, test.raw, test.decimals, test.want, nil) })
	}
}

func TestUnsigned256Boundary(t *testing.T) {
	assertParse(t, maximum, 0, maximum, nil)
	got, err := pricequantum.Parse(maximum, 0)
	if err != nil || !bytes.Equal(got[:], bytes.Repeat([]byte{255}, 32)) {
		t.Fatalf("maximum is not exactly 32 big-endian ff bytes: %x, %v", got, err)
	}
	assertParse(t, "115792089237316195423570985008687907853269984665640564039457584007913129639936", 0, "", pricequantum.ErrOverflow)
	assertParse(t, maximum, 1, "", pricequantum.ErrOverflow)
	assertParse(t, "115792089237316195423570985008687907853269984665640564039457.584007913129639935", 18, maximum, nil)
	assertParse(t, "115792089237316195423570985008687907853269984665640564039457.584007913129639936", 18, "", pricequantum.ErrOverflow)
	assertParse(t, strings.Repeat("9", 256), 0, "", pricequantum.ErrOverflow)
}

func TestStrictSourceSyntax(t *testing.T) {
	for _, raw := range []string{
		"", ".1", "1.", ".", "01", "00", "00.1", "01.0", "+1", "-1", "-0", "1e3", "1E+3",
		" 1", "1 ", "\t1", "1\n", "1\r", "1\u00a0", "１", "١", "1.2.3", "1_000", "1,000",
		"NaN", "Inf", "0x10", "1\x00", "1.2e0", "1..0",
	} {
		t.Run(raw, func(t *testing.T) { assertParse(t, raw, 18, "", pricequantum.ErrSyntax) })
	}
}

func TestPrecisionAndZeroClassification(t *testing.T) {
	assertParse(t, "1.001", 2, "", pricequantum.ErrPrecision)
	assertParse(t, "0.001", 2, "", pricequantum.ErrPrecision)
	assertParse(t, "0.0000000000000000001", 18, "", pricequantum.ErrPrecision)
	assertParse(t, "1.01000", 1, "", pricequantum.ErrPrecision)
	for _, raw := range []string{"0", "0.0", "0.000000000000000000000000000000"} {
		assertParse(t, raw, 0, "", pricequantum.ErrZero)
		assertParse(t, raw, 18, "", pricequantum.ErrZero)
	}
	assertParse(t, "10.000", 0, "10", nil)
	assertParse(t, "0.1000", 1, "1", nil)
	assertParse(t, "1.01000", 2, "101", nil)
}

func TestToolBudgetsAndErrorOrder(t *testing.T) {
	assertParse(t, "1."+strings.Repeat("0", 254), 0, "1", nil)
	assertParse(t, "1."+strings.Repeat("0", 255), 0, "", pricequantum.ErrLimits)
	assertParse(t, strings.Repeat("x", 257), 0, "", pricequantum.ErrLimits)
	assertParse(t, "1", 19, "", pricequantum.ErrLimits)
	assertParse(t, "bad", 255, "", pricequantum.ErrLimits)
	assertParse(t, "01.0001", 0, "", pricequantum.ErrSyntax)
	assertParse(t, strings.Repeat("9", 255)+".", 0, "", pricequantum.ErrSyntax)
	assertParse(t, strings.Repeat("9", 252)+".001", 0, "", pricequantum.ErrPrecision)
}

func TestIndependentPythonCorpus(t *testing.T) {
	path := os.Getenv("SUPERFAST_PRICE_QUANTUM_VECTORS")
	if path == "" {
		path = "../../../../tests/vectors/oracle/price-quantum-v0.1.json"
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var corpus struct {
		Format   string `json:"format"`
		Version  string `json:"version"`
		Scope    string `json:"scope"`
		Contract struct {
			MaxRawBytes    int      `json:"maxRawBytes"`
			MaxDecimals    uint8    `json:"maxDecimals"`
			MaxUintDecimal string   `json:"maxUintDecimal"`
			Syntax         string   `json:"syntax"`
			FailureOrder   []string `json:"failureOrder"`
			FractionRule   string   `json:"fractionRule"`
		} `json:"contract"`
		Cases []struct {
			ID                  string  `json:"id"`
			Raw                 string  `json:"raw"`
			Decimals            uint8   `json:"decimals"`
			ExpectedError       *string `json:"expectedError"`
			ExpectedUintDecimal *string `json:"expectedUintDecimal"`
		} `json:"cases"`
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&corpus); err != nil {
		t.Fatal(err)
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		t.Fatalf("trailing fixture JSON: %v", err)
	}
	if corpus.Format != "superfast.f6.price-quantum-vectors.v1" || corpus.Version != pricequantum.Version || len(corpus.Cases) == 0 {
		t.Fatalf("unexpected independent fixture identity or empty corpus")
	}
	if corpus.Scope == "" || corpus.Contract.MaxRawBytes != pricequantum.MaxRawBytes ||
		corpus.Contract.MaxDecimals != pricequantum.MaxDecimals || corpus.Contract.MaxUintDecimal != maximum ||
		corpus.Contract.Syntax != `ASCII (0|[1-9][0-9]*)(\.[0-9]+)?` ||
		strings.Join(corpus.Contract.FailureOrder, ",") != "limits,syntax,precision,zero,overflow" || corpus.Contract.FractionRule == "" {
		t.Fatal("independent fixture contract differs from bounded decimal requirement")
	}
	errorsByName := map[string]error{
		"syntax": pricequantum.ErrSyntax, "precision": pricequantum.ErrPrecision,
		"zero": pricequantum.ErrZero, "overflow": pricequantum.ErrOverflow, "limits": pricequantum.ErrLimits,
	}
	seen := make(map[string]bool)
	seenErrors := make(map[string]bool)
	positive := 0
	for _, test := range corpus.Cases {
		if test.ID == "" || seen[test.ID] {
			t.Fatalf("missing or repeated fixture case ID %q", test.ID)
		}
		seen[test.ID] = true
		t.Run(test.ID, func(t *testing.T) {
			if test.ExpectedError == nil {
				if test.ExpectedUintDecimal == nil {
					t.Fatal("positive case lacks independent expected value")
				}
				positive++
				assertParse(t, test.Raw, test.Decimals, *test.ExpectedUintDecimal, nil)
				return
			}
			wantErr := errorsByName[*test.ExpectedError]
			if wantErr == nil || test.ExpectedUintDecimal != nil {
				t.Fatalf("invalid independent rejection expectation %q", *test.ExpectedError)
			}
			seenErrors[*test.ExpectedError] = true
			assertParse(t, test.Raw, test.Decimals, "", wantErr)
		})
	}
	if positive == 0 || len(seenErrors) != len(errorsByName) {
		t.Fatalf("fixture did not cover success and all error classes: %d positives, %v", positive, seenErrors)
	}
	t.Logf("consumed all %d independent Python cases", len(corpus.Cases))
}
