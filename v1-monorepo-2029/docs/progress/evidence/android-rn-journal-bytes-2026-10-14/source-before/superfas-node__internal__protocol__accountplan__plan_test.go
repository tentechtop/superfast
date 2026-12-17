package accountplan

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/keyidentity"
)

type scopeWire struct {
	NetworkIDHex   string `json:"networkIDHex"`
	ChainIDLEHex   string `json:"chainIDLEHex"`
	GenesisHashHex string `json:"genesisHashHex"`
	RulesDigestHex string `json:"rulesDigestHex"`
	Height         string `json:"height"`
}
type accountWire struct {
	AddressHex   string `json:"addressHex"`
	Category     uint8  `json:"category"`
	Presence     uint8  `json:"presence"`
	BalanceLEHex string `json:"balanceLEHex"`
	NextNonce    string `json:"nextNonce"`
	Generation   string `json:"generation"`
}
type parametersWire struct {
	MinimumBalanceLEHex string `json:"minimumBalanceLEHex"`
	MaxValidSpan        string `json:"maxValidSpan"`
	MaxTxUnits          string `json:"maxTxUnits"`
	TransferUnits       string `json:"transferUnits"`
	CloseUnits          string `json:"closeUnits"`
	UnitPriceLEHex      string `json:"unitPriceLEHex"`
}
type projectionWire struct {
	RawHex               string         `json:"rawHex"`
	Scope                scopeWire      `json:"scope"`
	Parameters           parametersWire `json:"parameters"`
	SenderBefore         accountWire    `json:"senderBefore"`
	SenderAfter          accountWire    `json:"senderAfter"`
	RecipientBefore      accountWire    `json:"recipientBefore"`
	RecipientAfter       accountWire    `json:"recipientAfter"`
	SenderClassBefore    GivenClass     `json:"senderClassBefore"`
	SenderClassAfter     GivenClass     `json:"senderClassAfter"`
	RecipientClassBefore GivenClass     `json:"recipientClassBefore"`
	RecipientClassAfter  GivenClass     `json:"recipientClassAfter"`
	UnitsCharged         string         `json:"unitsCharged"`
	FeeDebitLEHex        string         `json:"feeDebitLEHex"`
	TransferredLEHex     string         `json:"transferredLEHex"`
	Meaning              string         `json:"meaning"`
	Trust                string         `json:"trust"`
	Applied              bool           `json:"applied"`
	SignatureVerified    bool           `json:"signatureVerified"`
}
type planCase struct {
	ID         string         `json:"id"`
	RawHex     string         `json:"rawHex"`
	Scope      scopeWire      `json:"scope"`
	Sender     accountWire    `json:"sender"`
	Recipient  accountWire    `json:"recipient"`
	Parameters parametersWire `json:"parameters"`
	Expected   struct {
		OK         bool            `json:"ok"`
		ErrorCode  *string         `json:"errorCode"`
		Projection *projectionWire `json:"projection"`
	} `json:"expected"`
}
type classificationCase struct {
	ID                  string      `json:"id"`
	Account             accountWire `json:"account"`
	MinimumBalanceLEHex string      `json:"minimumBalanceLEHex"`
	Expected            struct {
		OK        bool        `json:"ok"`
		ErrorCode *string     `json:"errorCode"`
		Class     *GivenClass `json:"class"`
	} `json:"expected"`
}
type corpus struct {
	Version         string               `json:"version"`
	Contract        string               `json:"contract"`
	GeneratedAtUTC  string               `json:"generatedAtUtc"`
	CandidateOnly   bool                 `json:"candidateOnly"`
	SourceInputs    []sourceBinding      `json:"sourceInputs"`
	Cases           []planCase           `json:"cases"`
	Classifications []classificationCase `json:"classifications"`
}
type sourceBinding struct {
	Path   string `json:"path"`
	Bytes  uint64 `json:"bytes"`
	SHA256 string `json:"sha256"`
}

func keys(t *testing.T, raw json.RawMessage, required ...string) map[string]json.RawMessage {
	t.Helper()
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		t.Fatalf("invalid object: %v", err)
	}
	if len(fields) != len(required) {
		t.Fatalf("object keys count %d, require %d", len(fields), len(required))
	}
	for _, name := range required {
		value, found := fields[name]
		if !found {
			t.Fatalf("missing required key %q", name)
		}
		if bytes.Equal(bytes.TrimSpace(value), []byte("null")) && name != "errorCode" && name != "projection" && name != "class" {
			t.Fatalf("null required key %q", name)
		}
	}
	return fields
}
func scopeKeys(t *testing.T, raw json.RawMessage) {
	keys(t, raw, "networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex", "height")
}
func accountKeys(t *testing.T, raw json.RawMessage) {
	keys(t, raw, "addressHex", "category", "presence", "balanceLEHex", "nextNonce", "generation")
}
func parameterKeys(t *testing.T, raw json.RawMessage) {
	keys(t, raw, "minimumBalanceLEHex", "maxValidSpan", "maxTxUnits", "transferUnits", "closeUnits", "unitPriceLEHex")
}
func projectionKeys(t *testing.T, raw json.RawMessage) {
	fields := keys(t, raw, "rawHex", "scope", "parameters", "senderBefore", "senderAfter", "recipientBefore", "recipientAfter", "senderClassBefore", "senderClassAfter", "recipientClassBefore", "recipientClassAfter", "unitsCharged", "feeDebitLEHex", "transferredLEHex", "meaning", "trust", "applied", "signatureVerified")
	scopeKeys(t, fields["scope"])
	parameterKeys(t, fields["parameters"])
	for _, name := range []string{"senderBefore", "senderAfter", "recipientBefore", "recipientAfter"} {
		accountKeys(t, fields[name])
	}
}

func loadCorpus(t *testing.T) corpus {
	t.Helper()
	path := os.Getenv("SUPERFAST_ACCOUNT_PLAN_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "..", "..", "tests", "vectors", "transactions", "account-plan-v0.1.json")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	fields := keys(t, raw, "version", "contract", "generatedAtUtc", "candidateOnly", "sourceInputs", "cases", "classifications")
	var sources []json.RawMessage
	if err := json.Unmarshal(fields["sourceInputs"], &sources); err != nil {
		t.Fatal(err)
	}
	for _, source := range sources {
		keys(t, source, "path", "bytes", "sha256")
	}
	var cases []json.RawMessage
	if err := json.Unmarshal(fields["cases"], &cases); err != nil {
		t.Fatal(err)
	}
	for _, rawCase := range cases {
		f := keys(t, rawCase, "id", "rawHex", "scope", "sender", "recipient", "parameters", "expected")
		scopeKeys(t, f["scope"])
		accountKeys(t, f["sender"])
		accountKeys(t, f["recipient"])
		parameterKeys(t, f["parameters"])
		e := keys(t, f["expected"], "ok", "errorCode", "projection")
		if !bytes.Equal(bytes.TrimSpace(e["projection"]), []byte("null")) {
			projectionKeys(t, e["projection"])
		}
	}
	if err := json.Unmarshal(fields["classifications"], &cases); err != nil {
		t.Fatal(err)
	}
	for _, rawCase := range cases {
		f := keys(t, rawCase, "id", "account", "minimumBalanceLEHex", "expected")
		accountKeys(t, f["account"])
		keys(t, f["expected"], "ok", "errorCode", "class")
	}
	var c corpus
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&c); err != nil {
		t.Fatal(err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		t.Fatalf("extra corpus data: %v", err)
	}
	if c.Version != Version || c.Contract != "account-plan-candidate/0.1.0" || len(c.Cases) < 50 || len(c.Classifications) < 12 {
		t.Fatal("corpus contract/count mismatch")
	}
	if _, err := time.Parse(time.RFC3339Nano, c.GeneratedAtUTC); err != nil || !strings.HasSuffix(c.GeneratedAtUTC, "Z") || !c.CandidateOnly {
		t.Fatal("invalid corpus generation/candidate metadata")
	}
	if len(c.SourceInputs) != 2 {
		t.Fatal("source input count")
	}
	seenSources := make(map[string]bool)
	for _, binding := range c.SourceInputs {
		name := filepath.Base(strings.ReplaceAll(binding.Path, "\\", "/"))
		if seenSources[name] {
			t.Fatal("duplicate source input")
		}
		seenSources[name] = true
		var env string
		switch name {
		case "account-plan-candidate.md":
			env = "SUPERFAST_ACCOUNT_PLAN_CONTRACT"
		case "account-wire-candidate.md":
			env = "SUPERFAST_ACCOUNT_WIRE_CONTRACT"
		default:
			t.Fatalf("unknown source input %q", name)
		}
		local := os.Getenv(env)
		if local == "" {
			local = filepath.Join("..", "..", "..", "..", "docs", "protocol-freeze", name)
		}
		data, err := os.ReadFile(local)
		if err != nil {
			t.Fatal(err)
		}
		hash := sha256.Sum256(data)
		if uint64(len(data)) != binding.Bytes || hex.EncodeToString(hash[:]) != binding.SHA256 {
			t.Fatalf("source input drift %s", name)
		}
	}
	ids := make(map[string]bool)
	for _, v := range c.Cases {
		if v.ID == "" || ids[v.ID] {
			t.Fatalf("empty/duplicate plan id %q", v.ID)
		}
		ids[v.ID] = true
		if v.Expected.OK != (v.Expected.ErrorCode == nil && v.Expected.Projection != nil) || (!v.Expected.OK && (v.Expected.ErrorCode == nil || v.Expected.Projection != nil)) {
			t.Fatalf("inconsistent expected plan %s", v.ID)
		}
		if v.Expected.Projection != nil {
			validateProjection(t, *v.Expected.Projection)
		}
	}
	for _, v := range c.Classifications {
		if v.ID == "" || ids[v.ID] {
			t.Fatalf("empty/duplicate class id %q", v.ID)
		}
		ids[v.ID] = true
		if v.Expected.OK != (v.Expected.ErrorCode == nil && v.Expected.Class != nil) || (!v.Expected.OK && (v.Expected.ErrorCode == nil || v.Expected.Class != nil)) {
			t.Fatalf("inconsistent expected class %s", v.ID)
		}
	}
	return c
}

func rawHex(t *testing.T, s string, width int) []byte {
	t.Helper()
	b, err := hex.DecodeString(s)
	if err != nil || hex.EncodeToString(b) != s || (width >= 0 && len(b) != width) {
		t.Fatalf("noncanonical hex/width %d: %v", width, err)
	}
	return b
}
func value32(t *testing.T, s string) (out [32]byte) { copy(out[:], rawHex(t, s, 32)); return }
func value20(t *testing.T, s string) (out [20]byte) { copy(out[:], rawHex(t, s, 20)); return }
func u64(t *testing.T, s string) uint64 {
	t.Helper()
	n, err := strconv.ParseUint(s, 10, 64)
	if err != nil || strconv.FormatUint(n, 10) != s {
		t.Fatalf("noncanonical u64 %q: %v", s, err)
	}
	return n
}
func (w scopeWire) value(t *testing.T) Scope {
	return Scope{Network: keyidentity.NetworkContext{NetworkID: value32(t, w.NetworkIDHex), ChainIDLE: value32(t, w.ChainIDLEHex), GenesisHash: value32(t, w.GenesisHashHex)}, RulesDigest: value32(t, w.RulesDigestHex), Height: u64(t, w.Height)}
}
func (w accountWire) value(t *testing.T) Account {
	return Account{Address: value20(t, w.AddressHex), Category: w.Category, Presence: w.Presence, BalanceLE: value32(t, w.BalanceLEHex), NextNonce: u64(t, w.NextNonce), Generation: u64(t, w.Generation)}
}
func (w parametersWire) value(t *testing.T) Parameters {
	return Parameters{MinimumBalanceLE: value32(t, w.MinimumBalanceLEHex), MaxValidSpan: u64(t, w.MaxValidSpan), MaxTxUnits: u64(t, w.MaxTxUnits), TransferUnits: u64(t, w.TransferUnits), CloseUnits: u64(t, w.CloseUnits), UnitPriceLE: value32(t, w.UnitPriceLEHex)}
}
func validateProjection(t *testing.T, w projectionWire) {
	t.Helper()
	rawHex(t, w.RawHex, -1)
	w.Scope.value(t)
	w.Parameters.value(t)
	w.SenderBefore.value(t)
	w.SenderAfter.value(t)
	w.RecipientBefore.value(t)
	w.RecipientAfter.value(t)
	u64(t, w.UnitsCharged)
	value32(t, w.FeeDebitLEHex)
	value32(t, w.TransferredLEHex)
	for _, c := range []GivenClass{w.SenderClassBefore, w.SenderClassAfter, w.RecipientClassBefore, w.RecipientClassAfter} {
		if c != Nonexistent && c != Active && c != Closed && c != Insufficient {
			t.Fatalf("unknown expected class %q", c)
		}
	}
	if w.Meaning != "candidate_plan" || w.Trust != "unverified_given_state" || w.Applied || w.SignatureVerified {
		t.Fatal("expected projection elevates trust/capability")
	}
}
func scopeView(s Scope) scopeWire {
	return scopeWire{hex.EncodeToString(s.Network.NetworkID[:]), hex.EncodeToString(s.Network.ChainIDLE[:]), hex.EncodeToString(s.Network.GenesisHash[:]), hex.EncodeToString(s.RulesDigest[:]), strconv.FormatUint(s.Height, 10)}
}
func accountView(a Account) accountWire {
	return accountWire{hex.EncodeToString(a.Address[:]), a.Category, a.Presence, hex.EncodeToString(a.BalanceLE[:]), strconv.FormatUint(a.NextNonce, 10), strconv.FormatUint(a.Generation, 10)}
}
func parameterView(p Parameters) parametersWire {
	return parametersWire{hex.EncodeToString(p.MinimumBalanceLE[:]), strconv.FormatUint(p.MaxValidSpan, 10), strconv.FormatUint(p.MaxTxUnits, 10), strconv.FormatUint(p.TransferUnits, 10), strconv.FormatUint(p.CloseUnits, 10), hex.EncodeToString(p.UnitPriceLE[:])}
}
func projectionView(p Projection) projectionWire {
	return projectionWire{RawHex: hex.EncodeToString(p.Raw), Scope: scopeView(p.Scope), Parameters: parameterView(p.Parameters), SenderBefore: accountView(p.SenderBefore), SenderAfter: accountView(p.SenderAfter), RecipientBefore: accountView(p.RecipientBefore), RecipientAfter: accountView(p.RecipientAfter), SenderClassBefore: p.SenderClassBefore, SenderClassAfter: p.SenderClassAfter, RecipientClassBefore: p.RecipientClassBefore, RecipientClassAfter: p.RecipientClassAfter, UnitsCharged: strconv.FormatUint(p.UnitsCharged, 10), FeeDebitLEHex: hex.EncodeToString(p.FeeDebitLE[:]), TransferredLEHex: hex.EncodeToString(p.TransferredLE[:]), Meaning: p.Meaning, Trust: p.Trust, Applied: p.Applied, SignatureVerified: p.SignatureVerified}
}
func errorCode(t *testing.T, err error, want *string) {
	t.Helper()
	if want == nil {
		if err != nil {
			t.Fatalf("unexpected error %v", err)
		}
		return
	}
	e, ok := err.(*Error)
	if !ok || e.Code != *want || e.Error() != "accountplan: "+*want {
		t.Fatalf("error %v, want fixed %q", err, *want)
	}
}
func caseInput(t *testing.T, v planCase) ([]byte, GivenSnapshot, Parameters) {
	return rawHex(t, v.RawHex, -1), GivenSnapshot{Scope: v.Scope.value(t), Sender: v.Sender.value(t), Recipient: v.Recipient.value(t)}, v.Parameters.value(t)
}

func TestIndependentPlanFacts(t *testing.T) {
	c := loadCorpus(t)
	positive, refused := 0, 0
	for _, v := range c.Cases {
		t.Run(v.ID, func(t *testing.T) {
			raw, given, params := caseInput(t, v)
			beforeRaw, beforeGiven, beforeParams := append([]byte(nil), raw...), given, params
			p, err := Plan(raw, given, params)
			errorCode(t, err, v.Expected.ErrorCode)
			if !bytes.Equal(raw, beforeRaw) || given != beforeGiven || params != beforeParams {
				t.Fatal("input changed")
			}
			projection, present := p.Snapshot()
			if present != v.Expected.OK {
				t.Fatalf("snapshot presence %v, want %v", present, v.Expected.OK)
			}
			if !v.Expected.OK {
				refused++
				if p != (CandidatePlan{}) || !reflect.DeepEqual(projection, Projection{}) {
					t.Fatal("error leaked a candidate")
				}
				return
			}
			positive++
			if !reflect.DeepEqual(projectionView(projection), *v.Expected.Projection) {
				got, _ := json.Marshal(projectionView(projection))
				want, _ := json.Marshal(v.Expected.Projection)
				t.Fatalf("complete projection mismatch\ngot %s\nwant %s", got, want)
			}
			assertConservation(t, projection)
		})
	}
	if positive < 8 || refused < 30 {
		t.Fatalf("inadequate polarity: positive=%d refused=%d", positive, refused)
	}
	t.Logf("independent plan facts: %d (%d positive, %d refused)", len(c.Cases), positive, refused)
}

// The test's independent integer fold does not reuse the implementation helper.
func testInteger(le [32]byte) *big.Int {
	n := new(big.Int)
	for i := 31; i >= 0; i-- {
		n.Lsh(n, 8)
		n.Add(n, new(big.Int).SetUint64(uint64(le[i])))
	}
	return n
}
func assertConservation(t *testing.T, p Projection) {
	t.Helper()
	before := new(big.Int).Add(testInteger(p.SenderBefore.BalanceLE), testInteger(p.RecipientBefore.BalanceLE))
	after := new(big.Int).Add(testInteger(p.SenderAfter.BalanceLE), testInteger(p.RecipientAfter.BalanceLE))
	after.Add(after, testInteger(p.FeeDebitLE))
	if before.Cmp(after) != 0 {
		t.Fatal("independent wide conservation failed")
	}
	if p.SenderAfter.NextNonce != p.SenderBefore.NextNonce+1 || p.RecipientAfter.NextNonce != p.RecipientBefore.NextNonce || p.RecipientAfter.Generation != p.RecipientBefore.Generation {
		t.Fatal("sequence was reset or advanced twice")
	}
}

func TestIndependentClassificationFacts(t *testing.T) {
	c := loadCorpus(t)
	for _, v := range c.Classifications {
		t.Run(v.ID, func(t *testing.T) {
			a, minimum := v.Account.value(t), value32(t, v.MinimumBalanceLEHex)
			beforeA, beforeM := a, minimum
			class, err := Classify(a, minimum)
			errorCode(t, err, v.Expected.ErrorCode)
			if a != beforeA || minimum != beforeM {
				t.Fatal("classification mutated input")
			}
			if !v.Expected.OK {
				if class != "" {
					t.Fatal("failed classification leaked class")
				}
				return
			}
			if v.Expected.Class == nil || class != *v.Expected.Class {
				t.Fatalf("class %q, expected %v", class, v.Expected.Class)
			}
		})
	}
	t.Logf("independent classification facts: %d", len(c.Classifications))
}

func TestZeroAndDetachedSnapshots(t *testing.T) {
	if p, ok := (CandidatePlan{}).Snapshot(); ok || !reflect.DeepEqual(p, Projection{}) {
		t.Fatal("zero plan has data")
	}
	c := loadCorpus(t)
	for _, v := range c.Cases {
		if !v.Expected.OK {
			continue
		}
		t.Run(v.ID, func(t *testing.T) {
			raw, given, params := caseInput(t, v)
			p, err := Plan(raw, given, params)
			if err != nil {
				t.Fatal(err)
			}
			for i := range raw {
				raw[i] ^= 255
			}
			given.Sender.BalanceLE[0] ^= 255
			given.Scope.RulesDigest[0] ^= 255
			params.MinimumBalanceLE[0] ^= 255
			first, ok := p.Snapshot()
			if !ok {
				t.Fatal("snapshot disappeared")
			}
			if !reflect.DeepEqual(projectionView(first), *v.Expected.Projection) {
				t.Fatal("caller input alias")
			}
			for i := range first.Raw {
				first.Raw[i] ^= 255
			}
			first.SenderAfter.BalanceLE[0] ^= 255
			first.Scope.Network.NetworkID[0] ^= 255
			first.Parameters.MinimumBalanceLE[0] ^= 255
			first.Meaning = "applied"
			first.Applied = true
			second, ok := p.Snapshot()
			if !ok || !reflect.DeepEqual(projectionView(second), *v.Expected.Projection) {
				t.Fatal("snapshot mutated internal plan")
			}
			third, _ := p.Snapshot()
			if len(second.Raw) == 0 || &second.Raw[0] == &third.Raw[0] {
				t.Fatal("snapshots share raw storage")
			}
		})
	}
}

func TestConcurrentReadOnlyConsumers(t *testing.T) {
	c := loadCorpus(t)
	var v *planCase
	for i := range c.Cases {
		if c.Cases[i].Expected.OK {
			v = &c.Cases[i]
			break
		}
	}
	if v == nil {
		t.Fatal("no independent positive fact")
	}
	raw, given, params := caseInput(t, *v)
	p, err := Plan(raw, given, params)
	if err != nil {
		t.Fatal(err)
	}
	want := *v.Expected.Projection
	issues := make(chan string, 32)
	var wg sync.WaitGroup
	for worker := 0; worker < 32; worker++ {
		wg.Add(1)
		go func(worker int) {
			defer wg.Done()
			callerRaw := append([]byte(nil), raw...)
			for repeat := 0; repeat < 8; repeat++ {
				independent, err := Plan(callerRaw, given, params)
				if err != nil {
					issues <- fmt.Sprintf("worker %d: %v", worker, err)
					return
				}
				for _, candidate := range []CandidatePlan{p, independent} {
					projection, ok := candidate.Snapshot()
					if !ok || !reflect.DeepEqual(projectionView(projection), want) {
						issues <- fmt.Sprintf("worker %d differs", worker)
						return
					}
					projection.Raw[0] ^= 255
					projection.SenderAfter.BalanceLE[0] ^= 255
				}
			}
		}(worker)
	}
	wg.Wait()
	close(issues)
	var failures []string
	for issue := range issues {
		failures = append(failures, issue)
	}
	if len(failures) > 0 {
		t.Fatal(strings.Join(failures, "; "))
	}
	last, _ := p.Snapshot()
	if !reflect.DeepEqual(projectionView(last), want) {
		t.Fatal("concurrent reader mutation leaked")
	}
	t.Log("32 independent concurrent consumers, eight iterations each; no caller writes to shared inputs")
}
