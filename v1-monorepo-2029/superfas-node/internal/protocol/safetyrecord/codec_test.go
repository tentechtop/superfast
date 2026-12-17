package safetyrecord

import (
	"bytes"
	"encoding/binary"
	"reflect"
	"testing"

	"superfast.local/node/internal/protocol/contextwire"
)

func fixtureBinding() UnverifiedBinding {
	var b UnverifiedBinding
	for j, destination := range []*[32]byte{
		&b.Context.NetworkID, &b.Context.ChainIDLE, &b.Context.GenesisHash,
		&b.Context.RulesDigest, &b.Context.SetDigest, &b.Context.ParentHash, &b.ConsensusKeyID,
	} {
		for i := range destination {
			destination[i] = byte(32*j + i)
		}
	}
	b.Context.ChainIDLE[31] = 0x80
	b.Context.Height = 0x8070605040302010
	return b
}

func fixtureEvents(t *testing.T) []UnverifiedEvent {
	t.Helper()
	b := fixtureBinding()
	p, err := contextwire.EncodePrepare(contextwire.Prepare{Version: 1, Context: b.Context, View: 0xfedcba9876543210, BlockHash: [32]byte{0xa5}})
	if err != nil {
		t.Fatal(err)
	}
	// COMMIT is deliberately independent of a local PREPARE and has an opaque
	// PrepareID. This codec must not add a local first-vote prerequisite.
	c, err := contextwire.EncodeCommit(contextwire.Commit{Version: 1, Context: b.Context, View: 0xfedcba9876543210, BlockHash: [32]byte{0x5a}, PrepareID: [32]byte{0xff}})
	if err != nil {
		t.Fatal(err)
	}
	e, err := contextwire.EncodeExit(contextwire.Exit{Version: 1, Context: b.Context, TargetView: 0xfedcba9876543210})
	if err != nil {
		t.Fatal(err)
	}
	return []UnverifiedEvent{
		{Kind: KindBind, Binding: b}, {Kind: KindIntent, Preimage: p},
		{Kind: KindIntent, Preimage: c}, {Kind: KindIntent, Preimage: e},
		{Kind: KindHalt, Reason: HaltIO}, {Kind: KindHalt, Reason: HaltRollback},
		{Kind: KindHalt, Reason: HaltHistoryGap}, {Kind: KindHalt, Reason: HaltFenceLoss},
		{Kind: KindHalt, Reason: HaltOperatorStop},
	}
}

func mustEncode(t *testing.T, event UnverifiedEvent) []byte {
	t.Helper()
	wire, err := Encode(event, DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	return wire
}

func requireRejected(t *testing.T, wire []byte, limits Limits) {
	t.Helper()
	got, err := Decode(wire, limits)
	if err == nil || !reflect.DeepEqual(got, UnverifiedEvent{}) {
		t.Fatalf("rejection must return error and zero event, got %#v, %v", got, err)
	}
}

func TestFixedBindAndHaltLayouts(t *testing.T) {
	event := fixtureEvents(t)[0]
	wire := mustEncode(t, event)
	want := make([]byte, 243)
	copy(want[:11], []byte{'S', 'F', 'S', 'A', 'F', '0', '0', '1', 1, 0, 1})
	copy(want[11:43], event.Binding.Context.NetworkID[:])
	copy(want[43:75], event.Binding.Context.ChainIDLE[:])
	copy(want[75:107], event.Binding.Context.GenesisHash[:])
	copy(want[107:115], []byte{0x10, 0x20, 0x30, 0x40, 0x50, 0x60, 0x70, 0x80})
	copy(want[115:147], event.Binding.Context.RulesDigest[:])
	copy(want[147:179], event.Binding.Context.SetDigest[:])
	copy(want[179:211], event.Binding.Context.ParentHash[:])
	copy(want[211:243], event.Binding.ConsensusKeyID[:])
	if !bytes.Equal(wire, want) {
		t.Fatal("Bind must preserve the exact full Context and opaque key ID layout")
	}
	for _, reason := range []HaltReason{HaltIO, HaltRollback, HaltHistoryGap, HaltFenceLoss, HaltOperatorStop} {
		got := mustEncode(t, UnverifiedEvent{Kind: KindHalt, Reason: reason})
		want := []byte{'S', 'F', 'S', 'A', 'F', '0', '0', '1', 1, 0, 3, byte(reason)}
		if !bytes.Equal(got, want) {
			t.Fatal("Halt must encode only its fixed enum")
		}
	}
}

func TestIntentPreservesCompletePreimage(t *testing.T) {
	for i, event := range fixtureEvents(t) {
		wire := mustEncode(t, event)
		decoded, err := Decode(wire, DefaultLimits())
		if err != nil || !reflect.DeepEqual(decoded, event) {
			t.Fatalf("event %d round trip: %#v, %v", i, decoded, err)
		}
		if event.Kind == KindIntent {
			if len(wire) != 15+len(event.Preimage) || binary.LittleEndian.Uint32(wire[11:15]) != uint32(len(event.Preimage)) || !bytes.Equal(wire[15:], event.Preimage) {
				t.Fatal("Intent must store the complete original bytes with an exact u32 prefix")
			}
		}
	}
}

func TestStrictHeadersLengthsAndNestedSyntax(t *testing.T) {
	for index, event := range fixtureEvents(t) {
		wire := mustEncode(t, event)
		for n := 0; n < len(wire); n++ {
			requireRejected(t, wire[:n], DefaultLimits())
		}
		requireRejected(t, append(append([]byte(nil), wire...), 0), DefaultLimits())
		for _, change := range []struct {
			offset int
			value  byte
		}{{0, 0}, {8, 2}, {9, 1}, {10, 0}, {10, 4}, {10, 255}} {
			bad := append([]byte(nil), wire...)
			bad[change.offset] = change.value
			requireRejected(t, bad, DefaultLimits())
		}
		if event.Kind != KindIntent {
			continue
		}
		for _, size := range []uint32{0, 1, 218, 220, 250, 252, 282, 284, 0xffffffff} {
			bad := append([]byte(nil), wire...)
			binary.LittleEndian.PutUint32(bad[11:15], size)
			requireRejected(t, bad, DefaultLimits())
		}
		// Same total length with a different known purpose must still be
		// rejected by the existing strict contextwire decoder.
		for _, change := range []struct {
			offset int
			value  byte
		}{{15, 0}, {23, 2}, {24, 1}, {25, 0}, {25, byte((index % 3) + 1)}} {
			bad := append([]byte(nil), wire...)
			bad[change.offset] = change.value
			requireRejected(t, bad, DefaultLimits())
		}
	}
	for _, reason := range []byte{0, 6, 255} {
		wire := mustEncode(t, UnverifiedEvent{Kind: KindHalt, Reason: HaltIO})
		wire[11] = reason
		requireRejected(t, wire, DefaultLimits())
	}
}

func TestUnionAndInvalidEncoding(t *testing.T) {
	events := fixtureEvents(t)
	bad := []UnverifiedEvent{
		{}, {Kind: Kind(255)}, {Kind: KindBind, Reason: HaltIO},
		{Kind: KindBind, Preimage: events[1].Preimage},
		{Kind: KindIntent, Binding: fixtureBinding(), Preimage: events[1].Preimage},
		{Kind: KindIntent, Preimage: events[1].Preimage, Reason: HaltIO},
		{Kind: KindHalt, Binding: fixtureBinding(), Reason: HaltIO},
		{Kind: KindHalt, Preimage: events[1].Preimage, Reason: HaltIO},
		{Kind: KindIntent}, {Kind: KindIntent, Preimage: make([]byte, 32)},
		{Kind: KindIntent, Preimage: make([]byte, contextwire.CommitBytes+1)},
		{Kind: KindHalt}, {Kind: KindHalt, Reason: HaltReason(6)},
	}
	for _, event := range events[1:4] {
		raw := append([]byte(nil), event.Preimage...)
		raw[10] = 0
		bad = append(bad, UnverifiedEvent{Kind: KindIntent, Preimage: raw})
	}
	for _, event := range bad {
		wire, err := Encode(event, DefaultLimits())
		if err == nil || wire != nil {
			t.Fatalf("invalid encode must return error and nil bytes: %#v", event)
		}
	}
}

func TestBudgetsCannotExpandAndExactBudgetWorks(t *testing.T) {
	for _, event := range fixtureEvents(t) {
		wire := mustEncode(t, event)
		for _, limit := range []Limits{{0}, {HardMaxBytes + 1}, {uint32(len(wire) - 1)}} {
			if out, err := Encode(event, limit); err == nil || out != nil {
				t.Fatal("invalid/insufficient budget encoded")
			}
			requireRejected(t, wire, limit)
		}
		limit := Limits{uint32(len(wire))}
		out, err := Encode(event, limit)
		if err != nil || !bytes.Equal(out, wire) {
			t.Fatal("exact budget must encode")
		}
		decoded, err := Decode(wire, limit)
		if err != nil || !reflect.DeepEqual(decoded, event) {
			t.Fatal("exact budget must decode")
		}
	}
	requireRejected(t, make([]byte, HardMaxBytes+1), DefaultLimits())
}

func TestInputOutputCopies(t *testing.T) {
	event := fixtureEvents(t)[1]
	raw := append([]byte(nil), event.Preimage...)
	event.Preimage = raw
	wire := mustEncode(t, event)
	originalWire := append([]byte(nil), wire...)
	originalRaw := append([]byte(nil), raw...)
	raw[11] ^= 0xff
	if !bytes.Equal(wire, originalWire) {
		t.Fatal("Encode output aliases its input")
	}
	decoded, err := Decode(wire, DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	wire[15+11] ^= 0xff
	if !bytes.Equal(decoded.Preimage, originalRaw) {
		t.Fatal("Decode output aliases wire")
	}
	decoded.Preimage[12] ^= 0xff
	if wire[15+12] != originalWire[15+12] {
		t.Fatal("wire aliases decoded output")
	}
	binding := fixtureBinding()
	bindWire := mustEncode(t, UnverifiedEvent{Kind: KindBind, Binding: binding})
	bind, err := Decode(bindWire, DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	bindWire[11] ^= 0xff
	if bind.Binding != binding {
		t.Fatal("Bind fields must be copied")
	}
	bind.Binding.Context.ChainIDLE[31] ^= 0xff
	if binding.Context.ChainIDLE[31] != 0x80 {
		t.Fatal("decoded Binding must be by value")
	}
}

func TestZeroValuesRemainSyntaxOnly(t *testing.T) {
	bind := UnverifiedEvent{Kind: KindBind}
	wire := mustEncode(t, bind)
	decoded, err := Decode(wire, DefaultLimits())
	if err != nil || !reflect.DeepEqual(decoded, bind) {
		t.Fatal("zero identifiers remain legal opaque syntax")
	}
	raw, err := contextwire.EncodeCommit(contextwire.Commit{Version: contextwire.FormatVersion})
	if err != nil {
		t.Fatal(err)
	}
	commit := UnverifiedEvent{Kind: KindIntent, Preimage: raw}
	decoded, err = Decode(mustEncode(t, commit), DefaultLimits())
	if err != nil || !reflect.DeepEqual(decoded, commit) {
		t.Fatal("standalone zero-context COMMIT is syntax, not a vote authorization")
	}
}
