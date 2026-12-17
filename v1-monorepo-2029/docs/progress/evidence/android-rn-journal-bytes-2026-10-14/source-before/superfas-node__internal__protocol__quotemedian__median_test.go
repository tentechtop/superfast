package quotemedian_test

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"superfast.local/node/internal/protocol/quotemedian"
)

type vectorPosition struct {
	IDHex         string `json:"idHex"`
	ValidatorHex  string `json:"validatorHex"`
	AmountDecimal string `json:"amountDecimal"`
	Eligible      bool   `json:"eligible"`
}

type vectorReport struct {
	ValidatorHex string `json:"validatorHex"`
	PriceDecimal string `json:"priceDecimal"`
}

type vectorExpected struct {
	EligibleWeightDecimal  string `json:"eligibleWeightDecimal"`
	ReportingWeightDecimal string `json:"reportingWeightDecimal"`
	ValidatorWeights       []struct {
		ValidatorHex  string `json:"validatorHex"`
		WeightDecimal string `json:"weightDecimal"`
	} `json:"validatorWeights"`
	LowerPriceDecimal string `json:"lowerPriceDecimal"`
	UpperPriceDecimal string `json:"upperPriceDecimal"`
	RequiresTieRule   bool   `json:"requiresTieRule"`
}

type vectorCase struct {
	ID     string `json:"id"`
	Limits struct {
		MaxPositions uint32 `json:"maxPositions"`
		MaxReports   uint32 `json:"maxReports"`
	} `json:"limits"`
	Positions     []vectorPosition `json:"positions"`
	Reports       []vectorReport   `json:"reports"`
	ExpectedError *string          `json:"expectedError"`
	Expected      *vectorExpected  `json:"expected"`
}

type vectorFixture struct {
	Format     string `json:"format"`
	Version    string `json:"version"`
	Status     string `json:"status"`
	Definition struct {
		Lower            string `json:"lower"`
		Upper            string `json:"upper"`
		Denominators     string `json:"denominators"`
		ValidatorWeights string `json:"validatorWeights"`
		Scope            string `json:"scope"`
	} `json:"definition"`
	ToolLimits struct {
		HardMaxPositions uint32 `json:"hardMaxPositions"`
		HardMaxReports   uint32 `json:"hardMaxReports"`
	} `json:"toolLimits"`
	Cases []vectorCase `json:"cases"`
}

func readVectors(t *testing.T) vectorFixture {
	t.Helper()
	path := os.Getenv("SUPERFAST_MEDIAN_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "..", "..", "tests", "vectors", "oracle", "weighted-median-v0.1.json")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if len(raw) > 1<<20 {
		t.Fatal("independent fixture exceeds its test input budget")
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	var fixture vectorFixture
	if err := decoder.Decode(&fixture); err != nil {
		t.Fatal(err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		t.Fatal("fixture has trailing data")
	}
	if fixture.Format != "superfast.f6.weighted-median-vectors.v1" || fixture.Version != "0.1.0" || len(fixture.Cases) != 19 {
		t.Fatal("unexpected independent fixture identity/case count")
	}
	if fixture.ToolLimits.HardMaxPositions != quotemedian.HardMaxPositions || fixture.ToolLimits.HardMaxReports != quotemedian.HardMaxReports {
		t.Fatal("fixture tool limits do not match candidate version")
	}
	if fixture.Status != "arithmetic_candidate_not_authenticated_oracle_or_protocol_freeze" ||
		fixture.Definition.Lower != "first price for which twice cumulative reporting weight is at least total reporting weight" ||
		fixture.Definition.Upper != "first price for which twice cumulative reporting weight is strictly greater than total reporting weight" ||
		fixture.Definition.Denominators != "all supplied eligible positive position weight and reporting eligible weight returned separately" ||
		fixture.Definition.ValidatorWeights != "positive eligible weights only, sorted by fixed validator ID" ||
		fixture.Definition.Scope != "No authentication, completeness, eligibility authority, coverage, freshness, source proof, tie choice, finality or funds permission." {
		t.Fatal("unexpected independent fixture status/definition")
	}
	return fixture
}

func parseID(t *testing.T, text string) [32]byte {
	t.Helper()
	if len(text) != 64 || strings.ToLower(text) != text {
		t.Fatalf("fixture id is not canonical 32-byte hex: %q", text)
	}
	raw, err := hex.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	var id [32]byte
	copy(id[:], raw)
	return id
}

func decimal(t *testing.T, text string, bounded256 bool) *big.Int {
	t.Helper()
	if text == "" || len(text) > 100 || (len(text) > 1 && text[0] == '0') {
		t.Fatalf("noncanonical fixture decimal %q", text)
	}
	for _, digit := range text {
		if digit < '0' || digit > '9' {
			t.Fatalf("noncanonical fixture decimal %q", text)
		}
	}
	value, ok := new(big.Int).SetString(text, 10)
	if !ok || (bounded256 && value.BitLen() > 256) {
		t.Fatalf("fixture decimal out of range %q", text)
	}
	return value
}

func number(t *testing.T, text string) quotemedian.Uint256 {
	t.Helper()
	var out quotemedian.Uint256
	decimal(t, text, true).FillBytes(out[:])
	return out
}

func inputs(t *testing.T, fixture vectorCase) ([]quotemedian.Position, []quotemedian.Report) {
	t.Helper()
	positions := make([]quotemedian.Position, len(fixture.Positions))
	for i, p := range fixture.Positions {
		positions[i] = quotemedian.Position{ID: parseID(t, p.IDHex), ValidatorID: parseID(t, p.ValidatorHex), Amount: number(t, p.AmountDecimal), Eligible: p.Eligible}
	}
	reports := make([]quotemedian.Report, len(fixture.Reports))
	for i, r := range fixture.Reports {
		reports[i] = quotemedian.Report{ValidatorID: parseID(t, r.ValidatorHex), Price: number(t, r.PriceDecimal)}
	}
	return positions, reports
}

func expectedError(t *testing.T, code string) error {
	t.Helper()
	switch code {
	case "limits":
		return quotemedian.ErrLimits
	case "duplicate_position":
		return quotemedian.ErrDuplicatePosition
	case "duplicate_report":
		return quotemedian.ErrDuplicateReport
	case "ineligible_report":
		return quotemedian.ErrIneligibleReport
	case "no_eligible_weight":
		return quotemedian.ErrNoEligibleWeight
	case "no_reports":
		return quotemedian.ErrNoReports
	default:
		t.Fatalf("unknown independent expected error %q", code)
		return nil
	}
}

func assertZero(t *testing.T, result quotemedian.UnverifiedResult) {
	t.Helper()
	if !reflect.DeepEqual(result, quotemedian.UnverifiedResult{}) {
		t.Fatalf("error exposed a partial result: %#v", result)
	}
}

func TestIndependentPythonVectors(t *testing.T) {
	fixture := readVectors(t)
	seen := make(map[string]bool)
	for _, c := range fixture.Cases {
		if c.ID == "" || seen[c.ID] {
			t.Fatal("missing/duplicate independent fixture id")
		}
		seen[c.ID] = true
		t.Run(c.ID, func(t *testing.T) {
			positions, reports := inputs(t, c)
			positionCopy, reportCopy := append([]quotemedian.Position(nil), positions...), append([]quotemedian.Report(nil), reports...)
			out, err := quotemedian.Calculate(positions, reports, quotemedian.Limits{MaxPositions: c.Limits.MaxPositions, MaxReports: c.Limits.MaxReports})
			if c.ExpectedError != nil {
				if c.Expected != nil || !errors.Is(err, expectedError(t, *c.ExpectedError)) {
					t.Fatalf("expected %s with no result, got %#v / %v", *c.ExpectedError, out, err)
				}
				assertZero(t, out)
			} else {
				if c.Expected == nil || err != nil {
					t.Fatalf("expected independent success, got %v", err)
				}
				expect := c.Expected
				decimal(t, expect.EligibleWeightDecimal, false)
				decimal(t, expect.ReportingWeightDecimal, false)
				if out.EligibleWeightDecimal != expect.EligibleWeightDecimal || out.ReportingWeightDecimal != expect.ReportingWeightDecimal || out.LowerPrice != number(t, expect.LowerPriceDecimal) || out.UpperPrice != number(t, expect.UpperPriceDecimal) || out.RequiresTieRule != expect.RequiresTieRule {
					t.Fatalf("independent expected totals/interval mismatch: %#v", out)
				}
				if len(out.ValidatorWeights) != len(expect.ValidatorWeights) {
					t.Fatal("independent expected weight map length mismatch")
				}
				for i, weight := range expect.ValidatorWeights {
					decimal(t, weight.WeightDecimal, false)
					if out.ValidatorWeights[i].ValidatorID != parseID(t, weight.ValidatorHex) || out.ValidatorWeights[i].WeightDecimal != weight.WeightDecimal {
						t.Fatalf("independent expected weight map order/value mismatch at %d", i)
					}
				}
			}
			if !samePositions(positions, positionCopy) || !sameReports(reports, reportCopy) {
				t.Fatal("calculation changed caller inputs")
			}
		})
	}
}

func samePositions(a, b []quotemedian.Position) bool { return slices.Equal(a, b) }
func sameReports(a, b []quotemedian.Report) bool     { return slices.Equal(a, b) }

func id(last byte) [32]byte { var out [32]byte; out[31] = last; return out }

func position(t *testing.T, unique, validator byte, amount string) quotemedian.Position {
	t.Helper()
	return quotemedian.Position{ID: id(unique), ValidatorID: id(validator), Amount: number(t, amount), Eligible: true}
}

func report(t *testing.T, validator byte, price string) quotemedian.Report {
	t.Helper()
	return quotemedian.Report{ValidatorID: id(validator), Price: number(t, price)}
}

func calculate(t *testing.T, positions []quotemedian.Position, reports []quotemedian.Report) quotemedian.UnverifiedResult {
	t.Helper()
	out, err := quotemedian.Calculate(positions, reports, quotemedian.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestPermutationAndPrincipalSplitPreserveRights(t *testing.T) {
	base := []quotemedian.Position{position(t, 1, 1, "60"), position(t, 2, 2, "40")}
	quotes := []quotemedian.Report{report(t, 1, "10"), report(t, 2, "20")}
	expect := calculate(t, base, quotes)
	if expect.EligibleWeightDecimal != "100" || expect.ReportingWeightDecimal != "100" || expect.LowerPrice != number(t, "10") || expect.UpperPrice != number(t, "10") {
		t.Fatal("wrong known interval")
	}
	reversed := calculate(t, []quotemedian.Position{base[1], base[0]}, []quotemedian.Report{quotes[1], quotes[0]})
	split := calculate(t, []quotemedian.Position{position(t, 3, 1, "25"), base[1], position(t, 4, 1, "35")}, quotes)
	if !reflect.DeepEqual(expect, reversed) || !reflect.DeepEqual(expect, split) {
		t.Fatal("ordering or same-validator principal split changed total rights or median")
	}
	duplicate := append(append([]quotemedian.Report(nil), quotes...), quotes[0])
	out, err := quotemedian.Calculate(base, duplicate, quotemedian.DefaultLimits())
	if !errors.Is(err, quotemedian.ErrDuplicateReport) {
		t.Fatal("repeated report increased validator weight")
	}
	assertZero(t, out)
}

func TestEqualPricesAndExactHalfRemainDistinct(t *testing.T) {
	positions := []quotemedian.Position{position(t, 1, 1, "45"), position(t, 2, 2, "45"), position(t, 3, 3, "10")}
	equal := calculate(t, positions, []quotemedian.Report{report(t, 1, "100"), report(t, 2, "100"), report(t, 3, "1000")})
	if equal.LowerPrice != number(t, "100") || equal.UpperPrice != number(t, "100") || equal.RequiresTieRule || equal.ReportingWeightDecimal != "100" || len(equal.ValidatorWeights) != 3 {
		t.Fatal("same-price independent principal was lost or multiplied")
	}
	half := calculate(t, []quotemedian.Position{position(t, 1, 1, "50"), position(t, 2, 2, "50")}, []quotemedian.Report{report(t, 1, "100"), report(t, 2, "200")})
	if half.LowerPrice != number(t, "100") || half.UpperPrice != number(t, "200") || !half.RequiresTieRule {
		t.Fatal("exact half silently selected a single protocol price")
	}
}

func TestTotalsBeyondUint256AndUnreportedWeight(t *testing.T) {
	const max = "115792089237316195423570985008687907853269984665640564039457584007913129639935"
	const twiceMax = "231584178474632390847141970017375815706539969331281128078915168015826259279870"
	positions := []quotemedian.Position{position(t, 1, 1, max), position(t, 2, 2, max)}
	out := calculate(t, positions, []quotemedian.Report{report(t, 1, "0"), report(t, 2, max)})
	if out.EligibleWeightDecimal != twiceMax || out.ReportingWeightDecimal != twiceMax || out.LowerPrice != number(t, "0") || out.UpperPrice != number(t, max) || !out.RequiresTieRule {
		t.Fatal("large exact total was truncated or half interval collapsed")
	}
	missing := calculate(t, positions, []quotemedian.Report{report(t, 1, "9")})
	if missing.EligibleWeightDecimal != twiceMax || missing.ReportingWeightDecimal != max || missing.LowerPrice != number(t, "9") || missing.UpperPrice != number(t, "9") {
		t.Fatal("unreported supplied eligible principal was removed from eligible total")
	}
}

func TestReturnedWeightsHaveNoSharedState(t *testing.T) {
	positions := []quotemedian.Position{position(t, 1, 1, "7"), position(t, 2, 2, "3")}
	reports := []quotemedian.Report{report(t, 1, "8"), report(t, 2, "9")}
	beforePositions, beforeReports := append([]quotemedian.Position(nil), positions...), append([]quotemedian.Report(nil), reports...)
	first := calculate(t, positions, reports)
	first.ValidatorWeights[0].ValidatorID = id(99)
	first.ValidatorWeights[0].WeightDecimal = "999999"
	first.LowerPrice = number(t, "0")
	next := calculate(t, positions, reports)
	if next.ValidatorWeights[0].ValidatorID != id(1) || next.ValidatorWeights[0].WeightDecimal != "7" || next.LowerPrice != number(t, "8") || !reflect.DeepEqual(positions, beforePositions) || !reflect.DeepEqual(reports, beforeReports) {
		t.Fatal("returned state was shared or caller input changed")
	}
}

func TestBudgetsTightenAndRejectBeforeSemanticWork(t *testing.T) {
	positions := []quotemedian.Position{position(t, 1, 1, "1")}
	reports := []quotemedian.Report{report(t, 1, "2")}
	if out, err := quotemedian.Calculate(positions, reports, quotemedian.Limits{MaxPositions: 1, MaxReports: 1}); err != nil || out.ReportingWeightDecimal != "1" {
		t.Fatal("valid tightened budget rejected")
	}
	for _, limits := range []quotemedian.Limits{
		{}, {MaxPositions: 0, MaxReports: 1}, {MaxPositions: 1, MaxReports: 0},
		{MaxPositions: quotemedian.HardMaxPositions + 1, MaxReports: 1}, {MaxPositions: 1, MaxReports: quotemedian.HardMaxReports + 1},
	} {
		out, err := quotemedian.Calculate(positions, reports, limits)
		if !errors.Is(err, quotemedian.ErrLimits) {
			t.Fatalf("unbounded/zero budget accepted: %#v", limits)
		}
		assertZero(t, out)
	}
	oversizedPositions := append(append([]quotemedian.Position(nil), positions...), positions[0])
	oversizedReports := append(append([]quotemedian.Report(nil), reports...), reports[0])
	for _, args := range []struct {
		positions []quotemedian.Position
		reports   []quotemedian.Report
	}{{oversizedPositions, reports}, {positions, oversizedReports}} {
		out, err := quotemedian.Calculate(args.positions, args.reports, quotemedian.Limits{MaxPositions: 1, MaxReports: 1})
		if !errors.Is(err, quotemedian.ErrLimits) {
			t.Fatal("semantic error occurred before tightened budget rejection")
		}
		assertZero(t, out)
	}
}

func TestEverySemanticErrorHasZeroResult(t *testing.T) {
	p := position(t, 1, 1, "5")
	r := report(t, 1, "9")
	for _, c := range []struct {
		name      string
		positions []quotemedian.Position
		reports   []quotemedian.Report
		want      error
	}{
		{"duplicate_position", []quotemedian.Position{p, p}, []quotemedian.Report{r}, quotemedian.ErrDuplicatePosition},
		{"duplicate_ineligible_position", []quotemedian.Position{{ID: id(4)}, {ID: id(4)}}, nil, quotemedian.ErrDuplicatePosition},
		{"duplicate_report", []quotemedian.Position{p}, []quotemedian.Report{r, r}, quotemedian.ErrDuplicateReport},
		{"ineligible_report", []quotemedian.Position{p}, []quotemedian.Report{report(t, 2, "9")}, quotemedian.ErrIneligibleReport},
		{"zero_weight", []quotemedian.Position{position(t, 1, 1, "0")}, []quotemedian.Report{r}, quotemedian.ErrNoEligibleWeight},
		{"no_reports", []quotemedian.Position{p}, nil, quotemedian.ErrNoReports},
	} {
		t.Run(c.name, func(t *testing.T) {
			out, err := quotemedian.Calculate(c.positions, c.reports, quotemedian.DefaultLimits())
			if !errors.Is(err, c.want) {
				t.Fatalf("got %v, want %v", err, c.want)
			}
			assertZero(t, out)
		})
	}
}
