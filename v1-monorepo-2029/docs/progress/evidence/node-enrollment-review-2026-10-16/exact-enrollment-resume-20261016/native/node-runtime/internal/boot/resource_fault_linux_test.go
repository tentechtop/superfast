//go:build linux

package boot

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"syscall"
	"testing"

	storage "superfast.local/node-storage"
	"superfast.local/node/internal/protocol/durablelog"
)

var injectedResourceClose = errors.New("public test resource closed then returned error")

type resourceIntentFault struct {
	replayIntentLog
	appendMode string
	closeError bool
	closes     int
}

func (l *resourceIntentFault) Append(raw []byte) (durablelog.Receipt, error) {
	switch l.appendMode {
	case "not_written":
		return durablelog.Receipt{}, injectedStateFault
	case "written_error":
		_, err := l.replayIntentLog.Append(raw)
		return durablelog.Receipt{}, errors.Join(err, injectedStateFault)
	case "empty_receipt":
		return durablelog.Receipt{}, nil
	case "wrong_receipt":
		b := append([]byte{}, raw...)
		b[len(b)-1] ^= 1
		return l.replayIntentLog.Append(b)
	}
	return l.replayIntentLog.Append(raw)
}
func (l *resourceIntentFault) Close() error {
	l.closes++
	err := l.replayIntentLog.Close()
	if l.closeError {
		return errors.Join(err, injectedResourceClose)
	}
	return err
}

type resourceDBClose struct {
	storeIO
	calls      int
	closeError bool
}

func (d *resourceDBClose) Close() error {
	d.calls++
	err := d.storeIO.Close()
	if d.closeError {
		return errors.Join(err, injectedResourceClose)
	}
	return err
}

func anchorFaultOps(mode string, counts *[4]int) *faultLatchIO {
	return &faultLatchIO{open: func(p string) (faultFile, error) {
		if mode == "open" {
			return nil, injectedMarkerFault
		}
		fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
		if err != nil {
			return nil, err
		}
		return &markerFileFault{File: os.NewFile(uintptr(fd), "public-anchor-io"), mode: mode, writes: &counts[0], syncs: &counts[1], closes: &counts[2]}, nil
	}, syncDir: func(p string) error {
		counts[3]++
		err := syncDirectory(p)
		if mode == "directory_sync" {
			return errors.Join(err, injectedMarkerFault)
		}
		return err
	}}
}
func assertResourceRefuses(t *testing.T, root string, kind faultKind) {
	t.Helper()
	marker := assertLatch(t, root, kind)
	before := readDiskRecord(t, root)
	for i := 0; i < 2; i++ {
		s, err := Open(root, network())
		if s != nil || !errors.Is(err, ErrFaultLatched) {
			t.Fatal("resource failure resurrected", err)
		}
	}
	after, _ := os.ReadFile(filepath.Join(root, faultLatchName))
	if !bytes.Equal(marker, after) || !bytes.Equal(before, readDiskRecord(t, root)) {
		t.Fatal("refusal mutated latch or boot")
	}
}

func TestResourceFaultIndependentV2Codec(t *testing.T) {
	b, err := os.ReadFile("testdata/resource-fault-v2.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Cases   []string
		Invalid []struct{ Name, Hex string }
	}
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	for _, s := range f.Cases {
		b, _ := hex.DecodeString(s)
		r, err := decodeFault(b)
		if err != nil || !bytes.Equal(b, encodeFault(r)) {
			t.Fatal(err)
		}
	}
	for _, c := range f.Invalid {
		t.Run(c.Name, func(t *testing.T) {
			b, _ := hex.DecodeString(c.Hex)
			if _, err := decodeFault(b); err == nil {
				t.Fatal("bad version/kind accepted")
			}
		})
	}
}

func TestResourceFaultIntentAppendAndReceipt(t *testing.T) {
	for _, mode := range []string{"not_written", "written_error", "empty_receipt", "wrong_receipt"} {
		t.Run(mode, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			var log *resourceIntentFault
			s.core.hooks.intent = func(l replayIntentLog) replayIntentLog {
				log = &resourceIntentFault{replayIntentLog: l, appendMode: mode}
				return log
			}
			db := &replayDBFault{storeIO: s.core.db}
			s.core.db = db
			if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) || db.writes != 0 {
				t.Fatal("invalid append ACK or checkpoint", err)
			}
			copySession := *s
			if _, _, err := copySession.LoadReplayPoint(); !errors.Is(err, ErrUnknown) {
				t.Fatal("copy escaped")
			}
			for i := 0; i < 2; i++ {
				if err := copySession.Close(); !errors.Is(err, ErrUnknown) {
					t.Fatal("lost failure", err)
				}
				copySession.Abort()
			}
			if log.closes != 1 {
				t.Fatal("intent close retried")
			}
			assertResourceRefuses(t, root, faultIntent)
			info, _ := os.Stat(filepath.Join(root, replayWritesName))
			want := int64(138)
			if mode == "written_error" || mode == "wrong_receipt" {
				want += 626 + 90
			}
			if info.Size() != want {
				t.Fatal("actual append image", info.Size(), want)
			}
		})
	}
}

func TestResourceFaultAnchorActualIOImages(t *testing.T) {
	for _, mode := range []string{"open", "zero", "partial", "short_nil", "full_error", "sync_before", "sync_after", "directory_sync", "close"} {
		t.Run(mode, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			var counts [4]int
			s.core.hooks.anchorIO = anchorFaultOps(mode, &counts)
			db := &replayDBFault{storeIO: s.core.db}
			s.core.db = db
			err := s.CommitReplayPoint(ReplayPoint{}, false, point())
			if !errors.Is(err, ErrUnknown) || db.writes != 0 || mode != "short_nil" && !errors.Is(err, injectedMarkerFault) {
				t.Fatal("anchor IO false ACK", err)
			}
			if err := s.Close(); !errors.Is(err, ErrUnknown) {
				t.Fatal(err)
			}
			assertResourceRefuses(t, root, faultEnable)
			if mode != "open" && counts[2] != 1 {
				t.Fatal("anchor close retried", counts)
			}
			b, re := os.ReadFile(filepath.Join(root, replayAnchorName))
			if mode == "open" {
				if !errors.Is(re, os.ErrNotExist) {
					t.Fatal(re)
				}
				return
			}
			want := 610
			if mode == "zero" {
				want = 0
			}
			if mode == "partial" || mode == "short_nil" {
				want = 17
			}
			if re != nil || len(b) != want {
				t.Fatal("anchor image", re, len(b), want)
			}
		})
	}
}

func TestResourceFaultFinishCloseAndSingleLatchAttempt(t *testing.T) {
	for _, mode := range []string{"intent_close", "db_close_clean", "db_close_abort", "both", "append_and_both"} {
		t.Run(mode, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			w := enableReplay(t, s)
			l := &resourceIntentFault{replayIntentLog: w.log, closeError: mode == "intent_close" || mode == "both" || mode == "append_and_both"}
			w.log = l
			db := &resourceDBClose{storeIO: s.core.db, closeError: mode != "intent_close"}
			s.core.db = db
			attempts := 0
			s.core.faultIO = &faultLatchIO{open: func(p string) (faultFile, error) {
				attempts++
				fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
				if err != nil {
					return nil, err
				}
				return os.NewFile(uintptr(fd), "public-latch-count"), nil
			}}
			want := faultDBClose
			if mode == "intent_close" || mode == "both" {
				want = faultIntentClose
			}
			if mode == "append_and_both" {
				want = faultIntent
				l.appendMode = "written_error"
				if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, injectedStateFault) {
					t.Fatal(err)
				}
			}
			var err error
			if mode == "db_close_abort" {
				err = s.Abort()
			} else {
				err = s.Close()
			}
			if !errors.Is(err, injectedResourceClose) || !errors.Is(err, ErrUnknown) {
				t.Fatal("close failure lost", err)
			}
			if mode == "append_and_both" && !errors.Is(err, injectedStateFault) {
				t.Fatal("original append error lost")
			}
			if attempts != 1 || l.closes != 1 || db.calls != 1 {
				t.Fatal("latch or close retried", attempts, l.closes, db.calls)
			}
			copySession := *s
			var wg sync.WaitGroup
			for i := 0; i < 8; i++ {
				wg.Add(1)
				go func() {
					defer wg.Done()
					if err := copySession.Abort(); !errors.Is(err, injectedResourceClose) {
						t.Error(err)
					}
				}()
			}
			wg.Wait()
			r, _ := decode(readDiskRecord(t, root))
			if r.Clean != (mode == "db_close_clean") {
				t.Fatal("actual clean after close failure", r.Clean)
			}
			assertResourceRefuses(t, root, want)
		})
	}
}

func TestResourceFaultStartupCleanupBeforeLeaseRelease(t *testing.T) {
	for _, mode := range []string{"intent", "db", "constructor", "boot_and_db"} {
		t.Run(mode, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			enableReplay(t, s)
			s.Close()
			g, pending, err := prepareDirectories(root, network(), nil)
			if err != nil {
				t.Fatal(err)
			}
			real, err := storage.Open(g.kv)
			if err != nil {
				t.Fatal(err)
			}
			db := &resourceDBClose{storeIO: real, closeError: mode == "db" || mode == "boot_and_db"}
			c := &core{db: db, guard: g, current: g.first}
			var log *resourceIntentFault
			c.hooks.intent = func(l replayIntentLog) replayIntentLog {
				log = &resourceIntentFault{replayIntentLog: l, closeError: mode == "intent" || mode == "constructor"}
				return log
			}
			if mode == "constructor" {
				if err := real.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(point())}}); err != nil {
					t.Fatal(err)
				}
			}
			if mode == "boot_and_db" {
				c.db = &terminalDB{storeIO: db, kind: faultBoot, written: true}
			}
			observer := func(stage string) error {
				if stage == "boot_before_write" && mode != "boot_and_db" {
					return initializationCut
				}
				return nil
			}
			got, err := startOwned(c, pending, network(), observer)
			if got != nil || err == nil {
				t.Fatal("failed startup ACK")
			}
			err = c.closeFailedStart(err)
			if !errors.Is(err, injectedResourceClose) {
				t.Fatal("cleanup close lost", err)
			}
			// Still holding the original lease after persistence and cleanup.
			if got, err := Open(root, network()); got != nil || !errors.Is(err, ErrLocked) {
				t.Fatal("lease released before responsibility")
			}
			g.release()
			want := faultIntentClose
			if mode == "db" {
				want = faultDBClose
			}
			if mode == "boot_and_db" {
				want = faultBoot
			}
			assertResourceRefuses(t, root, want)
			if log != nil && log.closes != 1 {
				t.Fatal("startup intent close retried")
			}
		})
	}
}

func TestResourceFaultNoSideEffectOrUnsafeRootBoundary(t *testing.T) {
	for _, mode := range []string{"before_intent", "before_enable", "unsafe_after_append"} {
		t.Run(mode, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			s.core.replayObserver = func(stage string) error {
				if mode == "before_intent" && stage == "replay_before_intent" || mode == "before_enable" && stage == "replay_before_enable" {
					return initializationCut
				}
				if mode == "unsafe_after_append" && stage == "replay_intent_ack" {
					return os.Chmod(root, 0755)
				}
				return nil
			}
			if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) {
				t.Fatal(err)
			}
			os.Chmod(root, 0700)
			s.Close()
			if _, err := os.Lstat(filepath.Join(root, faultLatchName)); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("no-side-effect/unsafe root marked", err)
			}
			if mode != "unsafe_after_append" {
				s = open(t, root)
				s.Abort()
			} else {
				got, err := Open(root, network())
				if got != nil || !errors.Is(err, ErrReplayPending) {
					t.Fatal("unsafe marker failure bypassed original intent", err)
				}
			}
		})
	}
}
