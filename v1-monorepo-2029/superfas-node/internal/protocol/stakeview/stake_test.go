package stakeview_test

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"os"
	"reflect"
	"strconv"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/quorumbitmap"
	sv "superfast.local/node/internal/protocol/stakeview"
)

type fixtureAnchor struct {
	NetworkID, ChainIDLE, GenesisHash, Height, RulesDigest, ParentHash string
}
type fixturePosition struct {
	ID, OwnerID, ValidatorID, Amount      string
	ConsensusEligible, GovernanceEligible bool
}
type fixtureKey struct{ ValidatorID, KeyID string }
type fixtureMember struct{ ID, KeyID, Weight string }
type fixtureOwner struct{ OwnerID, Weight string }
type expected struct {
	LedgerHex, SetHex, LedgerDigest, SetDigest   string
	LedgerTotal, ConsensusTotal, GovernanceTotal string
	ConsensusMembers                             []fixtureMember
	GovernanceOwners                             []fixtureOwner
}
type fixture struct {
	ID            string
	Anchor        fixtureAnchor
	Positions     []fixturePosition
	ValidatorKeys []fixtureKey
	Expected      expected
}
type document struct {
	Format, Version, Trust string
	Vectors                []fixture
}

func id(t *testing.T, value string) sv.ID {
	t.Helper()
	raw, err := hex.DecodeString(value)
	if err != nil || len(raw) != 32 || hex.EncodeToString(raw) != value {
		t.Fatal("invalid fixed ID")
	}
	var out sv.ID
	copy(out[:], raw)
	return out
}
func number(t *testing.T, value string) *big.Int {
	t.Helper()
	n, ok := new(big.Int).SetString(value, 10)
	if !ok || n.Sign() < 0 || n.String() != value {
		t.Fatal("invalid fixed integer")
	}
	return n
}
func corpus(t *testing.T) []fixture {
	t.Helper()
	path := os.Getenv("SUPERFAST_STAKE_VECTORS")
	if path == "" {
		path = "../../../../tests/vectors/stake/unique-snapshot-v0.1.json"
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var doc document
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&doc); err != nil {
		t.Fatal(err)
	}
	if doc.Format != "superfast.f2.unique-stake-snapshot-vectors.v1" || doc.Version != sv.Version ||
		doc.Trust != "caller-supplied-unverified-finalized-eligibility" || len(doc.Vectors) != 6 {
		t.Fatal("fixed corpus metadata")
	}
	return doc.Vectors
}
func input(t *testing.T, f fixture) sv.Input {
	t.Helper()
	height, err := strconv.ParseUint(f.Anchor.Height, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	a := f.Anchor
	in := sv.Input{Assumption: sv.CallerSuppliedFinalizedEligibility,
		Anchor: sv.Anchor{NetworkID: id(t, a.NetworkID), ChainIDLE: id(t, a.ChainIDLE),
			GenesisHash: id(t, a.GenesisHash), Height: height, RulesDigest: id(t, a.RulesDigest), ParentHash: id(t, a.ParentHash)}}
	for _, p := range f.Positions {
		in.Positions = append(in.Positions, sv.Position{ID: id(t, p.ID), OwnerID: id(t, p.OwnerID),
			ValidatorID: id(t, p.ValidatorID), Amount: number(t, p.Amount),
			ConsensusEligible: p.ConsensusEligible, GovernanceEligible: p.GovernanceEligible})
	}
	for _, key := range f.ValidatorKeys {
		in.ValidatorKeys = append(in.ValidatorKeys, sv.ValidatorKey{ValidatorID: id(t, key.ValidatorID), KeyID: id(t, key.KeyID)})
	}
	return in
}
func build(t *testing.T, in sv.Input) *sv.UnauthenticatedView {
	t.Helper()
	v, err := sv.Build(in, sv.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	return v
}
func code(t *testing.T, err error, want string) {
	t.Helper()
	var local *sv.Error
	if !errors.As(err, &local) || local.Code != want {
		t.Fatalf("want %s, got %v", want, err)
	}
}
func totals(t *testing.T, v *sv.UnauthenticatedView, ledger, consensus, governance string) {
	t.Helper()
	w, err := v.Totals()
	if err != nil || w.Ledger.String() != ledger || w.Consensus.String() != consensus || w.Governance.String() != governance {
		t.Fatalf("totals %+v %v", w, err)
	}
}

func TestIndependentFixedVectors(t *testing.T) {
	for _, f := range corpus(t) {
		t.Run(f.ID, func(t *testing.T) {
			v := build(t, input(t, f))
			digest, err := v.Commitments()
			if err != nil || digest.LedgerDigest != id(t, f.Expected.LedgerDigest) || digest.SetDigest != id(t, f.Expected.SetDigest) {
				t.Fatal("independent SHA256 commitments", err)
			}
			totals(t, v, f.Expected.LedgerTotal, f.Expected.ConsensusTotal, f.Expected.GovernanceTotal)
			members, err := v.ConsensusMembers()
			if err != nil || len(members) != len(f.Expected.ConsensusMembers) {
				t.Fatal("consensus members", err)
			}
			for i, want := range f.Expected.ConsensusMembers {
				if members[i].ID != id(t, want.ID) || members[i].KeyID != id(t, want.KeyID) || members[i].Weight.String() != want.Weight {
					t.Fatal("consensus order/key/weight")
				}
			}
			owners, err := v.GovernanceOwners()
			if err != nil || len(owners) != len(f.Expected.GovernanceOwners) {
				t.Fatal("governance owners", err)
			}
			for i, want := range f.Expected.GovernanceOwners {
				if owners[i].OwnerID != id(t, want.OwnerID) || owners[i].Weight.String() != want.Weight {
					t.Fatal("governance owner/weight")
				}
			}
			context, err := v.Context()
			if err != nil || context.SetDigest != digest.SetDigest || context.ChainIDLE != id(t, f.Anchor.ChainIDLE) ||
				context.Height != 0x0807060504030201 {
				t.Fatal("full generated context", err)
			}
		})
	}
}

func TestInvalidPositionsAndMappingsReturnNil(t *testing.T) {
	base := corpus(t)[0]
	for _, row := range []struct {
		name, error string
		mutate      func(*sv.Input)
	}{
		{"missing-assumption", "ELIGIBILITY_ASSUMPTION", func(in *sv.Input) { in.Assumption = 0 }},
		{"unknown-assumption", "ELIGIBILITY_ASSUMPTION", func(in *sv.Input) { in.Assumption = 2 }},
		{"empty", "EMPTY_POSITIONS", func(in *sv.Input) { in.Positions = nil }},
		{"nil-amount", "AMOUNT", func(in *sv.Input) { in.Positions[0].Amount = nil }},
		{"zero-amount", "AMOUNT", func(in *sv.Input) { in.Positions[0].Amount.SetInt64(0) }},
		{"negative-amount", "AMOUNT", func(in *sv.Input) { in.Positions[0].Amount.SetInt64(-1) }},
		{"above-u256", "AMOUNT", func(in *sv.Input) { in.Positions[0].Amount.Lsh(big.NewInt(1), 256) }},
		{"no-eligibility", "NO_ELIGIBILITY", func(in *sv.Input) {
			in.Positions[0].ConsensusEligible, in.Positions[0].GovernanceEligible = false, false
		}},
		{"duplicate-identical", "DUPLICATE_POSITION", func(in *sv.Input) { in.Positions = append(in.Positions, in.Positions[0]) }},
		{"duplicate-different-owner", "DUPLICATE_POSITION", func(in *sv.Input) { in.Positions[1].ID = in.Positions[0].ID }},
		{"duplicate-different-validator", "DUPLICATE_POSITION", func(in *sv.Input) { in.Positions[2].ID = in.Positions[0].ID }},
		{"duplicate-disjoint-eligibility", "DUPLICATE_POSITION", func(in *sv.Input) { in.Positions[4].ID = in.Positions[3].ID }},
		{"missing-key", "MISSING_KEY_MAPPING", func(in *sv.Input) { in.ValidatorKeys = in.ValidatorKeys[1:] }},
		{"duplicate-validator", "DUPLICATE_VALIDATOR", func(in *sv.Input) { in.ValidatorKeys = append(in.ValidatorKeys, in.ValidatorKeys[0]) }},
		{"duplicate-key", "DUPLICATE_KEY", func(in *sv.Input) { in.ValidatorKeys[1].KeyID = in.ValidatorKeys[0].KeyID }},
		{"extra-key", "EXTRA_KEY_MAPPING", func(in *sv.Input) {
			in.ValidatorKeys = append(in.ValidatorKeys, sv.ValidatorKey{ValidatorID: in.Positions[4].ValidatorID, KeyID: [32]byte{99}})
		}},
	} {
		t.Run(row.name, func(t *testing.T) {
			in := input(t, base)
			row.mutate(&in)
			v, err := sv.Build(in, sv.DefaultLimits())
			code(t, err, row.error)
			if v != nil {
				t.Fatal("partial view escaped")
			}
		})
	}
}

func TestLocalBudgetsRejectWithoutPruning(t *testing.T) {
	in := input(t, corpus(t)[0])
	for _, l := range []sv.Limits{{}, {65537, 1, 1}, {1, 16385, 1}, {1, 1, 65537}, {1, 1, 0}} {
		v, err := sv.Build(in, l)
		code(t, err, "BUDGET")
		if v != nil {
			t.Fatal("budget partial")
		}
	}
	for _, l := range []sv.Limits{{4, 3, 4}, {5, 2, 4}, {5, 3, 3}} {
		v, err := sv.Build(in, l)
		code(t, err, "LIMIT")
		if v != nil {
			t.Fatal("limit pruned the view")
		}
	}
	// Count limits run before dereferencing invalid amount input.
	in.Positions[0].Amount = nil
	v, err := sv.Build(in, sv.Limits{4, 3, 4})
	code(t, err, "LIMIT")
	if v != nil {
		t.Fatal("resource failure leaked view")
	}
	valid := input(t, corpus(t)[0])
	v, err = sv.Build(valid, sv.Limits{5, 3, 4})
	if err != nil {
		t.Fatal("exact budgets", err)
	}
	totals(t, v, "125", "100", "115")
}

func TestAllCommitmentInputsAreBound(t *testing.T) {
	f := corpus(t)[0]
	before, _ := build(t, input(t, f)).Commitments()
	for _, row := range []struct {
		name   string
		mutate func(*sv.Input)
	}{
		{"network", func(in *sv.Input) { in.Anchor.NetworkID[0] ^= 1 }},
		{"chain", func(in *sv.Input) { in.Anchor.ChainIDLE[31] ^= 128 }},
		{"genesis", func(in *sv.Input) { in.Anchor.GenesisHash[0] ^= 1 }},
		{"height", func(in *sv.Input) { in.Anchor.Height ^= 1 << 63 }},
		{"rules", func(in *sv.Input) { in.Anchor.RulesDigest[0] ^= 1 }},
		{"parent", func(in *sv.Input) { in.Anchor.ParentHash[0] ^= 1 }},
		{"position", func(in *sv.Input) { in.Positions[0].ID[0] ^= 1 }},
		{"owner", func(in *sv.Input) { in.Positions[0].OwnerID[0] ^= 1 }},
		{"validator", func(in *sv.Input) { in.Positions[1].ValidatorID = in.Positions[2].ValidatorID }},
		{"amount", func(in *sv.Input) { in.Positions[0].Amount.Add(in.Positions[0].Amount, big.NewInt(1)) }},
		{"consensus-eligibility", func(in *sv.Input) { in.Positions[0].ConsensusEligible = false }},
		{"governance-eligibility", func(in *sv.Input) { in.Positions[3].GovernanceEligible = true }},
		{"mapping", func(in *sv.Input) { in.ValidatorKeys[0].KeyID[0] ^= 1 }},
	} {
		t.Run(row.name, func(t *testing.T) {
			in := input(t, f)
			row.mutate(&in)
			after, _ := build(t, in).Commitments()
			if before.LedgerDigest == after.LedgerDigest || before.SetDigest == after.SetDigest {
				t.Fatal("unbound commitment input")
			}
		})
	}
}

func TestDistinctViewsAndCompleteConsensusDenominator(t *testing.T) {
	in := input(t, corpus(t)[0])
	v := build(t, in)
	totals(t, v, "125", "100", "115")
	context, _ := v.Context()
	s, err := v.QuorumCandidate()
	if err != nil {
		t.Fatal(err)
	}
	wire, err := quorumbitmap.EncodeSelection(s, context, []quorumbitmap.ID{in.Positions[0].ValidatorID}, 5)
	if err != nil || !bytes.Equal(wire, []byte{1, 0, 0, 0, 1}) {
		t.Fatal("fixed complete-set bitmap", err)
	}
	summary, err := quorumbitmap.Tally(s, context, wire, 5)
	if err != nil || summary.Total.String() != "100" || summary.Selected.String() != "70" || !summary.MeetsWeightThreshold {
		t.Fatal("non-signers disappeared from denominator", err)
	}
	// 60/90 remains insufficient, irrespective of number of stake positions.
	in.Positions[0].Amount.SetInt64(30)
	exact := build(t, in)
	exactContext, _ := exact.Context()
	exactSnapshot, _ := exact.QuorumCandidate()
	exactWire, _ := quorumbitmap.EncodeSelection(exactSnapshot, exactContext, []quorumbitmap.ID{in.Positions[0].ValidatorID}, 5)
	summary, err = quorumbitmap.Tally(exactSnapshot, exactContext, exactWire, 5)
	if err != nil || summary.Total.String() != "90" || summary.Selected.String() != "60" || summary.MeetsWeightThreshold {
		t.Fatal("exact two thirds accepted", err)
	}
	gov := build(t, input(t, corpus(t)[3]))
	totals(t, gov, "25", "0", "25")
	empty, err := gov.QuorumCandidate()
	code(t, err, "EMPTY_CONSENSUS")
	if empty != nil {
		t.Fatal("governance-only substituted consensus")
	}
}

func TestPrincipalSplittingDoesNotCreateWeight(t *testing.T) {
	in := input(t, corpus(t)[0])
	before := build(t, in)
	p := in.Positions[0]
	p.ID[0] = 100
	p.Amount = big.NewInt(20)
	in.Positions[0].Amount.SetInt64(20)
	in.Positions = append(in.Positions, p)
	after := build(t, in)
	totals(t, after, "125", "100", "115")
	bm, _ := before.ConsensusMembers()
	am, _ := after.ConsensusMembers()
	bo, _ := before.GovernanceOwners()
	ao, _ := after.GovernanceOwners()
	if !reflect.DeepEqual(bm, am) || !reflect.DeepEqual(bo, ao) {
		t.Fatal("position count created weight")
	}
	b, _ := before.Commitments()
	a, _ := after.Commitments()
	if b == a {
		t.Fatal("position identity change was not committed")
	}
}

func TestCopiesZeroViewsAndReadOnlyConcurrency(t *testing.T) {
	in := input(t, corpus(t)[0])
	v := build(t, in)
	context, _ := v.Context()
	digest, _ := v.Commitments()
	in.Positions[0].Amount.SetInt64(999)
	in.Positions[0].ID[0] = 77
	in.ValidatorKeys[0].KeyID[0] = 88
	members, _ := v.ConsensusMembers()
	owners, _ := v.GovernanceOwners()
	w, _ := v.Totals()
	members[0].Weight.SetInt64(1)
	members[0].KeyID[0] = 55
	owners[0].Weight.SetInt64(2)
	w.Ledger.SetInt64(0)
	w.Consensus.SetInt64(0)
	w.Governance.SetInt64(0)
	totals(t, v, "125", "100", "115")
	context.SetDigest[0] ^= 1
	digest.SetDigest[0] ^= 1
	actualContext, _ := v.Context()
	actualDigest, _ := v.Commitments()
	if actualContext.SetDigest == context.SetDigest || actualDigest.SetDigest == digest.SetDigest {
		t.Fatal("context or digest alias")
	}
	for _, bad := range []*sv.UnauthenticatedView{nil, new(sv.UnauthenticatedView)} {
		c, err := bad.Context()
		code(t, err, "VIEW")
		if c != (contextwire.Context{}) {
			t.Fatal("partial context")
		}
		d, err := bad.Commitments()
		code(t, err, "VIEW")
		if d != (sv.Commitments{}) {
			t.Fatal("partial commitments")
		}
		m, err := bad.ConsensusMembers()
		code(t, err, "VIEW")
		if m != nil {
			t.Fatal("partial members")
		}
		o, err := bad.GovernanceOwners()
		code(t, err, "VIEW")
		if o != nil {
			t.Fatal("partial owners")
		}
		w, err := bad.Totals()
		code(t, err, "VIEW")
		if w.Ledger != nil || w.Consensus != nil || w.Governance != nil {
			t.Fatal("partial weights")
		}
		s, err := bad.QuorumCandidate()
		code(t, err, "VIEW")
		if s != nil {
			t.Fatal("partial snapshot")
		}
	}
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 16 {
				weights, err := v.Totals()
				if err != nil || weights.Consensus.String() != "100" || weights.Governance.String() != "115" {
					t.Error("read-only totals", err)
				}
				weights.Consensus.SetInt64(0)
				members, err := v.ConsensusMembers()
				if err != nil || members[0].Weight.String() != "70" {
					t.Error("read-only members", err)
				}
				members[0].Weight.SetInt64(0)
				candidate, err := v.QuorumCandidate()
				if err != nil || candidate == nil {
					t.Error("read-only candidate", err)
				}
			}
		}()
	}
	wg.Wait()
}
