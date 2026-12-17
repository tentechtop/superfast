// Package quoteset is an isolated draft connection between opaque raw-signature
// matches and supplied quote/stake declarations. It grants no report acceptance,
// historical authority, valid price, finality or risk-engine permission.
package quoteset

import (
	"bytes"
	"math/big"
	"sort"

	"superfast.local/node/internal/protocol/keyidentity"
	"superfast.local/node/internal/protocol/quotemedian"
	"superfast.local/node/internal/protocol/quotewire"
	quoteproof "superfast.local/node/quote-proof-candidate"
)

const (
	Version                  = "0.1.0"
	HardMaxPositions  uint32 = quotemedian.HardMaxPositions
	HardMaxValidators uint32 = 16384
	HardMaxSources    uint32 = 16384
	HardMaxReports    uint32 = quotemedian.HardMaxReports
)

type ID = [32]byte

// Scope is a caller-supplied declaration. Equality with signed fields proves
// neither market registration nor an authenticated/complete historical snapshot.
type Scope struct {
	Network               keyidentity.NetworkContext
	RulesDigest, MarketID ID
	MarketEpoch, Round    uint64
	StakeSnapshotHeight   uint64
	StakeSnapshotDigest   ID
	PriceUnitID           ID
	PriceDecimals         uint8
	ObservationScopeID    ID
}

// Position carries a caller-declared effective principal amount in the old
// unsigned big-endian tool representation. A distinct ID is not proof that
// another ID represents distinct real principal. Zero amounts remain syntax.
type Position struct {
	ID, ValidatorID ID
	Amount          quotemedian.Uint256
}

// ValidatorDeclaration must exactly cover all distinct supplied validators,
// including those with zero amounts or no qualification/reports. Qualified is
// the sole market-qualification assumption, not an authenticated eligibility fact.
// Different validators may declare the same key; this tool selects no ownership,
// proxy, key-registration or rotation policy.
type ValidatorDeclaration struct {
	ValidatorID, QuoteKeyID ID
	ReporterKeyVersion      uint64
	Qualified               bool
}

// SourceDeclaration is an allowed triple in the caller's untrusted table. It
// proves no production whitelist, price truth, source proof or data availability.
type SourceDeclaration struct {
	SourceID           ID
	SourceEpoch        uint64
	SourceInstrumentID ID
}

type Assumption uint8

// CallerSuppliedUnauthenticatedTables explicitly acknowledges every scope,
// principal, qualification, historical key and allowed-source table is supplied
// without authentication or completeness proof.
const CallerSuppliedUnauthenticatedTables Assumption = 1

type Input struct {
	Assumption            Assumption
	Scope                 Scope
	Positions             []Position
	ValidatorDeclarations []ValidatorDeclaration
	SourceDeclarations    []SourceDeclaration
	Matches               []quoteproof.CryptographicMatch
}

// Limits are local count work budgets. Exhaustion rejects the entire input;
// it never prunes a denominator or creates a protocol population limit.
type Limits struct{ MaxPositions, MaxValidators, MaxSources, MaxReports uint32 }

func DefaultLimits() Limits {
	return Limits{HardMaxPositions, HardMaxValidators, HardMaxSources, HardMaxReports}
}

type Error struct {
	Code  string
	cause error
}

func (e *Error) Error() string              { return "quoteset: " + e.Code }
func (e *Error) Unwrap() error              { return e.cause }
func reject(code string, cause error) error { return &Error{Code: code, cause: cause} }

type UnverifiedValidatorWeight struct {
	ValidatorID            ID
	SuppliedWeightDecimal  string
	QualifiedWeightDecimal string
	ReportingWeightDecimal string
}

type UnverifiedReportRef struct{ ValidatorID, ReportID ID }

// Summary is supplied-table arithmetic only. Each denominator includes supplied
// absent validators as applicable. Zero prices and every uint8 precision remain
// syntax; HasZeroPrice discloses a zero without deciding legal price rules.
// The median interval requires future coverage/tie/freshness/acceptance rules.
type Summary struct {
	SuppliedWeightDecimal  string
	QualifiedWeightDecimal string
	ReportingWeightDecimal string
	LowerPrice, UpperPrice quotemedian.Uint256
	RequiresTieRule        bool
	HasZeroPrice           bool
	ValidatorWeights       []UnverifiedValidatorWeight
	Reports                []UnverifiedReportRef
}

// UnverifiedAnalysis has private immutable retained state. Only Analyze creates
// one; neither it nor its Summary can be consumed as an AcceptedReport/ValidPrice.
// Its zero value is invalid. The getter copies all retained slices.
type UnverifiedAnalysis struct{ summary *Summary }

func (a UnverifiedAnalysis) Summary() (Summary, error) {
	if a.summary == nil {
		return Summary{}, reject("UNINITIALIZED_ANALYSIS", nil)
	}
	out := *a.summary
	out.ValidatorWeights = append([]UnverifiedValidatorWeight(nil), a.summary.ValidatorWeights...)
	out.Reports = append([]UnverifiedReportRef(nil), a.summary.Reports...)
	return out, nil
}

func validLimits(l Limits) bool {
	return l.MaxPositions > 0 && l.MaxPositions <= HardMaxPositions &&
		l.MaxValidators > 0 && l.MaxValidators <= HardMaxValidators &&
		l.MaxSources > 0 && l.MaxSources <= HardMaxSources &&
		l.MaxReports > 0 && l.MaxReports <= HardMaxReports
}

func matchesScope(r quotewire.UnverifiedReport, s Scope) bool {
	return r.Network == s.Network && r.RulesDigest == s.RulesDigest &&
		r.MarketID == s.MarketID && r.MarketEpoch == s.MarketEpoch && r.Round == s.Round &&
		r.StakeSnapshotHeight == s.StakeSnapshotHeight && r.StakeSnapshotDigest == s.StakeSnapshotDigest &&
		r.PriceUnitID == s.PriceUnitID && r.PriceDecimals == s.PriceDecimals &&
		r.ObservationScopeID == s.ObservationScopeID
}

func priceBigEndian(littleEndian [32]byte) quotemedian.Uint256 {
	var out quotemedian.Uint256
	for i, b := range littleEndian {
		out[len(out)-1-i] = b
	}
	return out
}

// Analyze combines real opaque signature matches with explicit untrusted table
// assumptions. This isolated tool is not a report-acceptance path. All counts
// are checked before allocation/work; all failures return a zero analysis.
// Inputs must not be mutated concurrently during this call. No nonce, time,
// source proof, replacement-report, coverage, tie-choice or chain update is used.
func Analyze(in Input, limits Limits) (UnverifiedAnalysis, error) {
	if !validLimits(limits) {
		return UnverifiedAnalysis{}, reject("LIMITS", nil)
	}
	if uint64(len(in.Positions)) > uint64(limits.MaxPositions) ||
		uint64(len(in.ValidatorDeclarations)) > uint64(limits.MaxValidators) ||
		uint64(len(in.SourceDeclarations)) > uint64(limits.MaxSources) ||
		uint64(len(in.Matches)) > uint64(limits.MaxReports) {
		return UnverifiedAnalysis{}, reject("RESOURCE", nil)
	}
	if in.Assumption != CallerSuppliedUnauthenticatedTables {
		return UnverifiedAnalysis{}, reject("ASSUMPTION", nil)
	}
	seenPositions := make(map[ID]struct{}, len(in.Positions))
	weights := make(map[ID]*big.Int)
	supplied := new(big.Int)
	for _, p := range in.Positions {
		if _, found := seenPositions[p.ID]; found {
			return UnverifiedAnalysis{}, reject("DUPLICATE_POSITION", nil)
		}
		seenPositions[p.ID] = struct{}{}
		if weights[p.ValidatorID] == nil {
			weights[p.ValidatorID] = new(big.Int)
		}
		amount := new(big.Int).SetBytes(p.Amount[:])
		weights[p.ValidatorID].Add(weights[p.ValidatorID], amount)
		supplied.Add(supplied, amount)
	}
	declarations := make(map[ID]ValidatorDeclaration, len(in.ValidatorDeclarations))
	for _, d := range in.ValidatorDeclarations {
		if _, found := declarations[d.ValidatorID]; found {
			return UnverifiedAnalysis{}, reject("DUPLICATE_VALIDATOR", nil)
		}
		declarations[d.ValidatorID] = d
	}
	for validator := range weights {
		if _, found := declarations[validator]; !found {
			return UnverifiedAnalysis{}, reject("MISSING_VALIDATOR", nil)
		}
	}
	for validator := range declarations {
		if _, found := weights[validator]; !found {
			return UnverifiedAnalysis{}, reject("EXTRA_VALIDATOR", nil)
		}
	}
	sources := make(map[SourceDeclaration]struct{}, len(in.SourceDeclarations))
	for _, source := range in.SourceDeclarations {
		if _, found := sources[source]; found {
			return UnverifiedAnalysis{}, reject("DUPLICATE_SOURCE", nil)
		}
		sources[source] = struct{}{}
	}
	qualified := new(big.Int)
	positions := make([]quotemedian.Position, len(in.Positions))
	for i, p := range in.Positions {
		d := declarations[p.ValidatorID]
		positions[i] = quotemedian.Position{ID: p.ID, ValidatorID: p.ValidatorID, Amount: p.Amount, Eligible: d.Qualified}
	}
	for validator, weight := range weights {
		if declarations[validator].Qualified {
			qualified.Add(qualified, weight)
		}
	}
	if qualified.Sign() == 0 {
		return UnverifiedAnalysis{}, reject("NO_QUALIFIED_WEIGHT", nil)
	}
	if len(in.Matches) == 0 {
		return UnverifiedAnalysis{}, reject("NO_REPORTS", nil)
	}
	reportingValidators := make(map[ID]struct{}, len(in.Matches))
	reports := make([]quotemedian.Report, 0, len(in.Matches))
	refs := make([]UnverifiedReportRef, 0, len(in.Matches))
	hasZero := false
	for _, match := range in.Matches {
		r, err := match.Report()
		if err != nil {
			return UnverifiedAnalysis{}, reject("MATCH", err)
		}
		reportID, err := match.ReportID()
		if err != nil {
			return UnverifiedAnalysis{}, reject("MATCH", err)
		}
		keyID, err := match.QuoteKeyID()
		if err != nil {
			return UnverifiedAnalysis{}, reject("MATCH", err)
		}
		if !matchesScope(r, in.Scope) {
			return UnverifiedAnalysis{}, reject("SCOPE", nil)
		}
		if _, found := reportingValidators[r.ValidatorID]; found {
			return UnverifiedAnalysis{}, reject("DUPLICATE_REPORT", nil)
		}
		d, found := declarations[r.ValidatorID]
		if !found || d.QuoteKeyID != keyID || d.QuoteKeyID != r.ReporterKeyID {
			return UnverifiedAnalysis{}, reject("DECLARED_KEY", nil)
		}
		if d.ReporterKeyVersion != r.ReporterKeyVersion {
			return UnverifiedAnalysis{}, reject("KEY_VERSION", nil)
		}
		if !d.Qualified {
			return UnverifiedAnalysis{}, reject("UNQUALIFIED", nil)
		}
		if weights[r.ValidatorID].Sign() == 0 {
			return UnverifiedAnalysis{}, reject("NO_REPORT_WEIGHT", nil)
		}
		source := SourceDeclaration{r.SourceID, r.SourceEpoch, r.SourceInstrumentID}
		if _, found := sources[source]; !found {
			return UnverifiedAnalysis{}, reject("SOURCE", nil)
		}
		price := priceBigEndian(r.PriceLE)
		hasZero = hasZero || price == (quotemedian.Uint256{})
		reportingValidators[r.ValidatorID] = struct{}{}
		reports = append(reports, quotemedian.Report{ValidatorID: r.ValidatorID, Price: price})
		refs = append(refs, UnverifiedReportRef{ValidatorID: r.ValidatorID, ReportID: reportID})
	}
	result, err := quotemedian.Calculate(positions, reports, quotemedian.Limits{
		MaxPositions: limits.MaxPositions, MaxReports: limits.MaxReports,
	})
	if err != nil {
		return UnverifiedAnalysis{}, reject("MATH", err)
	}
	out := Summary{
		SuppliedWeightDecimal: supplied.String(), QualifiedWeightDecimal: result.EligibleWeightDecimal,
		ReportingWeightDecimal: result.ReportingWeightDecimal,
		LowerPrice:             result.LowerPrice, UpperPrice: result.UpperPrice,
		RequiresTieRule: result.RequiresTieRule, HasZeroPrice: hasZero,
		Reports: refs,
	}
	validators := make([]ID, 0, len(weights))
	for validator := range weights {
		validators = append(validators, validator)
	}
	sort.Slice(validators, func(i, j int) bool { return bytes.Compare(validators[i][:], validators[j][:]) < 0 })
	out.ValidatorWeights = make([]UnverifiedValidatorWeight, 0, len(validators))
	for _, validator := range validators {
		weight := UnverifiedValidatorWeight{ValidatorID: validator, SuppliedWeightDecimal: weights[validator].String(),
			QualifiedWeightDecimal: "0", ReportingWeightDecimal: "0"}
		if declarations[validator].Qualified {
			weight.QualifiedWeightDecimal = weight.SuppliedWeightDecimal
		}
		if _, found := reportingValidators[validator]; found {
			weight.ReportingWeightDecimal = weight.SuppliedWeightDecimal
		}
		out.ValidatorWeights = append(out.ValidatorWeights, weight)
	}
	sort.Slice(out.Reports, func(i, j int) bool {
		return bytes.Compare(out.Reports[i].ValidatorID[:], out.Reports[j].ValidatorID[:]) < 0
	})
	return UnverifiedAnalysis{summary: &out}, nil
}
