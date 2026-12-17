//go:build linux

package boot

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"

	storage "superfast.local/node-storage"
	"superfast.local/node/internal/protocol/durablelog"
)

func TestReplayWriteExactChainCopiesAndCleanCompletion(t *testing.T) {
	root := path(t)
	s := open(t, root)
	copySession := *s
	first := point()
	if err := s.CommitReplayPoint(ReplayPoint{}, false, first); err != nil {
		t.Fatal(err)
	}
	op := s.core.writes.last
	if op.run != s.core.current || op.exists || op.before != (ReplayPoint{}) || op.after != first || s.core.writes.count != 1 {
		t.Fatal("intent not owned/full", op)
	}
	if err := copySession.CommitReplayPoint(first, true, first); err != nil || s.core.writes.count != 1 {
		t.Fatal("noop wrote intent", err)
	}
	next := first
	next.Revision++
	next.FileBytes += 542
	next.FileHash[0]++
	next.StateID[0]++
	var wg sync.WaitGroup
	results := make(chan error, 16)
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); results <- copySession.CommitReplayPoint(first, true, next) }()
	}
	wg.Wait()
	close(results)
	success := 0
	for err := range results {
		if err == nil {
			success++
		} else if !errors.Is(err, ErrReplayCAS) {
			t.Fatal(err)
		}
	}
	if success != 1 || s.core.writes.count != 2 || s.core.writes.last.before != first || s.core.writes.last.after != next {
		t.Fatal("competing operation chain", success)
	}
	if err := copySession.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := open(t, root)
	if got, found, err := reopened.LoadReplayPoint(); err != nil || !found || got != next {
		t.Fatal("clean completion lost exact target", err)
	}
	if snapshot(t, reopened).Recovery != "clean_restart" {
		t.Fatal("completion not clean")
	}
	reopened.Abort() // No new checkpoint intent in this read-only boot.
	if snapshot(t, open(t, root)).Recovery != "unclean_restart" {
		t.Fatal("prior completed intents blocked read-only restart")
	}
}

type replayLogFault struct {
	replayIntentLog
	appendMode string
	closeError bool
}

func (f *replayLogFault) Append(raw []byte) (durablelog.Receipt, error) {
	if f.appendMode == "error" {
		return durablelog.Receipt{}, durablelog.ErrIO
	}
	if f.appendMode == "empty_receipt" {
		return durablelog.Receipt{}, nil
	}
	if f.appendMode == "wrong_receipt" {
		raw = append([]byte{}, raw...)
		raw[len(raw)-1] ^= 1
	}
	return f.replayIntentLog.Append(raw)
}
func (f *replayLogFault) Close() error {
	err := f.replayIntentLog.Close()
	if f.closeError {
		return errors.Join(err, durablelog.ErrIO)
	}
	return err
}

func TestReplayWriteIntentAckAndCloseAreRequired(t *testing.T) {
	for _, kind := range []string{"error", "empty_receipt", "wrong_receipt", "close_error"} {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			w, err := loadReplayWrites(s.core.guard, s.core.db, s.core.current, false, true, nil)
			if err != nil {
				t.Fatal(err)
			}
			w.log = &replayLogFault{replayIntentLog: w.log, appendMode: kind, closeError: kind == "close_error"}
			s.core.writes = w
			f := &replayDBFault{storeIO: s.core.db}
			s.core.db = f
			err = s.CommitReplayPoint(ReplayPoint{}, false, point())
			if kind == "close_error" {
				if err != nil || f.writes != 1 {
					t.Fatal(err)
				}
				if err := s.Close(); !errors.Is(err, durablelog.ErrIO) {
					t.Fatal("intent close error hidden", err)
				}
				if next, err := Open(root, network()); next != nil || !errors.Is(err, ErrFaultLatched) {
					t.Fatal("close failure resolved pending", err)
				}
			} else {
				if !errors.Is(err, ErrUnknown) || f.writes != 0 {
					t.Fatal("DB write before exact intent ACK", err, f.writes)
				}
				if err := s.Close(); !errors.Is(err, ErrUnknown) {
					t.Fatal(err)
				}
			}
		})
	}
}

func TestReplayWriteFullDomainRunAndHistoryAreRechecked(t *testing.T) {
	for _, kind := range []string{"storage", "network", "future_boot", "same_boot_other_run", "broken_before"} {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			first := point()
			if err := s.CommitReplayPoint(ReplayPoint{}, false, first); err != nil {
				t.Fatal(err)
			}
			run := s.core.current
			s.Close()
			next := first
			next.Revision++
			next.FileBytes += 542
			next.FileHash[0]++
			next.StateID[0]++
			op := replayWrite{run: run, exists: true, before: first, after: next}
			switch kind {
			case "storage":
				op.run.StorageID[0]++
			case "network":
				op.run.Network.NetworkID[0]++
			case "future_boot":
				op.run.Boot++
			case "same_boot_other_run":
				op.run.RunID[0]++
			case "broken_before":
				op.before.FileHash[0]++
			}
			id := sha256.Sum256(append([]byte("SFREPLAY-WRITES-1"), run.StorageID[:]...))
			n := run.Network
			l, err := durablelog.Open(root, replayWritesName, durablelog.Header{NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash, JournalID: id}, durablelog.DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			if _, err := l.Append(encodeReplayWrite(op)); err != nil {
				t.Fatal(err)
			}
			l.Close()
			db, err := storage.Open(filepath.Join(root, "infra-kv-v1"))
			if err != nil {
				t.Fatal(err)
			}
			if err := db.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(next)}}); err != nil {
				t.Fatal(err)
			}
			db.Close()
			if next, err := Open(root, network()); next != nil || !errors.Is(err, ErrReplayPending) {
				t.Fatal("target match bypassed bad context/history", err)
			}
		})
	}
}

type replayDBFault struct {
	storeIO
	writes int
	mode   string
}

func (f *replayDBFault) Apply(ms []storage.Mutation) error {
	checkpoint := false
	for _, m := range ms {
		if string(m.Key) == replayKey {
			checkpoint = true
		}
	}
	if !checkpoint {
		return f.storeIO.Apply(ms)
	}
	f.writes++
	if f.mode == "not_written" {
		return storage.ErrWriteUnknown
	}
	if err := f.storeIO.Apply(ms); err != nil {
		return err
	}
	if f.mode == "written_error" {
		return storage.ErrWriteUnknown
	}
	return nil
}

func TestReplayWriteFaultsPersistPendingAndNeverClean(t *testing.T) {
	for _, kind := range []string{"before_intent", "after_intent", "not_written", "written_error", "guard_before_db", "guard_after_db"} {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			f := &replayDBFault{storeIO: s.core.db, mode: kind}
			s.core.db = f
			s.core.replayObserver = func(stage string) error {
				if kind == "before_intent" && stage == "replay_before_intent" || kind == "after_intent" && stage == "replay_intent_ack" {
					return initializationCut
				}
				if kind == "guard_before_db" && stage == "replay_intent_ack" || kind == "guard_after_db" && stage == "replay_db_ack" {
					return os.Chmod(root, 0755)
				}
				return nil
			}
			if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) {
				t.Fatal("unknown write acknowledged", err)
			}
			copySession := *s
			if _, _, err := copySession.LoadReplayPoint(); !errors.Is(err, ErrUnknown) {
				t.Fatal("copy escaped stop", err)
			}
			if err := copySession.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) {
				t.Fatal("retried operation", err)
			}
			wantWrites := 1
			if kind == "before_intent" || kind == "after_intent" || kind == "guard_before_db" {
				wantWrites = 0
			}
			if f.writes != wantWrites {
				t.Fatal("DB write before confirmed intent or retry", f.writes)
			}
			os.Chmod(root, 0700)
			if err := s.Close(); kind != "before_intent" && !errors.Is(err, ErrUnknown) || kind == "before_intent" && err != nil {
				t.Fatal(err)
			}
			before := mutate(t, root, func(b []byte) []byte { return b })
			r, err := decode(before)
			if err != nil || r.Clean {
				t.Fatal("failed operation marked clean", err)
			}
			if kind == "before_intent" {
				if _, err := os.Lstat(filepath.Join(root, replayWritesName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("before-intent fault wrote log")
				}
				// No checkpoint DB call occurred; persistent intent coverage did not begin.
				reopened, err := Open(root, network())
				if err != nil {
					t.Fatal(err)
				}
				reopened.Abort()
			} else {
				want := ErrFaultLatched
				if kind == "guard_before_db" || kind == "guard_after_db" {
					want = ErrReplayPending
				}
				for i := 0; i < 2; i++ {
					if next, err := Open(root, network()); next != nil || !errors.Is(err, want) {
						t.Fatal("known checkpoint failure forgotten", err)
					}
				}
				after := mutate(t, root, func(b []byte) []byte { return b })
				if !bytes.Equal(before, after) {
					t.Fatal("pending reopen advanced boot")
				}
			}
		})
	}
}

func TestReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins(t *testing.T) {
	for _, halt := range []bool{false, true} {
		root := path(t)
		s := open(t, root)
		if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); err != nil {
			t.Fatal(err)
		}
		want := ErrReplayPending
		if halt {
			if err := s.HaltKnownHistory(); err != nil {
				t.Fatal(err)
			}
			want = ErrHalted
		}
		s.Abort()
		if next, err := Open(root, network()); next != nil || !errors.Is(err, want) {
			t.Fatal("unclean success/HALT automatically resolved", err)
		}
	}
}

func TestReplayWriteCorruptIntentOrMismatchedTargetRefuses(t *testing.T) {
	for _, kind := range []string{"truncated", "bad_payload", "wrong_target", "permissions", "missing_identity_binding"} {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); err != nil {
				t.Fatal(err)
			}
			s.Close()
			p := filepath.Join(root, replayWritesName)
			switch kind {
			case "truncated", "bad_payload":
				b, err := os.ReadFile(p)
				if err != nil {
					t.Fatal(err)
				}
				if kind == "truncated" {
					b = b[:len(b)-1]
				} else {
					b[len(b)-1] ^= 1
				}
				if err := os.WriteFile(p, b, 0600); err != nil {
					t.Fatal(err)
				}
			case "permissions":
				if err := os.Chmod(p, 0644); err != nil {
					t.Fatal(err)
				}
			case "wrong_target", "missing_identity_binding":
				db, err := storage.Open(filepath.Join(root, "infra-kv-v1"))
				if err != nil {
					t.Fatal(err)
				}
				m := storage.Mutation{Key: []byte(identityKey), Delete: true}
				if kind == "wrong_target" {
					p := point()
					p.StateID[0]++
					m = storage.Mutation{Key: []byte(replayKey), Value: encodeReplay(p)}
				}
				if err := db.Apply([]storage.Mutation{m}); err != nil {
					t.Fatal(err)
				}
				db.Close()
			}
			if next, err := Open(root, network()); next != nil || err == nil {
				t.Fatal("bad intent/target/identity accepted", err)
			}
		})
	}
}
