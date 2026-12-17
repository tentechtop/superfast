package quorumbitmap_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/contextwire"
	qb "superfast.local/node/internal/protocol/quorumbitmap"
)

type memberFixture struct{ ID, KeyID, Weight string }
type vector struct {
	ID                         string
	Members                    []memberFixture
	Selected                   []string
	MaxWireBytes               uint32
	Hex, Total, SelectedWeight string
	SignerCount                uint64
	MeetsWeightThreshold       bool
}
type document struct {
	Format, Version, ContextVectorsSHA256LF, ContextPrepareHex string
	Vectors                                                    []vector
}

func unhex(t *testing.T, value string) []byte {
	t.Helper()
	b, err := hex.DecodeString(value)
	if err != nil || hex.EncodeToString(b) != value {
		t.Fatalf("canonical fixture hex %q", value)
	}
	return b
}
func id(t *testing.T, value string) qb.ID {
	t.Helper()
	b := unhex(t, value)
	if len(b) != 32 {
		t.Fatal("fixture ID width")
	}
	var out qb.ID
	copy(out[:], b)
	return out
}
func integer(t *testing.T, value string) *big.Int {
	t.Helper()
	n, ok := new(big.Int).SetString(value, 10)
	if !ok || n.Sign() < 0 || n.String() != value {
		t.Fatal("canonical fixture integer")
	}
	return n
}
func corpus(t *testing.T) (contextwire.Context, []vector) {
	t.Helper()
	file := os.Getenv("SUPERFAST_QUORUM_BITMAP_VECTORS")
	if file == "" {
		file = "../../../../tests/vectors/encoding/quorum-bitmap-v0.1.json"
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var doc document
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&doc); err != nil {
		t.Fatal(err)
	}
	if doc.Format != "superfast.f2.quorum-bitmap-vectors.v1" || doc.Version != qb.Version || len(doc.Vectors) != 15 {
		t.Fatal("fixture metadata")
	}
	old, err := os.ReadFile(filepath.Join(filepath.Dir(file), "context-v0.1.json"))
	if err != nil {
		t.Fatal(err)
	}
	oldLF := strings.ReplaceAll(strings.ReplaceAll(string(old), "\r\n", "\n"), "\r", "\n")
	if actual := sha256.Sum256([]byte(oldLF)); hex.EncodeToString(actual[:]) != doc.ContextVectorsSHA256LF {
		t.Fatal("context source binding")
	}
	p, err := contextwire.DecodePrepare(unhex(t, doc.ContextPrepareHex))
	if err != nil {
		t.Fatal(err)
	}
	seen := make(map[string]bool)
	for _, v := range doc.Vectors {
		if v.ID == "" || seen[v.ID] {
			t.Fatal("fixture duplicate ID")
		}
		seen[v.ID] = true
	}
	return p.Context, doc.Vectors
}
func members(t *testing.T, v vector) []qb.Member {
	t.Helper()
	out := make([]qb.Member, len(v.Members))
	for i, m := range v.Members {
		out[i] = qb.Member{ID: id(t, m.ID), KeyID: id(t, m.KeyID), Weight: integer(t, m.Weight)}
	}
	return out
}
func selected(t *testing.T, v vector) []qb.ID {
	t.Helper()
	out := make([]qb.ID, len(v.Selected))
	for i, s := range v.Selected {
		out[i] = id(t, s)
	}
	return out
}
func checkCode(t *testing.T, err error, code string) {
	t.Helper()
	var local *qb.Error
	var primitive *borsh.Error
	if errors.As(err, &local) && local.Code == code {
		return
	}
	if errors.As(err, &primitive) && primitive.Code == code {
		return
	}
	t.Fatalf("want %s, got %v", code, err)
}
func summaryZero(t *testing.T, value qb.Summary) {
	t.Helper()
	if value.Total != nil || value.Selected != nil || value.SignerCount != 0 || value.MeetsWeightThreshold {
		t.Fatal("partial failure result")
	}
}

func TestGoldenVectors(t *testing.T) {
	context, vectors := corpus(t)
	for _, v := range vectors {
		t.Run(v.ID, func(t *testing.T) {
			s, err := qb.NewSnapshot(context, members(t, v))
			if err != nil {
				t.Fatal(err)
			}
			b, err := qb.EncodeSelection(s, context, selected(t, v), v.MaxWireBytes)
			if err != nil || !bytes.Equal(b, unhex(t, v.Hex)) {
				t.Fatal("fixed bitmap", err)
			}
			result, err := qb.Tally(s, context, unhex(t, v.Hex), v.MaxWireBytes)
			if err != nil || result.Total.Cmp(integer(t, v.Total)) != 0 || result.Selected.Cmp(integer(t, v.SelectedWeight)) != 0 || result.SignerCount != v.SignerCount || result.MeetsWeightThreshold != v.MeetsWeightThreshold {
				t.Fatalf("fixed tally %+v, %v", result, err)
			}
		})
	}
}

func numbered(n int) []qb.Member {
	rows := make([]qb.Member, n)
	for i := range rows {
		rows[i].ID[30], rows[i].ID[31] = byte((i+1)>>8), byte(i+1)
		rows[i].KeyID = rows[i].ID
		rows[i].KeyID[0] = 128
		rows[i].Weight = big.NewInt(1)
	}
	return rows
}

func TestLiteralOrderingAndFullSetWidth(t *testing.T) {
	context := contextwire.Context{}
	m := numbered(9)
	s, err := qb.NewSnapshot(context, m)
	if err != nil {
		t.Fatal(err)
	}
	all := make([]qb.ID, 9)
	for i := range m {
		all[i] = m[8-i].ID
	}
	b, err := qb.EncodeSelection(s, context, all, 6)
	if err != nil || !bytes.Equal(b, unhex(t, "02000000ff01")) {
		t.Fatal("literal nine-full", err)
	}
	// A single early signer still uses the whole set's two-byte bitmap.
	b, err = qb.EncodeSelection(s, context, []qb.ID{m[0].ID}, 6)
	if err != nil || !bytes.Equal(b, unhex(t, "020000000100")) {
		t.Fatal("wrong highest-signer width", err)
	}
	for i, j := 0, len(m)-1; i < j; i, j = i+1, j-1 {
		m[i], m[j] = m[j], m[i]
	}
	other, err := qb.NewSnapshot(context, m)
	if err != nil {
		t.Fatal(err)
	}
	fromOther, err := qb.EncodeSelection(other, context, all, 6)
	if err != nil || !bytes.Equal(fromOther, unhex(t, "02000000ff01")) {
		t.Fatal("input-order changed bitmap", err)
	}
}

func TestSnapshotRejectsInvalidMembers(t *testing.T) {
	for _, row := range []struct {
		name, code string
		change     func([]qb.Member) []qb.Member
	}{
		{"empty", "EMPTY_SET", func(m []qb.Member) []qb.Member { return nil }},
		{"nil-weight", "WEIGHT", func(m []qb.Member) []qb.Member { m[0].Weight = nil; return m }},
		{"zero-weight", "WEIGHT", func(m []qb.Member) []qb.Member { m[0].Weight.SetInt64(0); return m }},
		{"negative-weight", "WEIGHT", func(m []qb.Member) []qb.Member { m[0].Weight.SetInt64(-1); return m }},
		{"duplicate-id", "DUPLICATE_ID", func(m []qb.Member) []qb.Member { m[1].ID = m[0].ID; return m }},
		{"duplicate-key", "DUPLICATE_KEY", func(m []qb.Member) []qb.Member { m[1].KeyID = m[0].KeyID; return m }},
	} {
		t.Run(row.name, func(t *testing.T) {
			s, err := qb.NewSnapshot(contextwire.Context{}, row.change(numbered(3)))
			checkCode(t, err, row.code)
			if s != nil {
				t.Fatal("partial snapshot")
			}
		})
	}
}

func TestSelectionContextAndBudgetRejections(t *testing.T) {
	context, _ := corpus(t)
	m := numbered(9)
	s, err := qb.NewSnapshot(context, m)
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range []struct {
		ids  []qb.ID
		code string
	}{{[]qb.ID{m[0].ID, m[0].ID}, "DUPLICATE_MEMBER"}, {[]qb.ID{{255}}, "UNKNOWN_MEMBER"}} {
		b, err := qb.EncodeSelection(s, context, row.ids, 6)
		checkCode(t, err, row.code)
		if b != nil {
			t.Fatal("partial bitmap")
		}
	}
	mutations := []func(*contextwire.Context){
		func(c *contextwire.Context) { c.NetworkID[0] ^= 1 }, func(c *contextwire.Context) { c.ChainIDLE[31] ^= 128 },
		func(c *contextwire.Context) { c.GenesisHash[0] ^= 1 }, func(c *contextwire.Context) { c.Height ^= 1 << 63 },
		func(c *contextwire.Context) { c.RulesDigest[0] ^= 1 }, func(c *contextwire.Context) { c.SetDigest[0] ^= 1 }, func(c *contextwire.Context) { c.ParentHash[0] ^= 1 },
	}
	for _, change := range mutations {
		bad := context
		change(&bad)
		b, err := qb.EncodeSelection(s, bad, nil, 6)
		checkCode(t, err, "CONTEXT")
		if b != nil {
			t.Fatal("context partial bitmap")
		}
		result, err := qb.Tally(s, bad, nil, 6)
		checkCode(t, err, "CONTEXT")
		summaryZero(t, result)
	}
	for _, budget := range []uint32{0, 1, 2, 3, 4, 16389, ^uint32(0)} {
		b, err := qb.EncodeSelection(s, context, nil, budget)
		checkCode(t, err, "BUDGET")
		if b != nil {
			t.Fatal("budget partial bitmap")
		}
		result, err := qb.Tally(s, context, nil, budget)
		checkCode(t, err, "BUDGET")
		summaryZero(t, result)
	}
	b, err := qb.EncodeSelection(s, context, nil, 5)
	checkCode(t, err, "LIMIT")
	if b != nil {
		t.Fatal("limit partial bitmap")
	}
	for _, missing := range []*qb.Snapshot{nil, new(qb.Snapshot)} {
		b, err := qb.EncodeSelection(missing, context, nil, 6)
		checkCode(t, err, "SNAPSHOT")
		if b != nil {
			t.Fatal("missing partial")
		}
		result, err := qb.Tally(missing, context, nil, 6)
		checkCode(t, err, "SNAPSHOT")
		summaryZero(t, result)
	}
	if b, err := qb.EncodeSelection(s, context, nil, 16388); err != nil || len(b) != 6 {
		t.Fatal("upper reference budget", err)
	}
}

func TestDecodeRejectsMalformedBitmap(t *testing.T) {
	context := contextwire.Context{}
	s, err := qb.NewSnapshot(context, numbered(9))
	if err != nil {
		t.Fatal(err)
	}
	valid := unhex(t, "02000000ff01")
	for cut := 0; cut < len(valid); cut++ {
		result, err := qb.Tally(s, context, valid[:cut], 8)
		checkCode(t, err, "TRUNCATED")
		summaryZero(t, result)
	}
	for _, row := range []struct {
		name, hex, code string
		budget          uint32
	}{
		{"zero-length", "00000000", "SIZE", 8}, {"short-bitmap", "0100000000", "SIZE", 8},
		{"long-bitmap", "03000000000000", "SIZE", 8}, {"trailing", "02000000ff0100", "TRAILING", 8},
		{"oversized-wire", "02000000ff0100", "LIMIT", 6}, {"huge-prefix", "ffffffff00", "LIMIT_COLLECTION", 8},
	} {
		t.Run(row.name, func(t *testing.T) {
			result, err := qb.Tally(s, context, unhex(t, row.hex), row.budget)
			checkCode(t, err, row.code)
			summaryZero(t, result)
		})
	}
	for bit := uint(1); bit < 8; bit++ {
		bad := bytes.Clone(valid)
		bad[5] |= byte(1) << bit
		result, err := qb.Tally(s, context, bad, 8)
		checkCode(t, err, "PADDING")
		summaryZero(t, result)
	}
	// The set must fit before wire parsing; a budget failure does not prune it.
	result, err := qb.Tally(s, context, nil, 5)
	checkCode(t, err, "LIMIT")
	summaryZero(t, result)
}

func TestSnapshotAndResultOwnership(t *testing.T) {
	context := contextwire.Context{}
	m := numbered(3)
	s, err := qb.NewSnapshot(context, m)
	if err != nil {
		t.Fatal(err)
	}
	selected := []qb.ID{m[0].ID, m[1].ID}
	b, err := qb.EncodeSelection(s, context, selected, 5)
	if err != nil {
		t.Fatal(err)
	}
	m[0].Weight.SetInt64(999)
	m[0].ID[0] = 255
	selected[0][0] = 255
	result, err := qb.Tally(s, context, b, 5)
	if err != nil || result.Total.String() != "3" || result.Selected.String() != "2" || result.MeetsWeightThreshold {
		t.Fatal("snapshot input alias", err)
	}
	result.Total.SetInt64(1)
	result.Selected.SetInt64(999)
	result, err = qb.Tally(s, context, b, 5)
	if err != nil || result.Total.String() != "3" || result.Selected.String() != "2" || result.MeetsWeightThreshold {
		t.Fatal("summary alias", err)
	}
	b[4] = 7
	result, err = qb.Tally(s, context, b, 5)
	if err != nil || result.Selected.String() != "3" || !result.MeetsWeightThreshold {
		t.Fatal("input copies", err)
	}
}

func TestReadOnlyConcurrency(t *testing.T) {
	context := contextwire.Context{}
	s, err := qb.NewSnapshot(context, numbered(3))
	if err != nil {
		t.Fatal(err)
	}
	b := unhex(t, "0100000003")
	var wg sync.WaitGroup
	for range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 32 {
				r, err := qb.Tally(s, context, b, 5)
				if err != nil || r.Total.String() != "3" || r.Selected.String() != "2" || r.MeetsWeightThreshold {
					t.Error("read-only tally")
				}
				if r.Total != nil {
					r.Total.SetInt64(0)
				}
			}
		}()
	}
	wg.Wait()
}
