package certwire

import (
	"bytes"
	"encoding/hex"
	"errors"
	"math/big"
	"reflect"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

func literal(t *testing.T, value string) []byte {
	t.Helper()
	b, err := hex.DecodeString(value)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func snapshot(t *testing.T, n int, c contextwire.Context) *quorumbitmap.Snapshot {
	t.Helper()
	members := make([]quorumbitmap.Member, n)
	for i := range members {
		// Unique ID/KeyID inputs are test identifiers, not public keys or stakes.
		members[i].ID[0], members[i].ID[1], members[i].ID[2] = byte(i), byte(i>>8), byte(i>>16)
		members[i].KeyID = members[i].ID
		members[i].Weight = big.NewInt(1)
	}
	s, err := quorumbitmap.NewSnapshot(c, members)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// Golden bytes are assembled from literal known offsets and the pre-existing
// context-ID fixture's prepare-zero hash, without any serializer under test.
// N=9 -> B=2. Deliberately invalid signature bytes are opaque carrier samples.
func golden(t *testing.T) (q1, q2, tc []byte) {
	t.Helper()
	q1 = make([]byte, 366)
	copy(q1[0:13], literal(t, "53464343455230310100010100"))
	copy(q1[13:24], literal(t, "5346435052453031010001"))
	copy(q1[264:270], literal(t, "020000000101"))
	copy(q1[270:366], bytes.Repeat([]byte{0x11}, 96))
	q2 = make([]byte, 764)
	copy(q2[0:13], literal(t, "53464343455230310100020100"))
	copy(q2[13:24], literal(t, "5346435052453031010002"))
	copy(q2[264:296], literal(t, "250751ea681f87abb0207cb150cd8baebb3213ba076ecf3a64de19284bd64595"))
	copy(q2[296:302], literal(t, "020000000600"))
	copy(q2[302:398], bytes.Repeat([]byte{0x22}, 96))
	copy(q2[398:764], q1)
	tc = make([]byte, 334)
	copy(tc[0:13], literal(t, "53464343455230310100030100"))
	copy(tc[13:24], literal(t, "5346435052453031010003"))
	copy(tc[232:238], literal(t, "020000000000"))
	copy(tc[238:334], bytes.Repeat([]byte{0x33}, 96))
	return q1, q2, tc
}

func objects(t *testing.T) (UnverifiedQC1, UnverifiedQC2, UnverifiedTC) {
	t.Helper()
	p := contextwire.Prepare{Version: 1}
	var id [32]byte
	copy(id[:], literal(t, "250751ea681f87abb0207cb150cd8baebb3213ba076ecf3a64de19284bd64595"))
	q1 := UnverifiedQC1{Prepare: p, BitmapWire: []byte{2, 0, 0, 0, 1, 1}}
	for i := range q1.AggregateSignature {
		q1.AggregateSignature[i] = 0x11
	}
	q2 := UnverifiedQC2{Commit: contextwire.Commit{Version: 1, PrepareID: id}, BitmapWire: []byte{2, 0, 0, 0, 6, 0}, QC1: q1}
	for i := range q2.AggregateSignature {
		q2.AggregateSignature[i] = 0x22
	}
	tc := UnverifiedTC{Exit: contextwire.Exit{Version: 1}, BitmapWire: []byte{2, 0, 0, 0, 0, 0}}
	for i := range tc.AggregateSignature {
		tc.AggregateSignature[i] = 0x33
	}
	return q1, q2, tc
}

func TestLiteralGoldenCertificates(t *testing.T) {
	s, c, l := snapshot(t, 9, contextwire.Context{}), contextwire.Context{}, DefaultLimits()
	w1, w2, wt := golden(t)
	q1, q2, tc := objects(t)
	encoded := []struct {
		name   string
		want   []byte
		encode func() ([]byte, error)
	}{
		{"qc1", w1, func() ([]byte, error) { return EncodeQC1(q1, s, c, l) }},
		{"qc2", w2, func() ([]byte, error) { return EncodeQC2(q2, s, c, l) }},
		{"tc", wt, func() ([]byte, error) { return EncodeTC(tc, s, c, l) }},
	}
	for _, v := range encoded {
		t.Run(v.name, func(t *testing.T) {
			got, err := v.encode()
			if err != nil || !bytes.Equal(got, v.want) {
				t.Fatalf("literal golden mismatch: %v", err)
			}
		})
	}
	d1, e1 := DecodeQC1(w1, s, c, l)
	d2, e2 := DecodeQC2(w2, s, c, l)
	dt, et := DecodeTC(wt, s, c, l)
	if e1 != nil || e2 != nil || et != nil || !reflect.DeepEqual(d1, q1) || !reflect.DeepEqual(d2, q2) || !reflect.DeepEqual(dt, tc) {
		t.Fatalf("fixed-byte decoding: %v %v %v", e1, e2, et)
	}
	// Different stage signer subsets and an empty TC bitmap remain decodable
	// syntax. Neither their weight nor invalid signature carrier is accepted.
	if bytes.Equal(d2.BitmapWire, d2.QC1.BitmapWire) {
		t.Fatal("stage attachments collapsed")
	}
}

func assertCode(t *testing.T, err error, want string) {
	t.Helper()
	if err == nil {
		t.Fatalf("accepted invalid %s", want)
	}
	var ce *Error
	var ie *contextid.Error
	var be *quorumbitmap.Error
	switch {
	case errors.As(err, &ce):
		if ce.Code != want {
			t.Fatalf("got %v, want %s", err, want)
		}
	case errors.As(err, &ie):
		if ie.Code != want {
			t.Fatalf("got %v, want %s", err, want)
		}
	case errors.As(err, &be):
		if be.Code != want {
			t.Fatalf("got %v, want %s", err, want)
		}
	default:
		t.Fatalf("unexpected error type: %v", err)
	}
}

func TestRejectHeadersTruncationAndTrailers(t *testing.T) {
	s, c, l := snapshot(t, 9, contextwire.Context{}), contextwire.Context{}, DefaultLimits()
	w1, w2, wt := golden(t)
	for _, v := range []struct {
		name   string
		wire   []byte
		decode func([]byte) error
	}{
		{"qc1", w1, func(b []byte) error {
			q, e := DecodeQC1(b, s, c, l)
			if e != nil && !reflect.DeepEqual(q, UnverifiedQC1{}) {
				t.Fatal("partial QC1")
			}
			return e
		}},
		{"qc2", w2, func(b []byte) error {
			q, e := DecodeQC2(b, s, c, l)
			if e != nil && !reflect.DeepEqual(q, UnverifiedQC2{}) {
				t.Fatal("partial QC2")
			}
			return e
		}},
		{"tc", wt, func(b []byte) error {
			q, e := DecodeTC(b, s, c, l)
			if e != nil && !reflect.DeepEqual(q, UnverifiedTC{}) {
				t.Fatal("partial TC")
			}
			return e
		}},
	} {
		t.Run(v.name, func(t *testing.T) {
			for n := 0; n < len(v.wire); n++ {
				assertCode(t, v.decode(v.wire[:n]), "TRUNCATED")
			}
			assertCode(t, v.decode(append(append([]byte(nil), v.wire...), 0)), "TRAILING")
			for _, bad := range []struct {
				offset int
				value  byte
				code   string
			}{{0, 0, "DOMAIN"}, {8, 2, "VERSION"}, {9, 1, "VERSION"}, {10, 0, "KIND"}, {10, 4, "KIND"}, {11, 2, "SUITE"}, {12, 1, "SUITE"}} {
				copyWire := append([]byte(nil), v.wire...)
				copyWire[bad.offset] = bad.value
				assertCode(t, v.decode(copyWire), bad.code)
			}
		})
	}
}

func TestBitmapCountPaddingAndLimits(t *testing.T) {
	c, l := contextwire.Context{}, DefaultLimits()
	s := snapshot(t, 9, c)
	w, _, _ := golden(t)
	bad := append([]byte(nil), w...)
	bad[269] = 2
	_, err := DecodeQC1(bad, s, c, l)
	assertCode(t, err, "PADDING")
	// A claimed shorter/huge bitmap is not allowed to move the signature start.
	for _, prefix := range [][]byte{{1, 0, 0, 0}, {3, 0, 0, 0}, {255, 255, 255, 255}} {
		bad = append([]byte(nil), w...)
		copy(bad[264:268], prefix)
		if _, err = DecodeQC1(bad, s, c, l); err == nil {
			t.Fatal("accepted forged bitmap length")
		}
	}
	_, err = DecodeQC1(w, snapshot(t, 8, c), c, l)
	assertCode(t, err, "TRAILING")
	_, err = DecodeQC1(w, nil, c, l)
	assertCode(t, err, "SNAPSHOT")
	for _, limits := range []Limits{{0, 5}, {HardMaxCertificateBytes + 1, 5}, {1000, 4}, {1000, HardMaxBitmapWireBytes + 1}} {
		_, err = DecodeQC1(w, s, c, limits)
		assertCode(t, err, "BUDGET")
	}
	_, err = DecodeQC1(w, s, c, Limits{365, 6})
	assertCode(t, err, "LIMIT")
	_, err = DecodeQC1(w, s, c, Limits{366, 5})
	assertCode(t, err, "LIMIT")
	if _, err = DecodeQC1(w, s, c, Limits{366, 6}); err != nil {
		t.Fatal("exact budget rejected", err)
	}
	q, _, _ := objects(t)
	q.BitmapWire = q.BitmapWire[:5]
	_, err = EncodeQC1(q, s, c, l)
	assertCode(t, err, "BITMAP_SIZE")
	// Full-set widths are retained even when no signer bits are selected.
	for _, n := range []int{1, 8, 9, 17} {
		b := n / 8
		if n%8 != 0 {
			b++
		}
		bitmap := make([]byte, 4+b)
		bitmap[0] = byte(b)
		q = UnverifiedQC1{Prepare: contextwire.Prepare{Version: 1}, BitmapWire: bitmap}
		got, e := EncodeQC1(q, snapshot(t, n, c), c, l)
		if e != nil || len(got) != 364+b || !bytes.Equal(got[264:268+b], bitmap) {
			t.Fatal("complete empty bitmap", n, e)
		}
	}
}

func TestQC2ExactInlineAndLinkage(t *testing.T) {
	c, l := contextwire.Context{}, DefaultLimits()
	s := snapshot(t, 9, c)
	_, wire, _ := golden(t)
	// Absolute offsets below are independent layout facts, not derived from
	// implementation constants: COMMIT view=224, block=232, ID=264, QC1=398.
	for _, mutation := range []struct {
		name   string
		offset int
		code   string
	}{
		{"commit-network", 24, "CONTEXT"}, {"view", 224, "VIEW"}, {"block", 232, "BLOCK"}, {"prepare-id", 264, "PREPARE_ID"},
		{"inline-network", 422, "CONTEXT"}, {"inline-view", 622, "VIEW"}, {"inline-block", 630, "BLOCK"},
		{"inline-kind", 408, "KIND"}, {"inline-suite", 409, "SUITE"},
	} {
		t.Run(mutation.name, func(t *testing.T) {
			bad := append([]byte(nil), wire...)
			bad[mutation.offset] ^= 1
			_, err := DecodeQC2(bad, s, c, l)
			assertCode(t, err, mutation.code)
		})
	}
	// No additional u32 bytes envelope is allowed around the inline QC1.
	withEnvelope := append([]byte(nil), wire[:398]...)
	withEnvelope = append(withEnvelope, 110, 1, 0, 0)
	withEnvelope = append(withEnvelope, wire[398:]...)
	_, err := DecodeQC2(withEnvelope, s, c, l)
	assertCode(t, err, "TRAILING")
	for _, kind := range []byte{2, 3} {
		bad := append([]byte(nil), wire...)
		bad[408] = kind // A known outer kind is still forbidden inline.
		_, err := DecodeQC2(bad, s, c, l)
		assertCode(t, err, "KIND")
	}
	_, q, _ := objects(t)
	q.Commit.PrepareID[0] ^= 1
	_, err = EncodeQC2(q, s, c, l)
	assertCode(t, err, "PREPARE_ID")
	other := c
	other.SetDigest[0] = 1
	_, err = DecodeQC2(wire, s, other, l)
	assertCode(t, err, "CONTEXT")
	q.Commit.PrepareID[0] ^= 1
	q.QC1.BitmapWire[5] = 2
	_, err = EncodeQC2(q, s, c, l)
	assertCode(t, err, "PADDING")
}

func TestEveryContextFieldAndEncodeFailure(t *testing.T) {
	c, l := contextwire.Context{}, DefaultLimits()
	s := snapshot(t, 9, c)
	w1, w2, wt := golden(t)
	// Context starts at 24 in every outer object. These offsets are literal
	// network/chain/genesis/height/rules/set/parent fields in the fixed layout.
	for _, offset := range []int{24, 56, 88, 120, 128, 160, 192} {
		a := append([]byte(nil), w1...)
		b := append([]byte(nil), w2...)
		d := append([]byte(nil), wt...)
		a[offset], b[offset], d[offset] = 1, 1, 1
		_, e1 := DecodeQC1(a, s, c, l)
		_, e2 := DecodeQC2(b, s, c, l)
		_, et := DecodeTC(d, s, c, l)
		assertCode(t, e1, "CONTEXT")
		assertCode(t, e2, "CONTEXT")
		assertCode(t, et, "CONTEXT")
	}
	q1, q2, tc := objects(t)
	q1.Prepare.Context.Height = 1
	q2.Commit.Context.Height = 1
	tc.Exit.Context.Height = 1
	for _, encode := range []func() ([]byte, error){
		func() ([]byte, error) { return EncodeQC1(q1, s, c, l) },
		func() ([]byte, error) { return EncodeQC2(q2, s, c, l) },
		func() ([]byte, error) { return EncodeTC(tc, s, c, l) },
	} {
		b, err := encode()
		assertCode(t, err, "CONTEXT")
		if b != nil {
			t.Fatal("partial encoding returned")
		}
	}
}

func TestCopiesAndReadOnlyConcurrency(t *testing.T) {
	c, l := contextwire.Context{}, DefaultLimits()
	s := snapshot(t, 9, c)
	w1, w2, wt := golden(t)
	q1, q2, tc := objects(t)
	out, e := EncodeQC2(q2, s, c, l)
	if e != nil {
		t.Fatal(e)
	}
	q2.BitmapWire[4] ^= 1
	q2.QC1.BitmapWire[4] ^= 1
	q2.AggregateSignature[0] ^= 1
	if !bytes.Equal(out, w2) {
		t.Fatal("encoder retained input")
	}
	d, e := DecodeQC2(w2, s, c, l)
	if e != nil {
		t.Fatal(e)
	}
	w2[300] ^= 1
	w2[666] ^= 1
	w2[302] ^= 1
	w2[668] ^= 1
	if d.BitmapWire[4] != 6 || d.QC1.BitmapWire[4] != 1 || d.AggregateSignature[0] != 0x22 || d.QC1.AggregateSignature[0] != 0x11 {
		t.Fatal("decoder aliases input")
	}
	d.BitmapWire[4] ^= 1
	d.QC1.BitmapWire[4] ^= 1
	w1, stable2, wt := golden(t)
	d, e = DecodeQC2(stable2, s, c, l)
	if e != nil || d.BitmapWire[4] != 6 || d.QC1.BitmapWire[4] != 1 {
		t.Fatal("returned state retained")
	}
	// Decoded single-phase outputs own their bitmap arrays too.
	d1, e := DecodeQC1(w1, s, c, l)
	if e != nil {
		t.Fatal(e)
	}
	dt, e := DecodeTC(wt, s, c, l)
	if e != nil {
		t.Fatal(e)
	}
	w1[268] ^= 1
	wt[236] ^= 1
	if d1.BitmapWire[4] != 1 || dt.BitmapWire[4] != 0 {
		t.Fatal("single phase aliases input")
	}
	w1, w2, wt = golden(t)
	q1, q2, tc = objects(t)
	var wg sync.WaitGroup
	for n := 0; n < 8; n++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 8; i++ {
				a, e := EncodeQC1(q1, s, c, l)
				if e != nil || !bytes.Equal(a, w1) {
					t.Error("concurrent QC1 encode", e)
				}
				b, e := EncodeQC2(q2, s, c, l)
				if e != nil || !bytes.Equal(b, w2) {
					t.Error("concurrent QC2 encode", e)
				}
				a, e = EncodeTC(tc, s, c, l)
				if e != nil || !bytes.Equal(a, wt) {
					t.Error("concurrent TC encode", e)
				}
				if _, e = DecodeQC1(w1, s, c, l); e != nil {
					t.Error(e)
				}
				if _, e = DecodeQC2(w2, s, c, l); e != nil {
					t.Error(e)
				}
				if _, e = DecodeTC(wt, s, c, l); e != nil {
					t.Error(e)
				}
			}
		}()
	}
	wg.Wait()
}
