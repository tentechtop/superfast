//go:build linux && !android

package safetylog

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
	"superfast.local/node/internal/protocol/safetyrecord"
)

func ownerContext() contextwire.Context {
	var c contextwire.Context
	for i := range c.NetworkID {
		c.NetworkID[i], c.ChainIDLE[i], c.GenesisHash[i] = 0x11, 0x22, 0x33
		c.RulesDigest[i], c.SetDigest[i], c.ParentHash[i] = 0x44, 0x55, 0x66
	}
	c.ChainIDLE[31] = 0x80 // The entire 256-bit container must be preserved.
	c.Height = 17
	return c
}

func ownerKey() [32]byte {
	var key [32]byte
	for i := range key {
		key[i] = 0x77
	}
	return key
}

func ownerDirectory(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	return dir
}

func ownerOpen(t *testing.T, dir string) *Store {
	t.Helper()
	s, err := Open(dir, "safety.bin", ownerKey(), ownerContext(), durablelog.DefaultLimits(), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func ownerPrepare(t *testing.T, context contextwire.Context, view uint64, block byte) []byte {
	t.Helper()
	p := contextwire.Prepare{Version: contextwire.FormatVersion, Context: context, View: view}
	p.BlockHash[0] = block
	b, err := contextwire.EncodePrepare(p)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func ownerCommit(t *testing.T, context contextwire.Context, view uint64, block byte) []byte {
	t.Helper()
	p := contextwire.Commit{Version: contextwire.FormatVersion, Context: context, View: view}
	p.BlockHash[0], p.PrepareID[0] = block, block+1
	b, err := contextwire.EncodeCommit(p)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func ownerExit(t *testing.T, view uint64) []byte {
	t.Helper()
	b, err := contextwire.EncodeExit(contextwire.Exit{
		Version: contextwire.FormatVersion, Context: ownerContext(), TargetView: view,
	})
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func ownerEvent(t *testing.T, event safetyrecord.UnverifiedEvent) []byte {
	t.Helper()
	b, err := safetyrecord.Encode(event, safetyrecord.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func ownerNoReceipt(t *testing.T, receipt durablelog.Receipt) {
	t.Helper()
	if _, err := receipt.Sequence(); !errors.Is(err, durablelog.ErrInvalidReceipt) {
		t.Fatalf("unexpected receipt sequence: %v", err)
	}
	if _, err := receipt.Digest(); !errors.Is(err, durablelog.ErrInvalidReceipt) {
		t.Fatalf("unexpected receipt digest: %v", err)
	}
	if _, err := receipt.Payload(); !errors.Is(err, durablelog.ErrInvalidReceipt) {
		t.Fatalf("unexpected receipt payload: %v", err)
	}
}

func ownerSequence(t *testing.T, s *Store, want uint64) {
	t.Helper()
	v, err := s.UnverifiedState()
	if err != nil || v.Sequence != want {
		t.Fatalf("sequence %d, want %d: %v", v.Sequence, want, err)
	}
}

func TestSingleScopeBinding(t *testing.T) {
	dir := ownerDirectory(t)
	s := ownerOpen(t, dir)
	v, err := s.UnverifiedState()
	if err != nil || v.Context != ownerContext() || v.ConsensusKeyID != ownerKey() || v.Sequence != 1 || len(v.Intents) != 0 || v.Halted {
		t.Fatalf("initial view: %+v %v", v, err)
	}
	records, err := s.ReplayRecords()
	if err != nil || len(records) != 1 {
		t.Fatalf("initial records: %v", err)
	}
	bind, header, err := binding(ownerKey(), ownerContext())
	if err != nil || !bytes.Equal(records[0].Payload(), bind) {
		t.Fatalf("binding: %v", err)
	}
	wantDomain := append([]byte("SFSAFETYJOURNAL01"), bind...)
	if header.JournalID != sha256.Sum256(wantDomain) || header.ChainIDLE != ownerContext().ChainIDLE {
		t.Fatal("journal namespace must preserve entire binding")
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	mutations := []struct {
		name string
		edit func(*contextwire.Context, *[32]byte)
	}{
		{"network", func(c *contextwire.Context, _ *[32]byte) { c.NetworkID[0] ^= 1 }},
		{"chain-high-byte", func(c *contextwire.Context, _ *[32]byte) { c.ChainIDLE[31] ^= 1 }},
		{"genesis", func(c *contextwire.Context, _ *[32]byte) { c.GenesisHash[0] ^= 1 }},
		{"height", func(c *contextwire.Context, _ *[32]byte) { c.Height++ }},
		{"rules", func(c *contextwire.Context, _ *[32]byte) { c.RulesDigest[0] ^= 1 }},
		{"set", func(c *contextwire.Context, _ *[32]byte) { c.SetDigest[0] ^= 1 }},
		{"parent", func(c *contextwire.Context, _ *[32]byte) { c.ParentHash[0] ^= 1 }},
		{"key", func(_ *contextwire.Context, k *[32]byte) { k[31] ^= 1 }},
	}
	for _, mutation := range mutations {
		t.Run(mutation.name, func(t *testing.T) {
			c, k := ownerContext(), ownerKey()
			mutation.edit(&c, &k)
			got, err := Open(dir, "safety.bin", k, c, durablelog.DefaultLimits(), nil)
			if got != nil || !errors.Is(err, durablelog.ErrHeader) {
				t.Fatalf("changed scope accepted: %v", err)
			}
		})
	}
	reopened := ownerOpen(t, dir)
	ownerSequence(t, reopened, 1)
}

func TestIntentUniquenessAndIndependentPhases(t *testing.T) {
	s := ownerOpen(t, ownerDirectory(t))
	prepare := ownerPrepare(t, ownerContext(), 3, 1)
	r, err := s.AppendIntent(prepare)
	sequence, receiptErr := r.Sequence()
	if err != nil || receiptErr != nil || sequence != 2 {
		t.Fatalf("prepare receipt: %d %v %v", sequence, err, receiptErr)
	}
	r, err = s.AppendIntent(prepare)
	if !errors.Is(err, ErrAlreadyRecorded) {
		t.Fatalf("repeat: %v", err)
	}
	ownerNoReceipt(t, r)
	r, err = s.AppendIntent(ownerPrepare(t, ownerContext(), 3, 2))
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("conflict: %v", err)
	}
	ownerNoReceipt(t, r)
	ownerSequence(t, s, 2)
	// The record adapter must not invent a cross-phase block equality rule.
	commit := ownerCommit(t, ownerContext(), 3, 9)
	if _, err := s.AppendIntent(commit); err != nil {
		t.Fatalf("independent phase: %v", err)
	}
	r, err = s.AppendIntent(commit)
	if !errors.Is(err, ErrAlreadyRecorded) {
		t.Fatalf("commit repeat: %v", err)
	}
	ownerNoReceipt(t, r)
	r, err = s.AppendIntent(ownerCommit(t, ownerContext(), 3, 10))
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("commit conflict: %v", err)
	}
	ownerNoReceipt(t, r)
	// A COMMIT may be the first locally recorded phase for its view.
	if _, err := s.AppendIntent(ownerCommit(t, ownerContext(), 9, 5)); err != nil {
		t.Fatalf("commit without local prepare: %v", err)
	}
	if _, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 4, 2)); err != nil {
		t.Fatalf("different view: %v", err)
	}
	ownerSequence(t, s, 5)
}

func TestExitBoundaryIsMonotoneBookkeeping(t *testing.T) {
	dir := ownerDirectory(t)
	s := ownerOpen(t, dir)
	old := ownerPrepare(t, ownerContext(), 2, 1)
	for _, raw := range [][]byte{old, ownerExit(t, 0), ownerExit(t, 5), ownerExit(t, 3)} {
		if _, err := s.AppendIntent(raw); err != nil {
			t.Fatal(err)
		}
	}
	v, err := s.UnverifiedState()
	if err != nil || v.ExitedBelow != 5 || len(v.Intents) != 4 {
		t.Fatalf("exit state: %+v %v", v, err)
	}
	r, err := s.AppendIntent(old)
	if !errors.Is(err, ErrAlreadyRecorded) {
		t.Fatalf("prior identical intent after exit: %v", err)
	}
	ownerNoReceipt(t, r)
	for _, raw := range [][]byte{ownerPrepare(t, ownerContext(), 4, 1), ownerCommit(t, ownerContext(), 4, 1)} {
		r, err := s.AppendIntent(raw)
		if !errors.Is(err, ErrExited) {
			t.Fatalf("below boundary: %v", err)
		}
		ownerNoReceipt(t, r)
	}
	for _, raw := range [][]byte{ownerPrepare(t, ownerContext(), 5, 1), ownerCommit(t, ownerContext(), 5, 2)} {
		if _, err := s.AppendIntent(raw); err != nil {
			t.Fatalf("equal boundary: %v", err)
		}
	}
	r, err = s.AppendIntent(ownerExit(t, 3))
	if !errors.Is(err, ErrAlreadyRecorded) {
		t.Fatalf("exit repeat: %v", err)
	}
	ownerNoReceipt(t, r)
	if _, err := s.AppendIntent(ownerExit(t, ^uint64(0))); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AppendIntent(ownerPrepare(t, ownerContext(), ^uint64(0), 7)); err != nil {
		t.Fatalf("maximum equality without overflow: %v", err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	s = ownerOpen(t, dir)
	v, err = s.UnverifiedState()
	if err != nil || v.ExitedBelow != ^uint64(0) || len(v.Intents) != 8 {
		t.Fatalf("replayed boundary: %+v %v", v, err)
	}
}

func TestHaltIsDurableTerminalAndNeverAutomatic(t *testing.T) {
	dir := ownerDirectory(t)
	s := ownerOpen(t, dir)
	if _, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 1, 1)); err != nil {
		t.Fatal(err)
	}
	r, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 1, 2))
	if !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	ownerNoReceipt(t, r)
	v, err := s.UnverifiedState()
	if err != nil || v.Halted || v.Sequence != 2 {
		t.Fatalf("untrusted conflict triggered halt: %+v %v", v, err)
	}
	r, err = s.Halt(safetyrecord.HaltHistoryGap)
	if err != nil {
		t.Fatal(err)
	}
	if seq, err := r.Sequence(); err != nil || seq != 3 {
		t.Fatalf("halt receipt: %d %v", seq, err)
	}
	r, err = s.Halt(safetyrecord.HaltHistoryGap)
	if !errors.Is(err, ErrAlreadyRecorded) {
		t.Fatalf("halt repeat: %v", err)
	}
	ownerNoReceipt(t, r)
	r, err = s.Halt(safetyrecord.HaltOperatorStop)
	if !errors.Is(err, ErrHalted) {
		t.Fatalf("replace halt: %v", err)
	}
	ownerNoReceipt(t, r)
	r, err = s.AppendIntent(ownerPrepare(t, ownerContext(), 2, 1))
	if !errors.Is(err, ErrHalted) {
		t.Fatalf("halted append: %v", err)
	}
	ownerNoReceipt(t, r)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	s = ownerOpen(t, dir)
	v, err = s.UnverifiedState()
	if err != nil || !v.Halted || v.HaltReason != safetyrecord.HaltHistoryGap || v.Sequence != 3 {
		t.Fatalf("halt replay: %+v %v", v, err)
	}
	if _, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 4, 1)); !errors.Is(err, ErrHalted) {
		t.Fatalf("halt lost after reopen: %v", err)
	}
}

func TestInvalidLocalInputDoesNotAppendOrPoison(t *testing.T) {
	s := ownerOpen(t, ownerDirectory(t))
	valid := ownerPrepare(t, ownerContext(), 1, 1)
	badMagic := append([]byte(nil), valid...)
	badMagic[0] ^= 1
	badPurpose := append([]byte(nil), valid...)
	badPurpose[10] = 99
	for _, raw := range [][]byte{nil, valid[:20], append(valid, 0), badMagic, badPurpose, make([]byte, contextwire.MaxBytes+1)} {
		r, err := s.AppendIntent(raw)
		if err == nil {
			t.Fatal("invalid local input accepted")
		}
		ownerNoReceipt(t, r)
	}
	mutations := []func(*contextwire.Context){
		func(c *contextwire.Context) { c.NetworkID[0] ^= 1 },
		func(c *contextwire.Context) { c.ChainIDLE[31] ^= 1 },
		func(c *contextwire.Context) { c.GenesisHash[0] ^= 1 },
		func(c *contextwire.Context) { c.Height++ },
		func(c *contextwire.Context) { c.RulesDigest[0] ^= 1 },
		func(c *contextwire.Context) { c.SetDigest[0] ^= 1 },
		func(c *contextwire.Context) { c.ParentHash[0] ^= 1 },
	}
	for _, edit := range mutations {
		c := ownerContext()
		edit(&c)
		r, err := s.AppendIntent(ownerPrepare(t, c, 1, 1))
		if !errors.Is(err, ErrBinding) {
			t.Fatalf("different context accepted: %v", err)
		}
		ownerNoReceipt(t, r)
	}
	for _, reason := range []safetyrecord.HaltReason{0, 6, 255} {
		r, err := s.Halt(reason)
		if err == nil {
			t.Fatal("unknown halt reason accepted")
		}
		ownerNoReceipt(t, r)
	}
	ownerSequence(t, s, 1)
	if _, err := s.AppendIntent(valid); err != nil {
		t.Fatalf("valid after input rejection: %v", err)
	}
}

func TestReplayRejectsWholeSemanticImage(t *testing.T) {
	bind, header, err := binding(ownerKey(), ownerContext())
	if err != nil {
		t.Fatal(err)
	}
	p := ownerEvent(t, safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindIntent, Preimage: ownerPrepare(t, ownerContext(), 1, 1)})
	conflictP := ownerEvent(t, safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindIntent, Preimage: ownerPrepare(t, ownerContext(), 1, 2)})
	c := ownerEvent(t, safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindIntent, Preimage: ownerCommit(t, ownerContext(), 1, 1)})
	conflictC := ownerEvent(t, safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindIntent, Preimage: ownerCommit(t, ownerContext(), 1, 2)})
	x := ownerEvent(t, safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindIntent, Preimage: ownerExit(t, 5)})
	h := ownerEvent(t, safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindHalt, Reason: safetyrecord.HaltRollback})
	otherContext := ownerContext()
	otherContext.ParentHash[0] ^= 1
	other := ownerEvent(t, safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindIntent, Preimage: ownerPrepare(t, otherContext, 6, 1)})
	unknownKind := append([]byte(nil), h...)
	unknownKind[10] = 99
	unknownReason := append([]byte(nil), h...)
	unknownReason[11] = 99
	badVersion := append([]byte(nil), bind...)
	badVersion[8] = 2
	otherKey := ownerKey()
	otherKey[0] ^= 1
	wrongBind, _, err := binding(otherKey, ownerContext())
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		name   string
		events [][]byte
	}{
		{"no-first-bind", [][]byte{p}},
		{"wrong-first-bind", [][]byte{wrongBind}},
		{"bind-twice", [][]byte{bind, bind}},
		{"unknown-version", [][]byte{badVersion}},
		{"empty-payload", [][]byte{bind, nil}},
		{"unknown-kind", [][]byte{bind, unknownKind}},
		{"unknown-halt", [][]byte{bind, unknownReason}},
		{"truncated-event", [][]byte{bind, h[:11]}},
		{"duplicate-prepare", [][]byte{bind, p, p}},
		{"conflict-prepare", [][]byte{bind, p, conflictP}},
		{"duplicate-commit", [][]byte{bind, c, c}},
		{"conflict-commit", [][]byte{bind, c, conflictC}},
		{"duplicate-exit", [][]byte{bind, x, x}},
		{"prepare-after-exit", [][]byte{bind, x, p}},
		{"commit-after-exit", [][]byte{bind, x, c}},
		{"foreign-context", [][]byte{bind, other}},
		{"intent-after-halt", [][]byte{bind, h, p}},
		{"duplicate-halt", [][]byte{bind, h, h}},
		{"bind-after-halt", [][]byte{bind, h, bind}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dir := ownerDirectory(t)
			l, err := durablelog.Open(dir, "safety.bin", header, durablelog.DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			for _, event := range tc.events {
				if _, err := l.Append(event); err != nil {
					t.Fatal(err)
				}
			}
			if err := l.Close(); err != nil {
				t.Fatal(err)
			}
			before, err := os.ReadFile(filepath.Join(dir, "safety.bin"))
			if err != nil {
				t.Fatal(err)
			}
			s, err := Open(dir, "safety.bin", ownerKey(), ownerContext(), durablelog.DefaultLimits(), nil)
			if s != nil || err == nil {
				t.Fatalf("illegal semantic image accepted: %v", err)
			}
			after, err := os.ReadFile(filepath.Join(dir, "safety.bin"))
			if err != nil || !bytes.Equal(before, after) {
				t.Fatalf("rejection modified bytes: %v", err)
			}
		})
	}
}

func TestObservedPrefixChecksExistingBytesBeforeInitialization(t *testing.T) {
	dir := ownerDirectory(t)
	if s, err := Open(dir, "zero.bin", ownerKey(), ownerContext(), durablelog.DefaultLimits(), &PrefixConstraint{}); s != nil || !errors.Is(err, ErrPrefix) {
		t.Fatalf("zero sequence accepted: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "zero.bin")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("invalid prefix created file: %v", err)
	}
	if s, err := Open(dir, "absent.bin", ownerKey(), ownerContext(), durablelog.DefaultLimits(), &PrefixConstraint{Sequence: 1}); s != nil || !errors.Is(err, ErrPrefix) {
		t.Fatalf("missing constrained file accepted: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "absent.bin")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("missing constrained file created header: %v", err)
	}
	_, header, err := binding(ownerKey(), ownerContext())
	if err != nil {
		t.Fatal(err)
	}
	l, err := durablelog.Open(dir, "safety.bin", header, durablelog.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	if err := l.Close(); err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(filepath.Join(dir, "safety.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if s, err := Open(dir, "safety.bin", ownerKey(), ownerContext(), durablelog.DefaultLimits(), &PrefixConstraint{Sequence: 1}); s != nil || !errors.Is(err, ErrPrefix) {
		t.Fatalf("absent record accepted: %v", err)
	}
	after, err := os.ReadFile(filepath.Join(dir, "safety.bin"))
	if err != nil || !bytes.Equal(before, after) || len(after) != durablelog.HeaderSize {
		t.Fatalf("prefix failure appended Bind: %v", err)
	}
	s := ownerOpen(t, dir)
	r, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 1, 1))
	if err != nil {
		t.Fatal(err)
	}
	digest, err := r.Digest()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 2, 1)); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	// Inclusion of an older valid prefix is explicitly not a freshness proof.
	s, err = Open(dir, "safety.bin", ownerKey(), ownerContext(), durablelog.DefaultLimits(), &PrefixConstraint{Sequence: 2, Digest: digest})
	if err != nil {
		t.Fatalf("included prefix: %v", err)
	}
	ownerSequence(t, s, 3)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	before, err = os.ReadFile(filepath.Join(dir, "safety.bin"))
	if err != nil {
		t.Fatal(err)
	}
	for _, prefix := range []PrefixConstraint{{Sequence: 2}, {Sequence: 4, Digest: digest}} {
		if s, err := Open(dir, "safety.bin", ownerKey(), ownerContext(), durablelog.DefaultLimits(), &prefix); s != nil || !errors.Is(err, ErrPrefix) {
			t.Fatalf("mismatched prefix accepted: %v", err)
		}
	}
	after, err = os.ReadFile(filepath.Join(dir, "safety.bin"))
	if err != nil || !bytes.Equal(before, after) {
		t.Fatalf("prefix rejection changed journal: %v", err)
	}
}

func TestCopiesAndConcurrentHandleCopiesShareState(t *testing.T) {
	s := ownerOpen(t, ownerDirectory(t))
	copyHandle := *s
	raw := ownerPrepare(t, ownerContext(), 1, 1)
	original := append([]byte(nil), raw...)
	if _, err := copyHandle.AppendIntent(raw); err != nil {
		t.Fatal(err)
	}
	raw[len(raw)-1] ^= 1
	v, err := s.UnverifiedState()
	if err != nil || !bytes.Equal(v.Intents[0].Preimage, original) {
		t.Fatalf("input copy: %v", err)
	}
	v.Context.NetworkID[0] ^= 1
	v.Intents[0].Preimage[0] ^= 1
	v.Intents[0] = UnverifiedIntent{}
	records, err := copyHandle.ReplayRecords()
	if err != nil {
		t.Fatal(err)
	}
	payload := records[1].Payload()
	payload[0] ^= 1
	records[1] = durablelog.Record{}
	again, err := s.UnverifiedState()
	if err != nil || again.Context != ownerContext() || !bytes.Equal(again.Intents[0].Preimage, original) {
		t.Fatalf("output copy: %v", err)
	}
	const workers = 12
	raws := make([][]byte, workers)
	for i := range raws {
		raws[i] = ownerPrepare(t, ownerContext(), uint64(i+2), byte(i+1))
	}
	errorsCh := make(chan error, workers)
	var wg sync.WaitGroup
	for i, raw := range raws {
		wg.Add(1)
		go func(i int, raw []byte) {
			defer wg.Done()
			target := s
			if i%2 != 0 {
				target = &copyHandle
			}
			_, err := target.AppendIntent(raw)
			errorsCh <- err
		}(i, raw)
	}
	wg.Wait()
	close(errorsCh)
	for err := range errorsCh {
		if err != nil {
			t.Fatal(err)
		}
	}
	ownerSequence(t, s, workers+2)
	if err := copyHandle.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UnverifiedState(); !errors.Is(err, ErrClosed) {
		t.Fatalf("copy close did not stop original: %v", err)
	}
	if _, err := s.AppendIntent(original); !errors.Is(err, ErrClosed) {
		t.Fatalf("append after copied close: %v", err)
	}
}

type uncertainJournal struct {
	*durablelog.Log
	appendCalls int
	failOn      int
	stale       bool
	prior       durablelog.Receipt
}

func (j *uncertainJournal) Append(payload []byte) (durablelog.Receipt, error) {
	j.appendCalls++
	r, err := j.Log.Append(payload)
	if err != nil {
		return durablelog.Receipt{}, err
	}
	if j.appendCalls == j.failOn {
		if j.stale {
			return j.prior, nil
		}
		return durablelog.Receipt{}, durablelog.ErrIO
	}
	j.prior = r
	return r, nil
}

func TestUnknownCompletionPoisonsBeforeApply(t *testing.T) {
	for _, halt := range []bool{false, true} {
		name := "intent"
		if halt {
			name = "halt"
		}
		t.Run(name, func(t *testing.T) {
			dir := ownerDirectory(t)
			bind, header, err := binding(ownerKey(), ownerContext())
			if err != nil {
				t.Fatal(err)
			}
			l, err := durablelog.Open(dir, "safety.bin", header, durablelog.DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			j := &uncertainJournal{Log: l, failOn: 2}
			s, err := openJournal(j, ownerKey(), ownerContext(), bind, nil)
			if err != nil {
				t.Fatal(err)
			}
			copyHandle := *s
			var receipt durablelog.Receipt
			if halt {
				receipt, err = s.Halt(safetyrecord.HaltIO)
			} else {
				receipt, err = s.AppendIntent(ownerPrepare(t, ownerContext(), 1, 1))
			}
			if !errors.Is(err, durablelog.ErrIO) {
				t.Fatalf("unknown outcome: %v", err)
			}
			ownerNoReceipt(t, receipt)
			if len(s.state.view.Intents) != 0 || s.state.view.Halted || s.state.view.Sequence != 1 {
				t.Fatal("failed append applied preview")
			}
			if _, err := copyHandle.UnverifiedState(); !errors.Is(err, ErrPoisoned) {
				t.Fatalf("copied view after uncertainty: %v", err)
			}
			if _, err := copyHandle.Halt(safetyrecord.HaltHistoryGap); !errors.Is(err, ErrPoisoned) {
				t.Fatalf("poisoned operation retried: %v", err)
			}
			if _, err := s.ReplayRecords(); !errors.Is(err, ErrPoisoned) {
				t.Fatalf("poisoned records: %v", err)
			}
			if j.appendCalls != 2 {
				t.Fatal("poisoned operation entered appender")
			}
			if err := s.Close(); err != nil {
				t.Fatal(err)
			}
			// Complete unknown bytes may replay, never retroactively create the
			// failed receipt or cancel the host's known unsafe outcome.
			reopened := ownerOpen(t, dir)
			v, err := reopened.UnverifiedState()
			if err != nil || v.Sequence != 2 || v.Halted != halt || (!halt && len(v.Intents) != 1) {
				t.Fatalf("complete unknown image: %+v %v", v, err)
			}
			ownerNoReceipt(t, receipt)
		})
	}
}

func TestWrongReceiptAssociationPoisons(t *testing.T) {
	dir := ownerDirectory(t)
	bind, header, err := binding(ownerKey(), ownerContext())
	if err != nil {
		t.Fatal(err)
	}
	l, err := durablelog.Open(dir, "safety.bin", header, durablelog.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	j := &uncertainJournal{Log: l, failOn: 2, stale: true}
	s, err := openJournal(j, ownerKey(), ownerContext(), bind, nil)
	if err != nil {
		t.Fatal(err)
	}
	r, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 1, 1))
	if !errors.Is(err, ErrReceipt) {
		t.Fatalf("wrong request receipt: %v", err)
	}
	ownerNoReceipt(t, r)
	if _, err := s.UnverifiedState(); !errors.Is(err, ErrPoisoned) {
		t.Fatalf("wrong receipt did not poison: %v", err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestBudgetFailureStopsStoreAndZeroHandlesReject(t *testing.T) {
	dir := ownerDirectory(t)
	limits := durablelog.DefaultLimits()
	limits.MaxRecords = 1
	s, err := Open(dir, "safety.bin", ownerKey(), ownerContext(), limits, nil)
	if err != nil {
		t.Fatal(err)
	}
	r, err := s.AppendIntent(ownerPrepare(t, ownerContext(), 1, 1))
	if !errors.Is(err, durablelog.ErrLimits) {
		t.Fatalf("budget: %v", err)
	}
	ownerNoReceipt(t, r)
	if _, err := s.UnverifiedState(); !errors.Is(err, ErrPoisoned) {
		t.Fatalf("append error not stopped: %v", err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	for _, zero := range []*Store{nil, {}, &Store{}} {
		if _, err := zero.AppendIntent(nil); !errors.Is(err, ErrClosed) {
			t.Fatalf("zero append: %v", err)
		}
		if _, err := zero.Halt(safetyrecord.HaltIO); !errors.Is(err, ErrClosed) {
			t.Fatalf("zero halt: %v", err)
		}
		if _, err := zero.UnverifiedState(); !errors.Is(err, ErrClosed) {
			t.Fatalf("zero view: %v", err)
		}
		if _, err := zero.ReplayRecords(); !errors.Is(err, ErrClosed) {
			t.Fatalf("zero records: %v", err)
		}
		if err := zero.Close(); !errors.Is(err, ErrClosed) {
			t.Fatalf("zero close: %v", err)
		}
	}
}
