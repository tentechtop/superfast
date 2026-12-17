package accountwire_test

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

	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/keyidentity"
)

type intentFields struct {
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
	MaxFee     string `json:"maxFeeLEHex"`
	Resource   string `json:"resourceLimit"`
	MaxUnitFee string `json:"maxUnitFeeLEHex"`
	Recipient  string `json:"recipientHex"`
	Amount     string `json:"amountLEHex"`
}
type budgetFields struct {
	Input  uint32 `json:"maxInputBytes"`
	Output uint32 `json:"maxOutputBytes"`
}
type statement struct {
	ID     string       `json:"id"`
	Fields intentFields `json:"fields"`
	Raw    string       `json:"rawHex"`
}
type decodeFact struct {
	ID       string        `json:"id"`
	Raw      string        `json:"inputHex"`
	Limits   budgetFields  `json:"limits"`
	Code     *string       `json:"expectedCode"`
	Expected *intentFields `json:"expected"`
}
type encodeFact struct {
	ID     string       `json:"id"`
	Fields intentFields `json:"fields"`
	Limits budgetFields `json:"limits"`
	Code   *string      `json:"expectedCode"`
	Raw    *string      `json:"expectedHex"`
}
type contractFields struct {
	Domain        string   `json:"domain"`
	Version       uint16   `json:"version"`
	Purpose       uint8    `json:"purpose"`
	Entry         uint8    `json:"entry"`
	Header        uint32   `json:"headerBytes"`
	Common        uint32   `json:"commonBytes"`
	RecipientEnd  uint32   `json:"recipientEnd"`
	TransferKind  uint8    `json:"nativeTransferKind"`
	TransferBytes uint32   `json:"nativeTransferBytes"`
	CloseKind     uint8    `json:"closeAccountKind"`
	CloseBytes    uint32   `json:"closeAccountBytes"`
	HardMax       uint32   `json:"hardMaxBytes"`
	CloseZero     bool     `json:"closeHostAmountMustBeZero"`
	Syntax        bool     `json:"zeroFieldsAndReverseHeightsAreSyntax"`
	EncodeOrder   []string `json:"encodeErrorOrder"`
	DecodeOrder   []string `json:"decodeErrorOrder"`
	Meaning       string   `json:"meaning"`
}
type corpus struct {
	Format     string         `json:"format"`
	Version    string         `json:"version"`
	Contract   contractFields `json:"contract"`
	Statements []statement    `json:"statements"`
	Decode     []decodeFact   `json:"decodeCases"`
	Encode     []encodeFact   `json:"encodeCases"`
}

func raw(t *testing.T, s string) []byte {
	t.Helper()
	b, e := hex.DecodeString(s)
	if e != nil {
		t.Fatal(e)
	}
	return b
}
func id32(t *testing.T, s string) [32]byte {
	t.Helper()
	b := raw(t, s)
	if len(b) != 32 {
		t.Fatal("32-byte width")
	}
	var v [32]byte
	copy(v[:], b)
	return v
}
func id20(t *testing.T, s string) [20]byte {
	t.Helper()
	b := raw(t, s)
	if len(b) != 20 {
		t.Fatal("20-byte width")
	}
	var v [20]byte
	copy(v[:], b)
	return v
}
func number(t *testing.T, s string) uint64 {
	t.Helper()
	n, e := strconv.ParseUint(s, 10, 64)
	if e != nil {
		t.Fatal(e)
	}
	return n
}
func intent(t *testing.T, f intentFields) accountwire.UnverifiedIntent {
	t.Helper()
	return accountwire.UnverifiedIntent{Version: f.Version, Kind: f.Kind, Network: keyidentity.NetworkContext{NetworkID: id32(t, f.Network), ChainIDLE: id32(t, f.Chain), GenesisHash: id32(t, f.Genesis)}, RulesDigest: id32(t, f.Rules), Sender: id20(t, f.Sender), Generation: number(t, f.Generation), Nonce: number(t, f.Nonce), ValidFromHeight: number(t, f.From), ValidThroughHeight: number(t, f.Through), MaxFeeLE: id32(t, f.MaxFee), ResourceLimit: number(t, f.Resource), MaxUnitFeeLE: id32(t, f.MaxUnitFee), Recipient: id20(t, f.Recipient), AmountLE: id32(t, f.Amount)}
}
func limits(f budgetFields) accountwire.Limits {
	return accountwire.Limits{MaxInputBytes: f.Input, MaxOutputBytes: f.Output}
}
func code(t *testing.T, e error, w string) {
	t.Helper()
	var x *accountwire.Error
	if !errors.As(e, &x) || x.Code != w {
		t.Fatalf("want %s got %v", w, e)
	}
}
func facts(t *testing.T) corpus {
	t.Helper()
	p := os.Getenv("SUPERFAST_ACCOUNT_WIRE_VECTORS")
	if p == "" {
		p = "../../../../tests/vectors/transactions/account-wire-v0.1.json"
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
	if e = d.Decode(&tail); e != io.EOF {
		t.Fatal("trailing fixture", e)
	}
	if c.Format != "superfast.f2f3.account-wire-vectors.v1" || c.Version != "0.1.0" || len(c.Statements) != 4 || len(c.Decode) != 63 || len(c.Encode) != 24 {
		t.Fatal("fixture metadata/cardinality")
	}
	want := contractFields{Domain: "SFTXPRE1", Version: 1, Purpose: 1, Entry: 1, Header: 13, Common: 265, RecipientEnd: 285, TransferKind: 0, TransferBytes: 317, CloseKind: 1, CloseBytes: 285, HardMax: 317, CloseZero: true, Syntax: true, EncodeOrder: []string{"LIMIT_CONFIG", "VERSION", "KIND", "LIMIT_OUTPUT", "UNUSED_AMOUNT"}, DecodeOrder: []string{"LIMIT_CONFIG", "LIMIT_INPUT", "HEADER_TRUNCATED", "DOMAIN", "VERSION", "PURPOSE", "ENTRY", "KIND", "BODY_TRUNCATED", "TRAILING"}, Meaning: "unverified native account statement only; no signature, transaction ID, acceptance, fee or balance execution"}
	if !reflect.DeepEqual(c.Contract, want) {
		t.Fatal("complete written contract mismatch")
	}
	positive := 0
	for _, v := range c.Decode {
		if v.Code == nil {
			positive++
		}
	}
	for _, v := range c.Encode {
		if v.Code == nil {
			positive++
		}
	}
	if positive != 12 {
		t.Fatal("positive/rejection cardinality", positive)
	}
	return c
}
func TestIndependentCompleteStatementsAndFailures(t *testing.T) {
	c := facts(t)
	seen := map[string]bool{}
	distinct := func(family, id string) {
		if id == "" || seen[family+"/"+id] {
			t.Fatal("nonunique case ID", id)
		}
		seen[family+"/"+id] = true
	}
	for _, v := range c.Statements {
		distinct("statement", v.ID)
		t.Run("statement/"+v.ID, func(t *testing.T) {
			want := intent(t, v.Fields)
			b, e := accountwire.EncodeIntent(want, accountwire.DefaultLimits())
			if e != nil || !bytes.Equal(b, raw(t, v.Raw)) {
				t.Fatal("independent bytes", e)
			}
			got, e := accountwire.DecodeIntent(raw(t, v.Raw), accountwire.DefaultLimits())
			if e != nil || got != want {
				t.Fatal("complete field mismatch", e)
			}
		})
	}
	for _, v := range c.Decode {
		distinct("decode", v.ID)
		t.Run("decode/"+v.ID, func(t *testing.T) {
			got, e := accountwire.DecodeIntent(raw(t, v.Raw), limits(v.Limits))
			if v.Code != nil {
				code(t, e, *v.Code)
				if got != (accountwire.UnverifiedIntent{}) || v.Expected != nil {
					t.Fatal("partial decode or inconsistent fact")
				}
				return
			}
			if e != nil || v.Expected == nil || got != intent(t, *v.Expected) {
				t.Fatal("independent decode", e)
			}
		})
	}
	for _, v := range c.Encode {
		distinct("encode", v.ID)
		t.Run("encode/"+v.ID, func(t *testing.T) {
			in := intent(t, v.Fields)
			got, e := accountwire.EncodeIntent(in, limits(v.Limits))
			if v.Code != nil {
				code(t, e, *v.Code)
				if got != nil || v.Raw != nil {
					t.Fatal("failed output not nil/inconsistent fact")
				}
				return
			}
			if e != nil || v.Raw == nil || !bytes.Equal(got, raw(t, *v.Raw)) {
				t.Fatal("independent encode", e)
			}
		})
	}
}
func TestAllProperPrefixesRejectWithoutPartialFields(t *testing.T) {
	for _, v := range facts(t).Statements {
		t.Run(v.ID, func(t *testing.T) {
			b := raw(t, v.Raw)
			for n := 0; n < len(b); n++ {
				got, e := accountwire.DecodeIntent(b[:n], accountwire.DefaultLimits())
				code(t, e, "TRUNCATED")
				if got != (accountwire.UnverifiedIntent{}) {
					t.Fatalf("prefix %d retained fields", n)
				}
			}
		})
	}
}
func TestEncodedAndDecodedArraysAreOwned(t *testing.T) {
	for _, v := range facts(t).Statements {
		t.Run(v.ID, func(t *testing.T) {
			in := intent(t, v.Fields)
			want := in
			b, e := accountwire.EncodeIntent(in, accountwire.DefaultLimits())
			if e != nil {
				t.Fatal(e)
			}
			in.Network.NetworkID[0] ^= 255
			in.Sender[0] ^= 255
			in.Recipient[0] ^= 255
			in.AmountLE[0] ^= 255
			if !bytes.Equal(b, raw(t, v.Raw)) {
				t.Fatal("encode aliases input")
			}
			got, e := accountwire.DecodeIntent(b, accountwire.DefaultLimits())
			if e != nil {
				t.Fatal(e)
			}
			for i := range b {
				b[i] ^= 255
			}
			if !reflect.DeepEqual(got, want) {
				t.Fatal("decode aliases raw")
			}
			again, e := accountwire.EncodeIntent(want, accountwire.DefaultLimits())
			if e != nil || !bytes.Equal(again, raw(t, v.Raw)) {
				t.Fatal("output mutation poisoned later encode", e)
			}
		})
	}
}
func TestDirectionalByteBudgets(t *testing.T) {
	for _, v := range facts(t).Statements {
		t.Run(v.ID, func(t *testing.T) {
			in := intent(t, v.Fields)
			b, e := accountwire.EncodeIntent(in, accountwire.Limits{MaxInputBytes: 1, MaxOutputBytes: 317})
			if e != nil || !bytes.Equal(b, raw(t, v.Raw)) {
				t.Fatal("input budget incorrectly used by encoder", e)
			}
			got, e := accountwire.DecodeIntent(b, accountwire.Limits{MaxInputBytes: 317, MaxOutputBytes: 1})
			if e != nil || got != in {
				t.Fatal("output budget incorrectly used by decoder", e)
			}
		})
	}
}
