package quoteset_test

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"os"
	"reflect"
	"strconv"
	"sync"
	"testing"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/keyidentity"
	"superfast.local/node/internal/protocol/quotemedian"
	"superfast.local/node/internal/protocol/quotewire"
	quoteproof "superfast.local/node/quote-proof-candidate"
	quoteset "superfast.local/node/quote-set-candidate"
)

type scopeFields struct {
	NetworkID   string `json:"networkIDHex"`
	ChainID     string `json:"chainIDLEHex"`
	Genesis     string `json:"genesisHashHex"`
	Rules       string `json:"rulesDigestHex"`
	Market      string `json:"marketIDHex"`
	MarketEpoch string `json:"marketEpoch"`
	Round       string `json:"round"`
	Height      string `json:"stakeSnapshotHeight"`
	Snapshot    string `json:"stakeSnapshotDigestHex"`
	Unit        string `json:"priceUnitIDHex"`
	Decimals    uint8  `json:"priceDecimals"`
	Observation string `json:"observationScopeIDHex"`
}
type reportFields struct {
	scopeFields
	Source      string `json:"sourceIDHex"`
	SourceEpoch string `json:"sourceEpoch"`
	Instrument  string `json:"sourceInstrumentIDHex"`
	Nonce       string `json:"reportNonce"`
	Validator   string `json:"validatorIDHex"`
	KeyID       string `json:"reporterKeyIDHex"`
	KeyVersion  string `json:"reporterKeyVersion"`
	Price       string `json:"priceLEHex"`
	Commitment  string `json:"observationCommitmentHex"`
	Publish     struct {
		Present bool   `json:"present"`
		Value   string `json:"value"`
	} `json:"sourcePublishTime"`
	Collected string `json:"declaredCollectedAtUnixMillis"`
	From      string `json:"declaredValidFromHeight"`
	Through   string `json:"declaredValidThroughHeight"`
}
type keyFact struct {
	ID     string `json:"id"`
	Scalar string `json:"publicTestScalarDecimal"`
	Public string `json:"publicKeyHex"`
	Proof  string `json:"popHex"`
}
type matchFact struct {
	ID        string       `json:"id"`
	KeyRef    string       `json:"keyRef"`
	Fields    reportFields `json:"reportFields"`
	Raw       string       `json:"rawHex"`
	Signature string       `json:"signatureHex"`
	ReportID  string       `json:"expectedReportIDHex"`
	KeyID     string       `json:"expectedQuoteKeyIDHex"`
}
type positionFact struct {
	ID        string `json:"idHex"`
	Validator string `json:"validatorIDHex"`
	Amount    string `json:"amountDecimal"`
}
type validatorFact struct {
	Validator string `json:"validatorIDHex"`
	KeyID     string `json:"quoteKeyIDHex"`
	Version   string `json:"reporterKeyVersion"`
	Qualified bool   `json:"qualified"`
}
type sourceFact struct {
	ID         string `json:"sourceIDHex"`
	Epoch      string `json:"sourceEpoch"`
	Instrument string `json:"sourceInstrumentIDHex"`
}
type limitFact struct {
	Positions  uint32 `json:"maxPositions"`
	Validators uint32 `json:"maxValidators"`
	Sources    uint32 `json:"maxSources"`
	Reports    uint32 `json:"maxReports"`
}
type weightFact struct {
	Validator string `json:"validatorIDHex"`
	Supplied  string `json:"suppliedWeightDecimal"`
	Qualified string `json:"qualifiedWeightDecimal"`
	Reporting string `json:"reportingWeightDecimal"`
}
type reportRef struct {
	Validator string `json:"validatorIDHex"`
	ID        string `json:"reportIDHex"`
}
type summaryFact struct {
	Supplied  string       `json:"suppliedWeightDecimal"`
	Qualified string       `json:"qualifiedWeightDecimal"`
	Reporting string       `json:"reportingWeightDecimal"`
	Lower     string       `json:"lowerDecimal"`
	Upper     string       `json:"upperDecimal"`
	Tie       bool         `json:"requiresTieRule"`
	Zero      bool         `json:"hasZeroPrice"`
	Weights   []weightFact `json:"validatorWeights"`
	Reports   []reportRef  `json:"reports"`
}
type setFact struct {
	ID         string          `json:"id"`
	Assumption uint8           `json:"assumption"`
	Scope      scopeFields     `json:"scope"`
	Positions  []positionFact  `json:"positions"`
	Validators []validatorFact `json:"validatorDeclarations"`
	Sources    []sourceFact    `json:"sourceDeclarations"`
	MatchRefs  []*string       `json:"matchRefs"`
	Limits     limitFact       `json:"limits"`
	Code       string          `json:"expectedCode"`
	Expected   *summaryFact    `json:"expected"`
}
type corpus struct {
	Format   string         `json:"format"`
	Version  string         `json:"version"`
	Contract map[string]any `json:"contract"`
	Keys     []keyFact      `json:"keys"`
	Matches  []matchFact    `json:"cryptographicMatches"`
	Cases    []setFact      `json:"cases"`
}

var once sync.Once
var fixed corpus
var matches map[string]quoteproof.CryptographicMatch
var initError error

func raw(s string) ([]byte, error) { return hex.DecodeString(s) }
func id(t *testing.T, s string) [32]byte {
	t.Helper()
	var v [32]byte
	b, e := raw(s)
	if e != nil || len(b) != 32 {
		t.Fatal("ID width", e)
	}
	copy(v[:], b)
	return v
}
func integer(t *testing.T, s string) uint64 {
	t.Helper()
	v, e := strconv.ParseUint(s, 10, 64)
	if e != nil {
		t.Fatal(e)
	}
	return v
}
func amount(t *testing.T, s string) quotemedian.Uint256 {
	t.Helper()
	n, ok := new(big.Int).SetString(s, 10)
	if !ok || n.Sign() < 0 || n.BitLen() > 256 {
		t.Fatal("amount")
	}
	var v quotemedian.Uint256
	n.FillBytes(v[:])
	return v
}
func scope(t *testing.T, f scopeFields) quoteset.Scope {
	t.Helper()
	return quoteset.Scope{Network: keyidentity.NetworkContext{NetworkID: id(t, f.NetworkID), ChainIDLE: id(t, f.ChainID), GenesisHash: id(t, f.Genesis)}, RulesDigest: id(t, f.Rules), MarketID: id(t, f.Market), MarketEpoch: integer(t, f.MarketEpoch), Round: integer(t, f.Round), StakeSnapshotHeight: integer(t, f.Height), StakeSnapshotDigest: id(t, f.Snapshot), PriceUnitID: id(t, f.Unit), PriceDecimals: f.Decimals, ObservationScopeID: id(t, f.Observation)}
}
func report(t *testing.T, f reportFields) quotewire.UnverifiedReport {
	t.Helper()
	s := scope(t, f.scopeFields)
	return quotewire.UnverifiedReport{Version: 1, Network: s.Network, RulesDigest: s.RulesDigest, MarketID: s.MarketID, MarketEpoch: s.MarketEpoch, Round: s.Round, StakeSnapshotHeight: s.StakeSnapshotHeight, StakeSnapshotDigest: s.StakeSnapshotDigest, PriceUnitID: s.PriceUnitID, PriceDecimals: s.PriceDecimals, ObservationScopeID: s.ObservationScopeID, SourceID: id(t, f.Source), SourceEpoch: integer(t, f.SourceEpoch), SourceInstrumentID: id(t, f.Instrument), ReportNonce: integer(t, f.Nonce), ValidatorID: id(t, f.Validator), ReporterKeyID: id(t, f.KeyID), ReporterKeyVersion: integer(t, f.KeyVersion), PriceLE: id(t, f.Price), ObservationCommitment: id(t, f.Commitment), SourcePublishTime: quotewire.OptionalUnixMillis{Present: f.Publish.Present, Value: integer(t, f.Publish.Value)}, DeclaredCollectedAtUnixMillis: integer(t, f.Collected), DeclaredValidFromHeight: integer(t, f.From), DeclaredValidThroughHeight: integer(t, f.Through)}
}
func facts(t *testing.T) (corpus, map[string]quoteproof.CryptographicMatch) {
	t.Helper()
	once.Do(func() {
		p := os.Getenv("SUPERFAST_QUOTE_SET_VECTORS")
		if p == "" {
			p = "../../vectors/oracle/quote-set-v0.1.json"
		}
		b, e := os.ReadFile(p)
		if e != nil {
			initError = e
			return
		}
		d := json.NewDecoder(bytes.NewReader(b))
		d.DisallowUnknownFields()
		if e = d.Decode(&fixed); e != nil {
			initError = e
			return
		}
		if d.Decode(new(any)) != io.EOF {
			initError = errors.New("fixture trailer")
			return
		}
		v, e := verify.New(verify.DefaultLimits())
		if e != nil {
			initError = e
			return
		}
		keys := map[string]verify.VerifiedKey{}
		for _, k := range fixed.Keys {
			pub, e := raw(k.Public)
			if e != nil {
				initError = e
				return
			}
			pop, e := raw(k.Proof)
			if e != nil {
				initError = e
				return
			}
			key, e := v.VerifyPoP(pub, pop)
			if e != nil {
				initError = e
				return
			}
			if _, exists := keys[k.ID]; exists || k.ID == "" {
				initError = errors.New("duplicate fixture key")
				return
			}
			keys[k.ID] = key
		}
		matches = map[string]quoteproof.CryptographicMatch{}
		for _, f := range fixed.Matches {
			b, e := raw(f.Raw)
			if e != nil {
				initError = e
				return
			}
			sig, e := raw(f.Signature)
			if e != nil {
				initError = e
				return
			}
			expected := report(t, f.Fields)
			key, ok := keys[f.KeyRef]
			if !ok {
				initError = errors.New("unknown key")
				return
			}
			m, e := quoteproof.VerifyRaw(b, expected.Network, expected.ReporterKeyVersion, key, sig, quoteproof.DefaultLimits())
			if e != nil {
				initError = e
				return
			}
			r, e := m.Report()
			if e != nil || r != expected {
				initError = errors.New("independent full report mismatch")
				return
			}
			rid, e := m.ReportID()
			if e != nil || rid != id(t, f.ReportID) {
				initError = errors.New("independent report ID mismatch")
				return
			}
			kid, e := m.QuoteKeyID()
			if e != nil || kid != id(t, f.KeyID) {
				initError = errors.New("independent key ID mismatch")
				return
			}
			if _, exists := matches[f.ID]; exists || f.ID == "" {
				initError = errors.New("duplicate match ID")
				return
			}
			matches[f.ID] = m
		}
	})
	if initError != nil {
		t.Fatal(initError)
	}
	want := map[string]any{"assumption": float64(1), "hardMaxEachCollection": float64(16384), "scopeFields": []any{"networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex", "marketIDHex", "marketEpoch", "round", "stakeSnapshotHeight", "stakeSnapshotDigestHex", "priceUnitIDHex", "priceDecimals", "observationScopeIDHex"}, "zeroPriceIsSyntax": true, "sharedQuoteKeyIDIsNotProhibited": true, "signatureMessage": "complete canonical SFQUOTE1 raw bytes", "signatureDST": "BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_", "popDST": "BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_", "meaning": "declared qualification/unique labels only; no historical authorization, coverage, tie choice or accepted price"}
	if fixed.Format != "superfast.f6.quote-set-vectors.v1" || fixed.Version != "0.1.0" || !reflect.DeepEqual(fixed.Contract, want) || len(fixed.Keys) != 2 || len(fixed.Matches) != 9 || len(fixed.Cases) != 60 {
		t.Fatal("independent identity/coverage changed")
	}
	seen := map[string]bool{}
	for _, v := range fixed.Cases {
		if seen[v.ID] || v.ID == "" {
			t.Fatal("duplicate case")
		}
		seen[v.ID] = true
	}
	return fixed, matches
}
func input(t *testing.T, f setFact, m map[string]quoteproof.CryptographicMatch) (quoteset.Input, quoteset.Limits) {
	t.Helper()
	in := quoteset.Input{Assumption: quoteset.Assumption(f.Assumption), Scope: scope(t, f.Scope)}
	for _, p := range f.Positions {
		in.Positions = append(in.Positions, quoteset.Position{ID: id(t, p.ID), ValidatorID: id(t, p.Validator), Amount: amount(t, p.Amount)})
	}
	for _, v := range f.Validators {
		in.ValidatorDeclarations = append(in.ValidatorDeclarations, quoteset.ValidatorDeclaration{ValidatorID: id(t, v.Validator), QuoteKeyID: id(t, v.KeyID), ReporterKeyVersion: integer(t, v.Version), Qualified: v.Qualified})
	}
	for _, s := range f.Sources {
		in.SourceDeclarations = append(in.SourceDeclarations, quoteset.SourceDeclaration{SourceID: id(t, s.ID), SourceEpoch: integer(t, s.Epoch), SourceInstrumentID: id(t, s.Instrument)})
	}
	for _, ref := range f.MatchRefs {
		if ref == nil {
			in.Matches = append(in.Matches, quoteproof.CryptographicMatch{})
			continue
		}
		match, ok := m[*ref]
		if !ok {
			t.Fatal("unknown match ref")
		}
		in.Matches = append(in.Matches, match)
	}
	return in, quoteset.Limits{MaxPositions: f.Limits.Positions, MaxValidators: f.Limits.Validators, MaxSources: f.Limits.Sources, MaxReports: f.Limits.Reports}
}
func expected(t *testing.T, f summaryFact) quoteset.Summary {
	t.Helper()
	s := quoteset.Summary{SuppliedWeightDecimal: f.Supplied, QualifiedWeightDecimal: f.Qualified, ReportingWeightDecimal: f.Reporting, LowerPrice: amount(t, f.Lower), UpperPrice: amount(t, f.Upper), RequiresTieRule: f.Tie, HasZeroPrice: f.Zero}
	for _, v := range f.Weights {
		s.ValidatorWeights = append(s.ValidatorWeights, quoteset.UnverifiedValidatorWeight{ValidatorID: id(t, v.Validator), SuppliedWeightDecimal: v.Supplied, QualifiedWeightDecimal: v.Qualified, ReportingWeightDecimal: v.Reporting})
	}
	for _, r := range f.Reports {
		s.Reports = append(s.Reports, quoteset.UnverifiedReportRef{ValidatorID: id(t, r.Validator), ReportID: id(t, r.ID)})
	}
	return s
}
func code(t *testing.T, e error, want string) {
	t.Helper()
	var se *quoteset.Error
	if !errors.As(e, &se) || se.Code != want {
		t.Fatalf("want %s got %v", want, e)
	}
}
func TestIndependentSignedSetFacts(t *testing.T) {
	c, m := facts(t)
	successes := 0
	for _, v := range c.Cases {
		t.Run(v.ID, func(t *testing.T) {
			in, l := input(t, v, m)
			a, e := quoteset.Analyze(in, l)
			if v.Code != "" {
				code(t, e, v.Code)
				if a != (quoteset.UnverifiedAnalysis{}) {
					t.Fatal("partial failed analysis")
				}
				s, se := a.Summary()
				code(t, se, "UNINITIALIZED_ANALYSIS")
				if !reflect.DeepEqual(s, quoteset.Summary{}) {
					t.Fatal("failed summary leaked")
				}
				if v.Code == "MATCH" && errors.Unwrap(e) == nil {
					t.Fatal("lost match cause")
				}
				if v.Expected != nil {
					t.Fatal("rejection fact has expected summary")
				}
				return
			}
			successes++
			if e != nil || v.Expected == nil {
				t.Fatal("independent success rejected", e)
			}
			s, e := a.Summary()
			if e != nil || !reflect.DeepEqual(s, expected(t, *v.Expected)) {
				t.Fatalf("independent complete summary mismatch: %v\n%#v", e, s)
			}
		})
	}
	if successes != 13 {
		t.Fatal("positive coverage", successes)
	}
}
func first(t *testing.T) (quoteset.Input, quoteset.Limits) {
	t.Helper()
	c, m := facts(t)
	for _, v := range c.Cases {
		if v.Code == "" {
			return input(t, v, m)
		}
	}
	t.Fatal("no positive")
	return quoteset.Input{}, quoteset.Limits{}
}
func TestZeroAnalysis(t *testing.T) {
	s, e := (quoteset.UnverifiedAnalysis{}).Summary()
	code(t, e, "UNINITIALIZED_ANALYSIS")
	if !reflect.DeepEqual(s, quoteset.Summary{}) {
		t.Fatal("zero analysis getter")
	}
}
func TestPermutationsKeepDeclaredWeightsAndReports(t *testing.T) {
	in, l := first(t)
	// Use two distinct source declarations so source permutation is exercised.
	// The extra, unused declaration grants no report weight or authority.
	otherSource := in.SourceDeclarations[0]
	otherSource.SourceEpoch++
	in.SourceDeclarations = append(in.SourceDeclarations, otherSource)
	original, e := quoteset.Analyze(in, l)
	if e != nil {
		t.Fatal(e)
	}
	want, _ := original.Summary()
	reverse := func(n int, swap func(int, int)) {
		for i := 0; i < n/2; i++ {
			swap(i, n-1-i)
		}
	}
	reverse(len(in.Positions), func(i, j int) { in.Positions[i], in.Positions[j] = in.Positions[j], in.Positions[i] })
	reverse(len(in.ValidatorDeclarations), func(i, j int) {
		in.ValidatorDeclarations[i], in.ValidatorDeclarations[j] = in.ValidatorDeclarations[j], in.ValidatorDeclarations[i]
	})
	reverse(len(in.SourceDeclarations), func(i, j int) {
		in.SourceDeclarations[i], in.SourceDeclarations[j] = in.SourceDeclarations[j], in.SourceDeclarations[i]
	})
	reverse(len(in.Matches), func(i, j int) { in.Matches[i], in.Matches[j] = in.Matches[j], in.Matches[i] })
	got, e := quoteset.Analyze(in, l)
	if e != nil {
		t.Fatal(e)
	}
	s, _ := got.Summary()
	if !reflect.DeepEqual(s, want) {
		t.Fatal("arrival order changed analysis")
	}
}
func TestRetainedAnalysisCopiesInputsAndOutputs(t *testing.T) {
	in, l := first(t)
	a, e := quoteset.Analyze(in, l)
	if e != nil {
		t.Fatal(e)
	}
	want, _ := a.Summary()
	for i := range in.Positions {
		in.Positions[i] = quoteset.Position{}
	}
	for i := range in.ValidatorDeclarations {
		in.ValidatorDeclarations[i] = quoteset.ValidatorDeclaration{}
	}
	for i := range in.SourceDeclarations {
		in.SourceDeclarations[i] = quoteset.SourceDeclaration{}
	}
	for i := range in.Matches {
		in.Matches[i] = quoteproof.CryptographicMatch{}
	}
	out, _ := a.Summary()
	out.LowerPrice[0] ^= 1
	out.ValidatorWeights[0].SuppliedWeightDecimal = "changed"
	out.ValidatorWeights[0].ValidatorID[0] ^= 1
	out.Reports[0].ReportID[0] ^= 1
	again, e := a.Summary()
	if e != nil || !reflect.DeepEqual(again, want) {
		t.Fatal("aliased retained analysis", e)
	}
}
