package quoteproof_test

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"reflect"
	"strconv"
	"sync"
	"testing"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/keyidentity"
	"superfast.local/node/internal/protocol/quotewire"
	quoteproof "superfast.local/node/quote-proof-candidate"
)

type networkFields struct {
	NetworkIDHex   string `json:"networkIDHex"`
	ChainIDLEHex   string `json:"chainIDLEHex"`
	GenesisHashHex string `json:"genesisHashHex"`
}
type keyFact struct {
	ID           string `json:"id"`
	Scalar       string `json:"publicTestScalarDecimal"`
	PublicKeyHex string `json:"publicKeyHex"`
	PoPHex       string `json:"popHex"`
}
type nameFact struct {
	CaseID           string        `json:"caseId"`
	KeyID            string        `json:"keyId"`
	Network          networkFields `json:"network"`
	Version          string        `json:"reporterKeyVersion"`
	PreimageHex      string        `json:"preimageHex"`
	ExpectedKeyIDHex string        `json:"expectedKeyIDHex"`
}
type signatureFact struct {
	CaseID         string        `json:"caseId"`
	KeyID          string        `json:"keyId"`
	RawHex         string        `json:"rawHex"`
	SignatureHex   string        `json:"signatureHex"`
	Network        networkFields `json:"expectedNetwork"`
	Version        string        `json:"expectedKeyVersion"`
	MaxReportBytes uint32        `json:"maxReportBytes"`
	Success        bool          `json:"expectedSuccess"`
	Code           string        `json:"expectedCode"`
	UnverifiedKey  bool          `json:"useUnverifiedKey,omitempty"`
}
type corpus struct {
	Format   string          `json:"format"`
	Version  string          `json:"version"`
	Contract map[string]any  `json:"contract"`
	Keys     []keyFact       `json:"keys"`
	KeyIDs   []nameFact      `json:"keyIDCases"`
	Cases    []signatureFact `json:"cases"`
}

var once sync.Once
var fixed corpus
var verified map[string]verify.VerifiedKey
var loadError error

func facts(t *testing.T) (corpus, map[string]verify.VerifiedKey) {
	t.Helper()
	once.Do(func() {
		p := os.Getenv("SUPERFAST_QUOTE_PROOF_VECTORS")
		if p == "" {
			p = "../../vectors/oracle/quote-proof-v0.1.json"
		}
		b, e := os.ReadFile(p)
		if e != nil {
			loadError = e
			return
		}
		d := json.NewDecoder(bytes.NewReader(b))
		d.DisallowUnknownFields()
		if e = d.Decode(&fixed); e != nil {
			loadError = e
			return
		}
		if d.Decode(new(any)) != io.EOF {
			loadError = errors.New("fixture trailer")
			return
		}
		v, e := verify.New(verify.DefaultLimits())
		if e != nil {
			loadError = e
			return
		}
		verified = map[string]verify.VerifiedKey{}
		for _, k := range fixed.Keys {
			pub, e := hex.DecodeString(k.PublicKeyHex)
			if e != nil {
				loadError = e
				return
			}
			pop, e := hex.DecodeString(k.PoPHex)
			if e != nil {
				loadError = e
				return
			}
			key, e := v.VerifyPoP(pub, pop)
			if e != nil {
				loadError = e
				return
			}
			if k.ID == "" {
				loadError = errors.New("empty key ID")
				return
			}
			if _, ok := verified[k.ID]; ok {
				loadError = errors.New("duplicate key")
				return
			}
			verified[k.ID] = key
		}
	})
	if loadError != nil {
		t.Fatal(loadError)
	}
	expected := map[string]any{"keyMagic": "SFQKEY01", "keyBytes": float64(165), "keyFormatVersion": float64(1), "keyPurpose": float64(1), "keySuite": float64(1), "keyHash": "SHA256", "signatureDST": "BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_", "popDST": "BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_", "message": "complete canonical SFQUOTE1 raw bytes; not SHA256/reportID", "scope": "isolated draft syntax/public signature facts; no historical authorization"}
	if fixed.Format != "superfast.f6.quote-proof-vectors.v1" || fixed.Version != "0.1.0" || !reflect.DeepEqual(fixed.Contract, expected) || len(fixed.Keys) != 2 || len(fixed.KeyIDs) != 8 || len(fixed.Cases) != 64 {
		t.Fatal("independent corpus identity/coverage changed")
	}
	for _, group := range [][]string{func() []string {
		var s []string
		for _, v := range fixed.KeyIDs {
			s = append(s, v.CaseID)
		}
		return s
	}(), func() []string {
		var s []string
		for _, v := range fixed.Cases {
			s = append(s, v.CaseID)
		}
		return s
	}()} {
		seen := map[string]bool{}
		for _, s := range group {
			if s == "" || seen[s] {
				t.Fatal("duplicate family case")
			}
			seen[s] = true
		}
	}
	return fixed, verified
}
func raw(t *testing.T, s string) []byte {
	t.Helper()
	b, e := hex.DecodeString(s)
	if e != nil {
		t.Fatal(e)
	}
	return b
}
func version(t *testing.T, s string) uint64 {
	t.Helper()
	n, e := strconv.ParseUint(s, 10, 64)
	if e != nil {
		t.Fatal(e)
	}
	return n
}
func network(t *testing.T, f networkFields) keyidentity.NetworkContext {
	t.Helper()
	var n keyidentity.NetworkContext
	for _, field := range []struct {
		text string
		dest []byte
	}{{f.NetworkIDHex, n.NetworkID[:]}, {f.ChainIDLEHex, n.ChainIDLE[:]}, {f.GenesisHashHex, n.GenesisHash[:]}} {
		b := raw(t, field.text)
		if len(b) != 32 {
			t.Fatal("network width")
		}
		copy(field.dest, b)
	}
	return n
}
func code(t *testing.T, e error, want string) {
	t.Helper()
	var pe *quoteproof.Error
	if !errors.As(e, &pe) || pe.Code != want {
		t.Fatalf("expected %s got %v", want, e)
	}
}
func zero(t *testing.T, m quoteproof.CryptographicMatch) {
	t.Helper()
	if m != (quoteproof.CryptographicMatch{}) {
		t.Fatal("nonzero failed match")
	}
	r, e := m.Report()
	code(t, e, "UNINITIALIZED_MATCH")
	if r != (quotewire.UnverifiedReport{}) {
		t.Fatal("failed report leakage")
	}
	id, e := m.ReportID()
	code(t, e, "UNINITIALIZED_MATCH")
	if id != ([32]byte{}) {
		t.Fatal("failed report ID leakage")
	}
	id, e = m.QuoteKeyID()
	code(t, e, "UNINITIALIZED_MATCH")
	if id != ([32]byte{}) {
		t.Fatal("failed key ID leakage")
	}
}
func TestIndependentQuoteKeyNames(t *testing.T) {
	c, keys := facts(t)
	for _, v := range c.KeyIDs {
		t.Run(v.CaseID, func(t *testing.T) {
			preimage := raw(t, v.PreimageHex)
			if len(preimage) != 165 || string(preimage[:8]) != "SFQKEY01" {
				t.Fatal("independent name width/domain")
			}
			key, ok := keys[v.KeyID]
			if !ok {
				t.Fatal("unknown fact key")
			}
			id, e := quoteproof.QuoteKeyID(network(t, v.Network), version(t, v.Version), key)
			if e != nil || !bytes.Equal(id[:], raw(t, v.ExpectedKeyIDHex)) {
				t.Fatal("independent KeyID", e)
			}
		})
	}
}
func TestIndependentSignatureFacts(t *testing.T) {
	c, keys := facts(t)
	successes := 0
	for _, v := range c.Cases {
		t.Run(v.CaseID, func(t *testing.T) {
			key, ok := keys[v.KeyID]
			if !ok {
				t.Fatal("unknown fact key")
			}
			if v.UnverifiedKey {
				key = verify.VerifiedKey{}
			}
			b, sig := raw(t, v.RawHex), raw(t, v.SignatureHex)
			m, e := quoteproof.VerifyRaw(b, network(t, v.Network), version(t, v.Version), key, sig, quoteproof.Limits{MaxReportBytes: v.MaxReportBytes})
			if !v.Success {
				code(t, e, v.Code)
				zero(t, m)
				if (v.Code == "REPORT" || v.Code == "SIGNATURE") && errors.Unwrap(e) == nil {
					t.Fatal("lost component error")
				}
				return
			}
			successes++
			if e != nil || v.Code != "" {
				t.Fatal("independent signature rejected", e)
			}
			expected, e := quotewire.DecodeReport(b, quotewire.DefaultLimits())
			if e != nil {
				t.Fatal(e)
			}
			r, e := m.Report()
			if e != nil || r != expected {
				t.Fatal("statement mismatch", e)
			}
			id, e := m.ReportID()
			expectedID, xe := quotewire.ReportID(expected, quotewire.DefaultLimits())
			if e != nil || xe != nil || id != expectedID {
				t.Fatal("report ID mismatch", e, xe)
			}
			id, e = m.QuoteKeyID()
			if e != nil || id != expected.ReporterKeyID {
				t.Fatal("key ID mismatch", e)
			}
		})
	}
	if successes != 6 {
		t.Fatal("positive facts changed", successes)
	}
}
func TestZeroKeyAndZeroMatch(t *testing.T) {
	zero(t, quoteproof.CryptographicMatch{})
	id, e := quoteproof.QuoteKeyID(keyidentity.NetworkContext{}, 0, verify.VerifiedKey{})
	code(t, e, "UNVERIFIED_KEY")
	if id != ([32]byte{}) {
		t.Fatal("failed key ID")
	}
}
func positive(t *testing.T) (signatureFact, verify.VerifiedKey) {
	t.Helper()
	c, keys := facts(t)
	for _, v := range c.Cases {
		if v.Success {
			return v, keys[v.KeyID]
		}
	}
	t.Fatal("no positive")
	return signatureFact{}, verify.VerifiedKey{}
}
func TestSuccessfulMatchIsImmutable(t *testing.T) {
	v, key := positive(t)
	b, sig := raw(t, v.RawHex), raw(t, v.SignatureHex)
	m, e := quoteproof.VerifyRaw(b, network(t, v.Network), version(t, v.Version), key, sig, quoteproof.DefaultLimits())
	if e != nil {
		t.Fatal(e)
	}
	before, _ := m.Report()
	beforeID, _ := m.ReportID()
	beforeKey, _ := m.QuoteKeyID()
	for i := range b {
		b[i] ^= 255
	}
	for i := range sig {
		sig[i] = 0
	}
	changed, _ := m.Report()
	changed.PriceLE[0] ^= 1
	changed.Network.NetworkID[0] ^= 1
	id, _ := m.ReportID()
	id[0] ^= 1
	r, e := m.Report()
	actualID, _ := m.ReportID()
	actualKey, _ := m.QuoteKeyID()
	if e != nil || r != before || actualID != beforeID || actualKey != beforeKey {
		t.Fatal("mutable returned match")
	}
}
func TestParallelReadOnlyReuse(t *testing.T) {
	v, key := positive(t)
	b, sig := raw(t, v.RawHex), raw(t, v.SignatureHex)
	n, k := network(t, v.Network), version(t, v.Version)
	results := make(chan error, 4)
	for i := 0; i < 4; i++ {
		go func() {
			m, e := quoteproof.VerifyRaw(b, n, k, key, sig, quoteproof.DefaultLimits())
			if e == nil {
				_, e = m.Report()
			}
			results <- e
		}()
	}
	for i := 0; i < 4; i++ {
		if e := <-results; e != nil {
			t.Fatal(e)
		}
	}
}
