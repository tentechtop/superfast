package accountproof_test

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

	"github.com/decred/dcrd/dcrec/secp256k1/v4"
	"golang.org/x/crypto/sha3"
	proof "superfast.local/node/account-proof-candidate"
	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/keyidentity"
)

type fields struct {
	Version    uint16 `json:"version"`
	Kind       uint8  `json:"kind"`
	Network    string `json:"networkIDHex"`
	Chain      string `json:"chainIDLEHex"`
	Genesis    string `json:"genesisHashHex"`
	Rules      string `json:"rulesDigestHex"`
	Sender     string `json:"senderHex"`
	Generation string `json:"generation"`
	Nonce      string `json:"nonce"`
	From       string `json:"validFromHeight"`
	Through    string `json:"validThroughHeight"`
	Fee        string `json:"maxFeeLEHex"`
	Resource   string `json:"resourceLimit"`
	UnitFee    string `json:"maxUnitFeeLEHex"`
	Recipient  string `json:"recipientHex"`
	Amount     string `json:"amountLEHex"`
}
type expected struct {
	Fields    fields `json:"fields"`
	Raw       string `json:"rawHex"`
	Public    string `json:"publicKeyHex"`
	Address   string `json:"addressHex"`
	Signature string `json:"signatureHex"`
	Digest    string `json:"signingDigestHex"`
	ID        string `json:"candidateTxIDHex"`
}
type fixture struct {
	ID        string `json:"id"`
	Scalar    string `json:"publicTestScalar"`
	Envelope  string `json:"envelopeHex"`
	Fields    fields `json:"fields"`
	Raw       string `json:"rawHex"`
	Public    string `json:"publicKeyHex"`
	Address   string `json:"addressHex"`
	Signature string `json:"signatureHex"`
	Digest    string `json:"signingDigestHex"`
	TxID      string `json:"candidateTxIDHex"`
}
type verifyCase struct {
	ID       string    `json:"id"`
	Limit    int       `json:"maxEnvelopeBytes"`
	Envelope string    `json:"envelopeHex"`
	Code     string    `json:"expectedCode"`
	Expected *expected `json:"expected"`
	Tamper   string    `json:"tamperedField,omitempty"`
}
type digestCase struct {
	ID     string  `json:"id"`
	Raw    string  `json:"rawHex"`
	Code   string  `json:"expectedCode"`
	Digest *string `json:"expectedDigestHex"`
}
type layout struct {
	Name   string `json:"name"`
	Offset int    `json:"rawOffset"`
	Bytes  int    `json:"bytes"`
	Kind   string `json:"kind"`
}
type corpus struct {
	Format   string            `json:"format"`
	Version  string            `json:"version"`
	Contract map[string]any    `json:"contract"`
	Layout   []layout          `json:"fieldLayout"`
	Anchors  map[string]string `json:"anchors"`
	Fixtures []fixture         `json:"fixtures"`
	Verify   []verifyCase      `json:"verifyCases"`
	Digest   []digestCase      `json:"digestCases"`
}

func decodeHex(t *testing.T, s string) []byte {
	t.Helper()
	b, e := hex.DecodeString(s)
	if e != nil || hex.EncodeToString(b) != s {
		t.Fatal("noncanonical fixture hex", e)
	}
	return b
}
func b32(t *testing.T, s string) (v [32]byte) {
	t.Helper()
	b := decodeHex(t, s)
	if len(b) != 32 {
		t.Fatal("32-byte width")
	}
	copy(v[:], b)
	return
}
func b20(t *testing.T, s string) (v [20]byte) {
	t.Helper()
	b := decodeHex(t, s)
	if len(b) != 20 {
		t.Fatal("20-byte width")
	}
	copy(v[:], b)
	return
}
func u64(t *testing.T, s string) uint64 {
	t.Helper()
	n, e := strconv.ParseUint(s, 10, 64)
	if e != nil || strconv.FormatUint(n, 10) != s {
		t.Fatal("canonical u64", e)
	}
	return n
}
func asIntent(t *testing.T, f fields) accountwire.UnverifiedIntent {
	t.Helper()
	return accountwire.UnverifiedIntent{Version: f.Version, Kind: f.Kind, Network: keyidentity.NetworkContext{NetworkID: b32(t, f.Network), ChainIDLE: b32(t, f.Chain), GenesisHash: b32(t, f.Genesis)}, RulesDigest: b32(t, f.Rules), Sender: b20(t, f.Sender), Generation: u64(t, f.Generation), Nonce: u64(t, f.Nonce), ValidFromHeight: u64(t, f.From), ValidThroughHeight: u64(t, f.Through), MaxFeeLE: b32(t, f.Fee), ResourceLimit: u64(t, f.Resource), MaxUnitFeeLE: b32(t, f.UnitFee), Recipient: b20(t, f.Recipient), AmountLE: b32(t, f.Amount)}
}
func code(t *testing.T, e error, w string) {
	t.Helper()
	var x *proof.Error
	if !errors.As(e, &x) || x.Code != w || e.Error() != "accountproof: "+w {
		t.Fatalf("want fixed %s, got %v", w, e)
	}
}
func requireFieldPresence(t *testing.T, raw json.RawMessage) {
	t.Helper()
	var object map[string]json.RawMessage
	if json.Unmarshal(raw, &object) != nil || len(object) != 16 {
		t.Fatal("all sixteen fields must be present")
	}
	for _, name := range []string{"version", "kind", "networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex", "senderHex", "generation", "nonce", "validFromHeight", "validThroughHeight", "maxFeeLEHex", "resourceLimit", "maxUnitFeeLEHex", "recipientHex", "amountLEHex"} {
		if _, ok := object[name]; !ok {
			t.Fatal("missing fixture field", name)
		}
	}
}
func facts(t *testing.T) corpus {
	t.Helper()
	p := os.Getenv("SUPERFAST_ACCOUNT_PROOF_VECTORS")
	if p == "" {
		p = "../../vectors/transactions/account-proof-v0.1.json"
	}
	b, e := os.ReadFile(p)
	if e != nil {
		t.Fatal(e)
	}
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	var c corpus
	if e = d.Decode(&c); e != nil {
		t.Fatal(e)
	}
	var tail any
	if d.Decode(&tail) != io.EOF {
		t.Fatal("trailing corpus")
	}
	if c.Format != "superfast.f2f3.account-proof-vectors.v1" || c.Version != "0.1.0" || len(c.Fixtures) != 4 || len(c.Verify) != 60 || len(c.Digest) != 10 {
		t.Fatal("metadata/cardinality")
	}
	var containers struct {
		Fixtures []map[string]json.RawMessage `json:"fixtures"`
		Verify   []map[string]json.RawMessage `json:"verifyCases"`
	}
	if json.Unmarshal(b, &containers) != nil {
		t.Fatal("fixture containers")
	}
	for _, f := range containers.Fixtures {
		requireFieldPresence(t, f["fields"])
	}
	for _, x := range containers.Verify {
		if string(x["expected"]) == "null" {
			continue
		}
		var e map[string]json.RawMessage
		if json.Unmarshal(x["expected"], &e) != nil {
			t.Fatal("expected field container")
		}
		requireFieldPresence(t, e["fields"])
	}
	return c
}
func compare(t *testing.T, s proof.Snapshot, e expected, envelope []byte) {
	t.Helper()
	if !bytes.Equal(s.Envelope, envelope) || s.Intent != asIntent(t, e.Fields) || !bytes.Equal(s.PublicKey[:], decodeHex(t, e.Public)) || !bytes.Equal(s.Signature[:], decodeHex(t, e.Signature)) || s.SigningDigest != b32(t, e.Digest) || s.CandidateTxID != b32(t, e.ID) || s.Intent.Sender != b20(t, e.Address) {
		t.Fatal("complete snapshot differs from independent fact")
	}
	raw := s.Envelope[16 : len(s.Envelope)-65]
	if !bytes.Equal(raw, decodeHex(t, e.Raw)) {
		t.Fatal("complete raw differs")
	}
}

func TestMetadataAndAnchors(t *testing.T) {
	c := facts(t)
	const contract = `{"meaning":"isolated public signature/control proof only; no funds, acceptance, signing authority, state or finality","signingDomain":"SFTXSIG1","envelopeDomain":"SFTXSEN1","idDomain":"SFTXID01","version":1,"suite":1,"hash":"legacy-keccak-256","headerBytes":16,"signatureBytes":65,"rawLengths":[285,317],"envelopeLengths":[366,398],"maxEnvelopeBytes":398,"scalarByteOrder":"big","headerIntegerByteOrder":"little","acceptedParity":[0,1],"rejectHighS":true,"recoveryXIsR":true,"publicKeyBytes":65,"addressBytes":20,"curveOrderHex":"fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141","errorOrder":["LIMIT_CONFIG","LIMIT_INPUT","HEADER_TRUNCATED","DOMAIN","VERSION","SUITE","RAW_LENGTH","BODY_TRUNCATED","TRAILING","INTENT_ERROR","R_RANGE","S_RANGE","HIGH_S","RECOVERY_ID","RECOVERY","SIGNER_MISMATCH"]}`
	var want map[string]any
	if json.Unmarshal([]byte(contract), &want) != nil || !reflect.DeepEqual(c.Contract, want) {
		t.Fatal("complete contract mismatch")
	}
	wantLayout := []layout{{"version", 8, 2, "u16"}, {"kind", 12, 1, "u8"}, {"networkIDHex", 13, 32, "bytes"}, {"chainIDLEHex", 45, 32, "bytes"}, {"genesisHashHex", 77, 32, "bytes"}, {"rulesDigestHex", 109, 32, "bytes"}, {"senderHex", 141, 20, "bytes"}, {"generation", 161, 8, "u64"}, {"nonce", 169, 8, "u64"}, {"validFromHeight", 177, 8, "u64"}, {"validThroughHeight", 185, 8, "u64"}, {"maxFeeLEHex", 193, 32, "bytes"}, {"resourceLimit", 225, 8, "u64"}, {"maxUnitFeeLEHex", 233, 32, "bytes"}, {"recipientHex", 265, 20, "bytes"}, {"amountLEHex", 285, 32, "bytes"}}
	if !reflect.DeepEqual(c.Layout, wantLayout) {
		t.Fatal("complete field layout mismatch")
	}
	anchors := map[string]string{"keccakEmptyHex": "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470", "keccakAbcHex": "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45", "scalar1PublicKeyHex": "0479be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8", "scalar1AddressHex": "7e5f4552091a69125d5dfcb7b8c2659029395bdf", "scalar2PublicKeyHex": "04c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee51ae168fea63dc339a3c58419466ceaeef7f632653266d0e1236431a950cfe52a", "scalar2AddressHex": "2b5ad5c4795c026514f8317c7a215e218dccd6cf"}
	if !reflect.DeepEqual(c.Anchors, anchors) {
		t.Fatal("literal anchors changed")
	}
	for _, a := range []struct{ data, key string }{{"", "keccakEmptyHex"}, {"abc", "keccakAbcHex"}} {
		h := sha3.NewLegacyKeccak256()
		h.Write([]byte(a.data))
		if hex.EncodeToString(h.Sum(nil)) != anchors[a.key] {
			t.Fatal("Keccak anchor")
		}
	}
	for _, a := range []struct {
		scalar byte
		prefix string
	}{{1, "scalar1"}, {2, "scalar2"}} {
		pub := secp256k1.PrivKeyFromBytes([]byte{a.scalar}).PubKey().SerializeUncompressed()
		h := sha3.NewLegacyKeccak256()
		h.Write(pub[1:])
		if hex.EncodeToString(pub) != anchors[a.prefix+"PublicKeyHex"] || hex.EncodeToString(h.Sum(nil)[12:]) != anchors[a.prefix+"AddressHex"] {
			t.Fatal("public scalar/address anchor")
		}
	}
	seen := map[string]bool{}
	tampered := map[string]bool{}
	positive := 0
	for _, f := range c.Fixtures {
		if seen[f.ID] || f.ID == "" {
			t.Fatal("duplicate fixture")
		}
		seen[f.ID] = true
		if f.Scalar != "1" && f.Scalar != "2" {
			t.Fatal("non-public-test scalar")
		}
		if f.Public != anchors["scalar"+f.Scalar+"PublicKeyHex"] || f.Address != anchors["scalar"+f.Scalar+"AddressHex"] {
			t.Fatal("fixture anchor association")
		}
	}
	for _, x := range c.Verify {
		if seen[x.ID] || x.ID == "" {
			t.Fatal("duplicate case")
		}
		seen[x.ID] = true
		if x.Code == "OK" {
			positive++
			if x.Expected == nil {
				t.Fatal("missing success fact")
			}
		} else if x.Expected != nil {
			t.Fatal("nonzero error expected")
		}
		if x.Tamper != "" {
			if tampered[x.Tamper] || x.Code == "OK" {
				t.Fatal("tamper duplicate/success")
			}
			tampered[x.Tamper] = true
		}
	}
	for _, x := range c.Digest {
		if seen[x.ID] || x.ID == "" {
			t.Fatal("duplicate digest")
		}
		seen[x.ID] = true
		if x.Code == "OK" {
			positive++
			if x.Digest == nil {
				t.Fatal("missing digest")
			}
		} else if x.Digest != nil {
			t.Fatal("nonzero error digest")
		}
	}
	if positive != 7 || len(tampered) != 16 {
		t.Fatal("fact polarity or tamper coverage")
	}
	for _, x := range wantLayout {
		if !tampered[x.Name] {
			t.Fatal("missing signed field change", x.Name)
		}
	}
}

func TestFullFixtures(t *testing.T) {
	for _, f := range facts(t).Fixtures {
		t.Run(f.ID, func(t *testing.T) {
			b := decodeHex(t, f.Envelope)
			m, e := proof.VerifyEnvelope(b, proof.DefaultLimits())
			if e != nil {
				t.Fatal(e)
			}
			s, ok := m.Snapshot()
			if !ok {
				t.Fatal("missing match")
			}
			compare(t, s, expected{f.Fields, f.Raw, f.Public, f.Address, f.Signature, f.Digest, f.TxID}, b)
			d, e := proof.SigningDigest(decodeHex(t, f.Raw))
			if e != nil || d != s.SigningDigest {
				t.Fatal("digest association", e)
			}
		})
	}
}
func TestIndependentEnvelopeFacts(t *testing.T) {
	for _, x := range facts(t).Verify {
		t.Run(x.ID, func(t *testing.T) {
			b := decodeHex(t, x.Envelope)
			m, e := proof.VerifyEnvelope(b, proof.Limits{MaxEnvelopeBytes: x.Limit})
			s, ok := m.Snapshot()
			if x.Code == "OK" {
				if e != nil || !ok {
					t.Fatal(e)
				}
				compare(t, s, *x.Expected, b)
			} else {
				code(t, e, x.Code)
				if ok || !reflect.DeepEqual(m, proof.Match{}) || !reflect.DeepEqual(s, proof.Snapshot{}) {
					t.Fatal("partial failure match")
				}
			}
		})
	}
}
func TestIndependentDigestFacts(t *testing.T) {
	for _, x := range facts(t).Digest {
		t.Run(x.ID, func(t *testing.T) {
			d, e := proof.SigningDigest(decodeHex(t, x.Raw))
			if x.Code == "OK" {
				if e != nil || d != b32(t, *x.Digest) {
					t.Fatal("digest fact", e)
				}
			} else {
				code(t, e, x.Code)
				if d != [32]byte{} {
					t.Fatal("partial failed digest")
				}
			}
		})
	}
}
func TestEveryProperPrefix(t *testing.T) {
	count := 0
	for _, f := range facts(t).Fixtures {
		t.Run(f.ID, func(t *testing.T) {
			b := decodeHex(t, f.Envelope)
			for n := 0; n < len(b); n++ {
				m, e := proof.VerifyEnvelope(b[:n], proof.DefaultLimits())
				code(t, e, "TRUNCATED")
				if _, ok := m.Snapshot(); ok {
					t.Fatal("prefix match")
				}
				count++
			}
		})
	}
	if count != 1528 {
		t.Fatal("prefix cardinality", count)
	}
}
func TestOwnershipAndOpaqueZero(t *testing.T) {
	var zero proof.Match
	if s, ok := zero.Snapshot(); ok || !reflect.DeepEqual(s, proof.Snapshot{}) {
		t.Fatal("zero match")
	}
	f := facts(t).Fixtures[0]
	b := decodeHex(t, f.Envelope)
	m, e := proof.VerifyEnvelope(b, proof.DefaultLimits())
	if e != nil {
		t.Fatal(e)
	}
	first, _ := m.Snapshot()
	cloned := m
	b[0] ^= 255
	first.Envelope[0] ^= 255
	first.Intent.Nonce++
	first.PublicKey[0] ^= 255
	first.Signature[0] ^= 255
	first.SigningDigest[0] ^= 255
	first.CandidateTxID[0] ^= 255
	second, _ := cloned.Snapshot()
	compare(t, second, expected{f.Fields, f.Raw, f.Public, f.Address, f.Signature, f.Digest, f.TxID}, decodeHex(t, f.Envelope))
	third, _ := m.Snapshot()
	second.Envelope[1] ^= 255
	if !bytes.Equal(third.Envelope, decodeHex(t, f.Envelope)) {
		t.Fatal("snapshot aliases")
	}
}
func TestIndependentConcurrentCalls(t *testing.T) {
	c := facts(t)
	inputs := make([][]byte, len(c.Fixtures))
	for i, f := range c.Fixtures {
		inputs[i] = decodeHex(t, f.Envelope)
	}
	var wg sync.WaitGroup
	failures := make(chan string, 32)
	for worker := 0; worker < 8; worker++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i, f := range c.Fixtures {
				m, e := proof.VerifyEnvelope(inputs[i], proof.DefaultLimits())
				s, ok := m.Snapshot()
				if e != nil || !ok || hex.EncodeToString(s.SigningDigest[:]) != f.Digest || !bytes.Equal(s.Envelope, inputs[i]) {
					failures <- f.ID
				}
			}
		}()
	}
	wg.Wait()
	close(failures)
	for x := range failures {
		t.Error("independent concurrent call", x)
	}
}
