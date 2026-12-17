// Package quotemedian computes an unverified weighted median interval over
// caller-supplied positions and accepted reports. It authenticates no history,
// report, market eligibility or complete denominator and grants no price use.
package quotemedian

import (
	"bytes"
	"errors"
	"math/big"
	"sort"
)

const (
	Version                 = "0.1.0"
	HardMaxPositions uint32 = 16384
	HardMaxReports   uint32 = 16384
)

var (
	ErrLimits            = errors.New("quotemedian: invalid or exceeded tool budget")
	ErrDuplicatePosition = errors.New("quotemedian: repeated position identifier")
	ErrDuplicateReport   = errors.New("quotemedian: repeated validator report")
	ErrIneligibleReport  = errors.New("quotemedian: report has no supplied positive eligible weight")
	ErrNoEligibleWeight  = errors.New("quotemedian: no supplied eligible weight")
	ErrNoReports         = errors.New("quotemedian: no reports")
)

// Uint256 is an unsigned big-endian tool carrier, not a chosen transaction,
// amount, price unit, signature or protocol wire representation.
type Uint256 [32]byte

type Position struct {
	ID          [32]byte
	ValidatorID [32]byte
	Amount      Uint256
	Eligible    bool
}

type Report struct {
	ValidatorID [32]byte
	Price       Uint256
}

type Limits struct{ MaxPositions, MaxReports uint32 }

func DefaultLimits() Limits { return Limits{HardMaxPositions, HardMaxReports} }

type UnverifiedWeight struct {
	ValidatorID   [32]byte
	WeightDecimal string
}

// UnverifiedResult contains exact decimal sums, which may exceed 256 bits.
// Lower/Upper describe the entire weighted median interval; a non-singleton
// interval requires the future protocol's tie rule. No tie/coverage rule is
// selected here. Totals refer only to supplied eligibility and report inputs.
type UnverifiedResult struct {
	LowerPrice             Uint256
	UpperPrice             Uint256
	RequiresTieRule        bool
	EligibleWeightDecimal  string
	ReportingWeightDecimal string
	ValidatorWeights       []UnverifiedWeight
}

// Calculate is pure bounded arithmetic. Every supplied position ID is unique,
// including zero/ineligible positions; every validator reports at most once.
// Delegation is represented by multiple genuinely distinct supplied positions
// mapped to one validator, never by repeating a report or position. Callers
// must not concurrently mutate arguments during this call.
func Calculate(positions []Position, reports []Report, limits Limits) (UnverifiedResult, error) {
	if limits.MaxPositions == 0 || limits.MaxPositions > HardMaxPositions ||
		limits.MaxReports == 0 || limits.MaxReports > HardMaxReports ||
		uint64(len(positions)) > uint64(limits.MaxPositions) || uint64(len(reports)) > uint64(limits.MaxReports) {
		return UnverifiedResult{}, ErrLimits
	}
	seenPositions := make(map[[32]byte]struct{}, len(positions))
	weights := make(map[[32]byte]*big.Int)
	eligible := new(big.Int)
	for _, position := range positions {
		if _, exists := seenPositions[position.ID]; exists {
			return UnverifiedResult{}, ErrDuplicatePosition
		}
		seenPositions[position.ID] = struct{}{}
		if !position.Eligible {
			continue
		}
		amount := new(big.Int).SetBytes(position.Amount[:])
		if amount.Sign() == 0 {
			continue
		}
		if weights[position.ValidatorID] == nil {
			weights[position.ValidatorID] = new(big.Int)
		}
		weights[position.ValidatorID].Add(weights[position.ValidatorID], amount)
		eligible.Add(eligible, amount)
	}
	if eligible.Sign() == 0 {
		return UnverifiedResult{}, ErrNoEligibleWeight
	}
	if len(reports) == 0 {
		return UnverifiedResult{}, ErrNoReports
	}
	seenReports := make(map[[32]byte]struct{}, len(reports))
	priceWeights := make(map[Uint256]*big.Int)
	reporting := new(big.Int)
	for _, report := range reports {
		if _, exists := seenReports[report.ValidatorID]; exists {
			return UnverifiedResult{}, ErrDuplicateReport
		}
		seenReports[report.ValidatorID] = struct{}{}
		weight := weights[report.ValidatorID]
		if weight == nil || weight.Sign() == 0 {
			return UnverifiedResult{}, ErrIneligibleReport
		}
		if priceWeights[report.Price] == nil {
			priceWeights[report.Price] = new(big.Int)
		}
		priceWeights[report.Price].Add(priceWeights[report.Price], weight)
		reporting.Add(reporting, weight)
	}
	prices := make([]Uint256, 0, len(priceWeights))
	for price := range priceWeights {
		prices = append(prices, price)
	}
	sort.Slice(prices, func(i, j int) bool { return bytes.Compare(prices[i][:], prices[j][:]) < 0 })
	out := UnverifiedResult{EligibleWeightDecimal: eligible.String(), ReportingWeightDecimal: reporting.String()}
	cumulative, twice := new(big.Int), new(big.Int)
	lowerSet := false
	for _, price := range prices {
		cumulative.Add(cumulative, priceWeights[price])
		twice.Lsh(cumulative, 1)
		comparison := twice.Cmp(reporting)
		if !lowerSet && comparison >= 0 {
			out.LowerPrice = price
			lowerSet = true
		}
		if comparison > 0 {
			out.UpperPrice = price
			break
		}
	}
	out.RequiresTieRule = out.LowerPrice != out.UpperPrice
	validators := make([][32]byte, 0, len(weights))
	for validator := range weights {
		validators = append(validators, validator)
	}
	sort.Slice(validators, func(i, j int) bool { return bytes.Compare(validators[i][:], validators[j][:]) < 0 })
	out.ValidatorWeights = make([]UnverifiedWeight, 0, len(validators))
	for _, validator := range validators {
		out.ValidatorWeights = append(out.ValidatorWeights, UnverifiedWeight{validator, weights[validator].String()})
	}
	return out, nil
}
