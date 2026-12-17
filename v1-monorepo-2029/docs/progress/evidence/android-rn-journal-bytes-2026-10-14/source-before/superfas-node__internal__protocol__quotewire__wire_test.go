package quotewire_test

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"reflect"
	"strconv"
	"testing"

	"superfast.local/node/internal/protocol/quotewire"
)

type vector struct {
	ID        string            `json:"id"`
	Fields    map[string]string `json:"fields"`
	WireHex   string            `json:"wireHex"`
	SHA256Hex string            `json:"sha256Hex"`
}
type rejection struct {
	ID             string            `json:"id"`
	Fields         map[string]string `json:"fields"`
	WireHex        string            `json:"wireHex"`
	MaxInputBytes  uint32            `json:"maxInputBytes"`
	MaxOutputBytes uint32            `json:"maxOutputBytes"`
	Error          string            `json:"error"`
}
type corpus struct {
	Format      string         `json:"format"`
	Version     string         `json:"version"`
	Scope       string         `json:"scope"`
	Layout      map[string]any `json:"layout"`
	Vectors     []vector       `json:"vectors"`
	DecodeCases []rejection    `json:"decodeCases"`
	EncodeCases []rejection    `json:"encodeCases"`
}

func data(t *testing.T) corpus {
	t.Helper()
	p := os.Getenv("SUPERFAST_QUOTE_REPORT_VECTORS")
	if p == "" {
		p = "../../../../tests/vectors/oracle/quote-report-v0.1.json"
	}
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	var c corpus
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if err = d.Decode(&c); err != nil {
		t.Fatal(err)
	}
	if d.Decode(new(any)) != io.EOF {
		t.Fatal("fixture trailer")
	}
	expectedLayout := map[string]any{"magicASCII": "SFQUOTE1", "formatVersion": float64(1), "purpose": float64(1), "noneBytes": float64(533), "someBytes": float64(541), "maxBytes": float64(541), "optionOffset": float64(508), "integerEndianness": "little", "chainIDBits": float64(256), "priceBits": float64(256), "id": "Single SHA256 of the complete canonical raw report bytes; no text, prefix, digest reversal or signature prehash."}
	if !reflect.DeepEqual(c.Layout, expectedLayout) || c.Scope != "Unsigned synthetic declaration syntax and candidate report-ID facts only; no signing algorithm, authenticated reporter, market/source eligibility, nonce acceptance, snapshot, coverage, freshness, data availability, median policy, risk state or finality." {
		t.Fatal("fixture contract changed")
	}
	if c.Format != "superfast.f6.quote-report-vectors.v1" || c.Version != "0.1.0" || len(c.Vectors) != 8 || len(c.DecodeCases) != 53 || len(c.EncodeCases) != 12 {
		t.Fatal("wrong or empty independent corpus")
	}
	seen := map[string]bool{}
	for _, v := range c.Vectors {
		if v.ID == "" || seen[v.ID] {
			t.Fatal("duplicate vector")
		}
		seen[v.ID] = true
	}
	for _, group := range [][]rejection{c.DecodeCases, c.EncodeCases} {
		seen = map[string]bool{}
		for _, v := range group {
			if v.ID == "" || seen[v.ID] {
				t.Fatal("duplicate case")
			}
			seen[v.ID] = true
		}
	}
	return c
}
func raw(t *testing.T, s string) []byte {
	t.Helper()
	b, e := hex.DecodeString(s)
	if e != nil {
		t.Fatal(e)
	}
	return b
}
func fromFields(t *testing.T, f map[string]string) quotewire.UnverifiedReport {
	t.Helper()
	var r quotewire.UnverifiedReport
	used := map[string]bool{}
	read := func(k string) string {
		s, ok := f[k]
		if !ok {
			t.Fatalf("missing %s", k)
		}
		used[k] = true
		return s
	}
	for k, dest := range map[string][]byte{"NetworkID": r.Network.NetworkID[:], "ChainIDLE": r.Network.ChainIDLE[:], "GenesisHash": r.Network.GenesisHash[:], "RulesDigest": r.RulesDigest[:], "MarketID": r.MarketID[:], "StakeSnapshotDigest": r.StakeSnapshotDigest[:], "ValidatorID": r.ValidatorID[:], "ReporterKeyID": r.ReporterKeyID[:], "SourceID": r.SourceID[:], "SourceInstrumentID": r.SourceInstrumentID[:], "PriceUnitID": r.PriceUnitID[:], "PriceLE": r.PriceLE[:], "ObservationScopeID": r.ObservationScopeID[:], "ObservationCommitment": r.ObservationCommitment[:]} {
		b := raw(t, read(k))
		if len(b) != 32 {
			t.Fatal("width", k)
		}
		copy(dest, b)
	}
	number := func(k string, bits int) uint64 {
		v, e := strconv.ParseUint(read(k), 10, bits)
		if e != nil {
			t.Fatal(k, e)
		}
		return v
	}
	r.Version = uint16(number("Version", 16))
	r.PriceDecimals = uint8(number("PriceDecimals", 8))
	for k, dest := range map[string]*uint64{"MarketEpoch": &r.MarketEpoch, "Round": &r.Round, "ReportNonce": &r.ReportNonce, "StakeSnapshotHeight": &r.StakeSnapshotHeight, "ReporterKeyVersion": &r.ReporterKeyVersion, "SourceEpoch": &r.SourceEpoch, "DeclaredCollectedAtUnixMillis": &r.DeclaredCollectedAtUnixMillis, "DeclaredValidFromHeight": &r.DeclaredValidFromHeight, "DeclaredValidThroughHeight": &r.DeclaredValidThroughHeight, "SourcePublishTimeValue": &r.SourcePublishTime.Value} {
		*dest = number(k, 64)
	}
	p := read("SourcePublishTimePresent")
	if p != "true" && p != "false" {
		t.Fatal("presence")
	}
	r.SourcePublishTime.Present = p == "true"
	if len(f) != len(used) {
		t.Fatal("unknown fixture fields")
	}
	return r
}
func errorCode(t *testing.T, e error, want string) {
	t.Helper()
	var qe *quotewire.Error
	if !errors.As(e, &qe) || qe.Code != want {
		t.Fatalf("want %s got %v", want, e)
	}
}
func decodeReject(t *testing.T, b []byte, l quotewire.Limits, code string) {
	t.Helper()
	r, e := quotewire.DecodeReport(b, l)
	errorCode(t, e, code)
	if r != (quotewire.UnverifiedReport{}) {
		t.Fatal("nonzero error report")
	}
}
func encodeReject(t *testing.T, r quotewire.UnverifiedReport, l quotewire.Limits, code string) {
	t.Helper()
	b, e := quotewire.EncodeReport(r, l)
	errorCode(t, e, code)
	if b != nil {
		t.Fatal("non-nil error bytes")
	}
	id, e := quotewire.ReportID(r, l)
	errorCode(t, e, code)
	if id != ([32]byte{}) {
		t.Fatal("nonzero error ID")
	}
}
func TestFixedIndependentReportFacts(t *testing.T) {
	for _, v := range data(t).Vectors {
		t.Run(v.ID, func(t *testing.T) {
			r := fromFields(t, v.Fields)
			b, e := quotewire.EncodeReport(r, quotewire.DefaultLimits())
			if e != nil || !bytes.Equal(b, raw(t, v.WireHex)) {
				t.Fatal("independent bytes", e)
			}
			decoded, e := quotewire.DecodeReport(raw(t, v.WireHex), quotewire.DefaultLimits())
			if e != nil || decoded != r {
				t.Fatal("independent decode", e)
			}
			id, e := quotewire.ReportID(r, quotewire.DefaultLimits())
			if e != nil || !bytes.Equal(id[:], raw(t, v.SHA256Hex)) {
				t.Fatal("independent ID", e)
			}
		})
	}
}
func TestFixedIndependentRejectFacts(t *testing.T) {
	c := data(t)
	for _, v := range c.DecodeCases {
		t.Run("decode/"+v.ID, func(t *testing.T) {
			l := quotewire.Limits{MaxInputBytes: v.MaxInputBytes, MaxOutputBytes: v.MaxOutputBytes}
			if v.Error != "" {
				decodeReject(t, raw(t, v.WireHex), l, v.Error)
				return
			}
			r, e := quotewire.DecodeReport(raw(t, v.WireHex), l)
			if e != nil {
				t.Fatal(e)
			}
			matched := false
			for _, expected := range c.Vectors {
				if expected.WireHex == v.WireHex {
					matched = true
					if r != fromFields(t, expected.Fields) {
						t.Fatal("accepted independent decode fields")
					}
				}
			}
			if !matched {
				t.Fatal("missing independent accepted decode fact")
			}
		})
	}
	for _, v := range c.EncodeCases {
		t.Run("encode/"+v.ID, func(t *testing.T) {
			r := fromFields(t, v.Fields)
			l := quotewire.Limits{MaxInputBytes: v.MaxInputBytes, MaxOutputBytes: v.MaxOutputBytes}
			if v.Error != "" {
				encodeReject(t, r, l, v.Error)
				return
			}
			b, e := quotewire.EncodeReport(r, l)
			if e != nil {
				t.Fatal(e)
			}
			id, e := quotewire.ReportID(r, l)
			if e != nil {
				t.Fatal(e)
			}
			matched := false
			for _, expected := range c.Vectors {
				if reflect.DeepEqual(expected.Fields, v.Fields) {
					matched = true
					if !bytes.Equal(b, raw(t, expected.WireHex)) || !bytes.Equal(id[:], raw(t, expected.SHA256Hex)) {
						t.Fatal("accepted independent encode facts")
					}
				}
			}
			if !matched {
				t.Fatal("missing independent accepted encode fact")
			}
		})
	}
}
func TestAllDeclaredFieldsBindReportBytes(t *testing.T) {
	base := quotewire.UnverifiedReport{Version: 1, SourcePublishTime: quotewire.OptionalUnixMillis{Present: true}}
	original, _ := quotewire.EncodeReport(base, quotewire.DefaultLimits())
	id, _ := quotewire.ReportID(base, quotewire.DefaultLimits())
	var paths [][]int
	var names []string
	var visit func(reflect.Type, []int, string)
	visit = func(ty reflect.Type, p []int, name string) {
		for i := 0; i < ty.NumField(); i++ {
			f := ty.Field(i)
			if f.Name == "Version" {
				continue
			}
			next := append(append([]int(nil), p...), i)
			label := name + f.Name
			if f.Type.Kind() == reflect.Struct {
				visit(f.Type, next, label+".")
			} else {
				paths = append(paths, next)
				names = append(names, label)
			}
		}
	}
	visit(reflect.TypeOf(base), nil, "")
	if len(paths) != 26 {
		t.Fatal("binding coverage", len(paths))
	}
	for i, p := range paths {
		t.Run(names[i], func(t *testing.T) {
			changed := base
			v := reflect.ValueOf(&changed).Elem().FieldByIndex(p)
			switch v.Kind() {
			case reflect.Array:
				v.Index(0).SetUint(1)
			case reflect.Bool:
				v.SetBool(!v.Bool())
			default:
				v.SetUint(1)
			}
			b, e := quotewire.EncodeReport(changed, quotewire.DefaultLimits())
			if e != nil || bytes.Equal(b, original) {
				t.Fatal("unbound declaration", e)
			}
			got, e := quotewire.ReportID(changed, quotewire.DefaultLimits())
			if e != nil || got == id {
				t.Fatal("unchanged ID", e)
			}
			r, e := quotewire.DecodeReport(b, quotewire.DefaultLimits())
			if e != nil || r != changed {
				t.Fatal("changed decode", e)
			}
		})
	}
}
func TestEveryPrefixAndStrictTrailer(t *testing.T) {
	for _, present := range []bool{false, true} {
		r := quotewire.UnverifiedReport{Version: 1, SourcePublishTime: quotewire.OptionalUnixMillis{Present: present}}
		b, _ := quotewire.EncodeReport(r, quotewire.DefaultLimits())
		for n := 0; n < len(b); n++ {
			want := "TRUNCATED"
			if n > 533 {
				want = "LENGTH"
			}
			decodeReject(t, b[:n], quotewire.DefaultLimits(), want)
		}
		decodeReject(t, append(append([]byte(nil), b...), 0), quotewire.DefaultLimits(), map[bool]string{false: "LENGTH", true: "LIMIT_INPUT"}[present])
	}
}
func TestSourceTimeAndUnsignedSemanticBoundary(t *testing.T) {
	r := quotewire.UnverifiedReport{Version: 1, PriceDecimals: 255, DeclaredValidFromHeight: 9, DeclaredValidThroughHeight: 8}
	none, e := quotewire.EncodeReport(r, quotewire.DefaultLimits())
	if e != nil || len(none) != 533 {
		t.Fatal(e)
	}
	decoded, e := quotewire.DecodeReport(none, quotewire.DefaultLimits())
	if e != nil || decoded != r {
		t.Fatal("syntax falsely enforced business validity", e)
	}
	r.SourcePublishTime.Present = true
	some, e := quotewire.EncodeReport(r, quotewire.DefaultLimits())
	if e != nil || len(some) != 541 || some[508] != 1 || none[508] != 0 {
		t.Fatal("Some0 vs None", e)
	}
	a, _ := quotewire.ReportID(decoded, quotewire.DefaultLimits())
	b, _ := quotewire.ReportID(r, quotewire.DefaultLimits())
	if a == b {
		t.Fatal("missing publication time collapsed")
	}
	r.SourcePublishTime = quotewire.OptionalUnixMillis{Value: 1}
	encodeReject(t, r, quotewire.DefaultLimits(), "OPTION_VALUE")
}
func TestBudgetAndRejectionOrder(t *testing.T) {
	r := quotewire.UnverifiedReport{Version: 1}
	b, _ := quotewire.EncodeReport(r, quotewire.DefaultLimits())
	for _, l := range []quotewire.Limits{{}, {0, 541}, {541, 0}, {542, 541}, {541, 542}} {
		encodeReject(t, r, l, "LIMIT_CONFIG")
		decodeReject(t, b, l, "LIMIT_CONFIG")
	}
	bad := r
	bad.Version = 2
	bad.SourcePublishTime.Value = 1
	encodeReject(t, bad, quotewire.Limits{MaxInputBytes: 1, MaxOutputBytes: 532}, "LIMIT_OUTPUT")
	encodeReject(t, bad, quotewire.DefaultLimits(), "VERSION")
	decodeReject(t, b, quotewire.Limits{MaxInputBytes: 532, MaxOutputBytes: 1}, "LIMIT_INPUT")
	if _, e := quotewire.EncodeReport(r, quotewire.Limits{MaxInputBytes: 1, MaxOutputBytes: 533}); e != nil {
		t.Fatal(e)
	}
	if _, e := quotewire.DecodeReport(b, quotewire.Limits{MaxInputBytes: 533, MaxOutputBytes: 1}); e != nil {
		t.Fatal(e)
	}
	for _, tag := range []byte{2, 255} {
		changed := append([]byte(nil), b...)
		changed[508] = tag
		decodeReject(t, changed, quotewire.DefaultLimits(), "TAG")
	}
}
func TestInputOutputIsolation(t *testing.T) {
	r := quotewire.UnverifiedReport{Version: 1}
	r.Network.NetworkID[0] = 7
	r.PriceLE[31] = 9
	before := r
	b, e := quotewire.EncodeReport(r, quotewire.DefaultLimits())
	if e != nil {
		t.Fatal(e)
	}
	decoded, e := quotewire.DecodeReport(b, quotewire.DefaultLimits())
	if e != nil {
		t.Fatal(e)
	}
	original := append([]byte(nil), b...)
	for i := range b {
		b[i] ^= 255
	}
	if r != before || decoded != before {
		t.Fatal("aliased caller or decoded input")
	}
	next, e := quotewire.EncodeReport(r, quotewire.DefaultLimits())
	if e != nil || !bytes.Equal(next, original) {
		t.Fatal("shared encoded result", e)
	}
}
