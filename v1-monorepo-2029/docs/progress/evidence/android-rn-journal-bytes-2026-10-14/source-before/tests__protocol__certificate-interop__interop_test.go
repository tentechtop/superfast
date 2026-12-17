// These integration tests connect offline candidates only. Supplied context,
// member IDs, key IDs, key mappings and weights are unauthenticated assumptions.
// Passing this helper does not establish historical authority, a valid protocol
// QC, HotStuff-2 finality, ledger execution or permission to use funds.
package certificateinterop

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"sort"
	"testing"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/certwire"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

type keyVector struct {
	ID           string `json:"id"`
	PublicKeyHex string `json:"publicKeyHex"`
	PoPHex       string `json:"popHex"`
}

type memberVector struct {
	IDHex    string      `json:"idHex"`
	KeyIDHex string      `json:"keyIDHex"`
	KeyID    string      `json:"keyId"`
	Weight   json.Number `json:"weight"`
}

type certificateCase struct {
	ID              string `json:"id"`
	Kind            string `json:"kind"`
	Hex             string `json:"hex"`
	Accepted        bool   `json:"accepted"`
	ExpectedFailure string `json:"expectedFailure"`
	WeightProfile   string `json:"weightProfile"`
}

type corpus struct {
	Format     string            `json:"format"`
	Version    string            `json:"version"`
	PrepareHex string            `json:"prepareHex"`
	CommitHex  string            `json:"commitHex"`
	ExitHex    string            `json:"exitHex"`
	Members    []memberVector    `json:"members"`
	Keys       []keyVector       `json:"keys"`
	Cases      []certificateCase `json:"cases"`
}

type member struct {
	ID, KeyID quorumbitmap.ID
	key       keyVector
	weight    *big.Int
}

type fixture struct {
	context contextwire.Context
	members []member // Supplied order never defines the canonical signer index.
	cases   []certificateCase
}

func canonicalMembers(members []member) []member {
	ordered := append([]member{}, members...)
	sort.Slice(ordered, func(i, j int) bool {
		return bytes.Compare(ordered[i].ID[:], ordered[j].ID[:]) < 0
	})
	return ordered
}

func decodeHex(t *testing.T, value string) []byte {
	t.Helper()
	b, err := hex.DecodeString(value)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func decodeID(t *testing.T, value string) quorumbitmap.ID {
	t.Helper()
	b := decodeHex(t, value)
	if len(b) != 32 {
		t.Fatal("fixture member/key ID must have exactly 32 bytes")
	}
	var id quorumbitmap.ID
	copy(id[:], b)
	return id
}

func loadFixture(t *testing.T) fixture {
	t.Helper()
	path := os.Getenv("SUPERFAST_CERTIFICATE_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "vectors", "cryptography", "bls", "certificate-v0.1.json")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err) // A missing fixed independent corpus must fail, never skip.
	}
	var c corpus
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	if c.Format != "superfast.f2.certificate-interop-vectors.v1" || c.Version != "0.1.0" ||
		len(c.Members) != 4 || len(c.Keys) != 5 || len(c.Cases) == 0 {
		t.Fatal("missing, incompatible or incomplete certificate corpus")
	}
	p, err := contextwire.DecodePrepare(decodeHex(t, c.PrepareHex))
	if err != nil {
		t.Fatal("fixture PREPARE:", err)
	}
	commit, err := contextwire.DecodeCommit(decodeHex(t, c.CommitHex))
	if err != nil || commit.Context != p.Context {
		t.Fatal("fixture COMMIT context:", err)
	}
	exit, err := contextwire.DecodeExit(decodeHex(t, c.ExitHex))
	if err != nil || exit.Context != p.Context {
		t.Fatal("fixture EXIT context:", err)
	}
	keyRows := make(map[string]keyVector, len(c.Keys))
	for _, row := range c.Keys {
		if row.ID == "" {
			t.Fatal("empty fixture key name")
		}
		if _, duplicate := keyRows[row.ID]; duplicate {
			t.Fatal("duplicate fixture key name")
		}
		keyRows[row.ID] = row
	}
	f := fixture{context: p.Context, cases: c.Cases}
	for _, row := range c.Members {
		weight, ok := new(big.Int).SetString(string(row.Weight), 10)
		if !ok || weight.Sign() <= 0 {
			t.Fatal("invalid fixture integer weight")
		}
		key, found := keyRows[row.KeyID]
		if !found {
			t.Fatal("missing fixture member key")
		}
		f.members = append(f.members, member{
			ID: decodeID(t, row.IDHex), KeyID: decodeID(t, row.KeyIDHex), key: key, weight: weight,
		})
	}
	f.members = canonicalMembers(f.members)
	// Validate the complete supplied fixture set, including duplicate ID/KeyID.
	if _, err := f.snapshot(""); err != nil {
		t.Fatal("fixture snapshot:", err)
	}
	return f
}

func (f fixture) snapshot(profile string) (*quorumbitmap.Snapshot, error) {
	if profile != "" && profile != "exactTwoThirds" {
		return nil, fmt.Errorf("unknown fixture weight profile %q", profile)
	}
	members := make([]quorumbitmap.Member, len(f.members))
	for i, row := range canonicalMembers(f.members) {
		weight := new(big.Int).Set(row.weight)
		if profile == "exactTwoThirds" && i == 0 {
			weight.SetInt64(30)
		}
		members[i] = quorumbitmap.Member{ID: row.ID, KeyID: row.KeyID, Weight: weight}
	}
	return quorumbitmap.NewSnapshot(f.context, members)
}

// validateStage authenticates only this supplied offline stage. Every caller
// first ran certwire Decode, so bitmap bytes are canonical and fully bounded.
func validateStage(f fixture, snapshot *quorumbitmap.Snapshot, verifier *verify.Verifier,
	bitmapWire, rawMessage, signature []byte) (string, error) {
	tally, err := quorumbitmap.Tally(snapshot, f.context, bitmapWire, certwire.DefaultLimits().MaxBitmapWireBytes)
	if err != nil {
		return "syntax", err
	}
	if !tally.MeetsWeightThreshold {
		return "weight", fmt.Errorf("strict 3*selected > 2*total failed (%s/%s)", tally.Selected, tally.Total)
	}
	bitmap := bitmapWire[4:] // Tally checked the exact Borsh prefix/full size.
	keys := make([]verify.VerifiedKey, 0, tally.SignerCount)
	for i, row := range canonicalMembers(f.members) {
		if bitmap[i/8]&(byte(1)<<uint(i%8)) == 0 {
			continue
		}
		keyBytes, err := hex.DecodeString(row.key.PublicKeyHex)
		if err != nil {
			return "crypto", err
		}
		proofBytes, err := hex.DecodeString(row.key.PoPHex)
		if err != nil {
			return "crypto", err
		}
		key, err := verifier.VerifyPoP(keyBytes, proofBytes)
		if err != nil {
			return "crypto", fmt.Errorf("selected key PoP: %w", err)
		}
		keys = append(keys, key)
	}
	if uint64(len(keys)) != tally.SignerCount {
		return "syntax", fmt.Errorf("selected key count differs from canonical tally")
	}
	if err := verifier.FastAggregateVerify(keys, rawMessage, signature); err != nil {
		return "crypto", err
	}
	return "none", nil
}

// validateCertificate is a test-only connective helper, not a VerifiedQC API.
// QC2 independently authenticates its inline PREPARE stage and COMMIT stage.
func validateCertificate(f fixture, snapshot *quorumbitmap.Snapshot, verifier *verify.Verifier,
	kind string, wire []byte) (string, error) {
	limits := certwire.DefaultLimits()
	switch kind {
	case "qc1":
		q, err := certwire.DecodeQC1(wire, snapshot, f.context, limits)
		if err != nil {
			return "syntax", err
		}
		message, err := contextwire.EncodePrepare(q.Prepare)
		if err != nil {
			return "syntax", err
		}
		return validateStage(f, snapshot, verifier, q.BitmapWire, message, q.AggregateSignature[:])
	case "qc2":
		q, err := certwire.DecodeQC2(wire, snapshot, f.context, limits)
		if err != nil {
			return "syntax", err
		}
		prepareMessage, err := contextwire.EncodePrepare(q.QC1.Prepare)
		if err != nil {
			return "syntax", err
		}
		failure, err := validateStage(f, snapshot, verifier, q.QC1.BitmapWire, prepareMessage, q.QC1.AggregateSignature[:])
		if err != nil {
			return failure, fmt.Errorf("inline QC1: %w", err)
		}
		commitMessage, err := contextwire.EncodeCommit(q.Commit)
		if err != nil {
			return "syntax", err
		}
		return validateStage(f, snapshot, verifier, q.BitmapWire, commitMessage, q.AggregateSignature[:])
	case "tc":
		q, err := certwire.DecodeTC(wire, snapshot, f.context, limits)
		if err != nil {
			return "syntax", err
		}
		message, err := contextwire.EncodeExit(q.Exit)
		if err != nil {
			return "syntax", err
		}
		return validateStage(f, snapshot, verifier, q.BitmapWire, message, q.AggregateSignature[:])
	default:
		return "syntax", fmt.Errorf("unknown fixture certificate kind %q", kind)
	}
}

func newVerifier(t *testing.T) *verify.Verifier {
	t.Helper()
	v, err := verify.New(verify.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func TestFixedCertificateInteropVectors(t *testing.T) {
	f := loadFixture(t)
	v := newVerifier(t)
	seen := make(map[string]bool)
	acceptedKinds := make(map[string]bool)
	rejectedCategories := make(map[string]bool)
	for _, row := range f.cases {
		if row.ID == "" || seen[row.ID] {
			t.Fatal("empty or duplicate certificate case ID")
		}
		seen[row.ID] = true
		switch row.ExpectedFailure {
		case "none", "syntax", "weight", "crypto":
		default:
			t.Fatal("unknown expected failure category")
		}
		if row.Accepted != (row.ExpectedFailure == "none") {
			t.Fatal("inconsistent fixture acceptance/failure category")
		}
		if row.Accepted {
			acceptedKinds[row.Kind] = true
		} else {
			rejectedCategories[row.ExpectedFailure] = true
		}
		t.Run(row.ID, func(t *testing.T) {
			snapshot, err := f.snapshot(row.WeightProfile)
			if err != nil {
				t.Fatal(err)
			}
			wire := decodeHex(t, row.Hex)
			before := bytes.Clone(wire)
			failure, err := validateCertificate(f, snapshot, v, row.Kind, wire)
			if (err == nil) != row.Accepted || failure != row.ExpectedFailure {
				t.Fatalf("want accepted=%v failure=%s; got failure=%s error=%v", row.Accepted, row.ExpectedFailure, failure, err)
			}
			if !bytes.Equal(before, wire) {
				t.Fatal("certificate processing mutated caller wire")
			}
		})
	}
	for _, kind := range []string{"qc1", "qc2", "tc"} {
		if !acceptedKinds[kind] {
			t.Fatalf("corpus lacks accepted %s", kind)
		}
	}
	for _, category := range []string{"syntax", "weight", "crypto"} {
		if !rejectedCategories[category] {
			t.Fatalf("corpus lacks rejected %s cases", category)
		}
	}
}

func TestFullDenominatorAndExactlyTwoThirds(t *testing.T) {
	f := loadFixture(t)
	for _, row := range []struct {
		profile                 string
		expectedTotal, selected int64
		passes                  bool
	}{
		{"", 100, 70, true}, {"exactTwoThirds", 90, 60, false},
	} {
		snapshot, err := f.snapshot(row.profile)
		if err != nil {
			t.Fatal(err)
		}
		wire, err := quorumbitmap.EncodeSelection(snapshot, f.context,
			[]quorumbitmap.ID{f.members[0].ID, f.members[1].ID}, certwire.DefaultLimits().MaxBitmapWireBytes)
		if err != nil {
			t.Fatal(err)
		}
		summary, err := quorumbitmap.Tally(snapshot, f.context, wire, certwire.DefaultLimits().MaxBitmapWireBytes)
		if err != nil || summary.Total.Cmp(big.NewInt(row.expectedTotal)) != 0 ||
			summary.Selected.Cmp(big.NewInt(row.selected)) != 0 || summary.MeetsWeightThreshold != row.passes {
			t.Fatalf("complete denominator/exact threshold differs: %+v %v", summary, err)
		}
	}
}

func TestShuffledMemberInputPreservesCertificateResults(t *testing.T) {
	f := loadFixture(t)
	f.members = append([]member{}, f.members...)
	for i, j := 0, len(f.members)-1; i < j; i, j = i+1, j-1 {
		f.members[i], f.members[j] = f.members[j], f.members[i]
	}
	v := newVerifier(t)
	for _, row := range f.cases {
		t.Run(row.ID, func(t *testing.T) {
			snapshot, err := f.snapshot(row.WeightProfile)
			if err != nil {
				t.Fatal(err)
			}
			failure, err := validateCertificate(f, snapshot, v, row.Kind, decodeHex(t, row.Hex))
			if (err == nil) != row.Accepted || failure != row.ExpectedFailure {
				t.Fatalf("canonical member order changed: want accepted=%v failure=%s; got %s %v", row.Accepted, row.ExpectedFailure, failure, err)
			}
		})
	}
}

func TestSelectedPoPIsRequiredAndUnselectedKeyIsNotASigner(t *testing.T) {
	f := loadFixture(t)
	v := newVerifier(t)
	var valid certificateCase
	found := false
	for _, row := range f.cases {
		if row.Accepted && row.Kind == "qc1" && row.WeightProfile == "" {
			valid, found = row, true
			break
		}
	}
	if !found {
		t.Fatal("missing accepted normal QC1")
	}
	snapshot, err := f.snapshot("")
	if err != nil {
		t.Fatal(err)
	}
	wire := decodeHex(t, valid.Hex)
	decoded, err := certwire.DecodeQC1(wire, snapshot, f.context, certwire.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	selected, unselected := -1, -1
	for i := range f.members {
		if decoded.BitmapWire[4+i/8]&(byte(1)<<uint(i%8)) != 0 && selected < 0 {
			selected = i
		} else if decoded.BitmapWire[4+i/8]&(byte(1)<<uint(i%8)) == 0 && unselected < 0 {
			unselected = i
		}
	}
	if selected < 0 || unselected < 0 {
		t.Fatal("accepted QC1 must contain selected and unselected members")
	}
	summary, err := quorumbitmap.Tally(snapshot, f.context, decoded.BitmapWire, certwire.DefaultLimits().MaxBitmapWireBytes)
	if err != nil || summary.Total.Cmp(big.NewInt(100)) != 0 || summary.SignerCount >= uint64(len(f.members)) {
		t.Fatalf("unselected offline members must stay in full denominator: %+v %v", summary, err)
	}
	badSelected := f
	badSelected.members = append([]member{}, f.members...)
	badSelected.members[selected].key.PoPHex = ""
	failure, err := validateCertificate(badSelected, snapshot, v, "qc1", wire)
	if err == nil || failure != "crypto" {
		t.Fatalf("selected key lacking PoP was accepted: %s %v", failure, err)
	}
	badUnselected := f
	badUnselected.members = append([]member{}, f.members...)
	badUnselected.members[unselected].key.PoPHex = ""
	if failure, err := validateCertificate(badUnselected, snapshot, v, "qc1", wire); err != nil || failure != "none" {
		t.Fatalf("unselected member became a signer: %s %v", failure, err)
	}
}
