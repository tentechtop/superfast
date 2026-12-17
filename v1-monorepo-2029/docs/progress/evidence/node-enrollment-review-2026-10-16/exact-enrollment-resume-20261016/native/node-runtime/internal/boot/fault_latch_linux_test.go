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
)

var injectedStateFault = errors.New("public test state write failure")
var injectedMarkerFault = errors.New("public test marker IO failure")

type terminalDB struct {
	storeIO
	kind    faultKind
	written bool
	calls   int
	after   func()
}

func (f *terminalDB) Apply(ms []storage.Mutation) error {
	kind := faultKind(0)
	for _, m := range ms {
		if string(m.Key) == haltKey {
			kind = faultHalt
		}
		if string(m.Key) == recordKey {
			r, _ := decode(m.Value)
			kind = faultBoot
			if r.Clean {
				kind = faultClean
			}
		}
	}
	if kind != f.kind {
		return f.storeIO.Apply(ms)
	}
	f.calls++
	if f.written {
		if err := f.storeIO.Apply(ms); err != nil {
			return err
		}
	}
	if f.after != nil {
		f.after()
	}
	return injectedStateFault
}

func readDiskRecord(t *testing.T, root string) []byte {
	t.Helper()
	db, err := storage.Open(filepath.Join(root, "infra-kv-v1"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	b, err := db.Get([]byte(recordKey))
	if errors.Is(err, storage.ErrNotFound) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func assertLatch(t *testing.T, root string, kind faultKind) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(root, faultLatchName))
	if err != nil {
		t.Fatal(err)
	}
	f, err := decodeFault(b)
	if err != nil || f.kind != kind || f.first.Network != network() {
		t.Fatal("invalid saved responsibility", err)
	}
	return b
}

func TestTerminalFaultIndependentCodec(t *testing.T) {
	b, err := os.ReadFile("testdata/terminal-fault-v1.json")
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
				t.Fatal("accepted")
			}
		})
	}
}

func TestTerminalFaultActualStateWritesPersistResponsibility(t *testing.T) {
	for _, kind := range []faultKind{faultBoot, faultClean, faultHalt} {
		for _, written := range []bool{false, true} {
			name := map[faultKind]string{faultBoot: "boot", faultClean: "clean", faultHalt: "halt"}[kind]
			if written {
				name += "_written_error"
			} else {
				name += "_not_written"
			}
			t.Run(name, func(t *testing.T) {
				root := path(t)
				var f *terminalDB
				if kind == faultBoot {
					g, pending, err := prepareDirectories(root, network(), nil)
					if err != nil {
						t.Fatal(err)
					}
					db, err := storage.Open(g.kv)
					if err != nil {
						t.Fatal(err)
					}
					f = &terminalDB{storeIO: db, kind: kind, written: written}
					s, err := startFaultObserved(f, g, pending, network(), nil, nil, nil)
					if s != nil || !errors.Is(err, injectedStateFault) || !errors.Is(err, ErrUnknown) || errors.Is(err, ErrFaultSave) {
						t.Fatal("boot false ACK or latch not saved", err)
					}
					db.Close()
					g.release()
				} else {
					s := open(t, root)
					f = &terminalDB{storeIO: s.core.db, kind: kind, written: written}
					s.core.db = f
					var err error
					if kind == faultClean {
						err = s.Close()
					} else {
						err = s.HaltKnownHistory()
					}
					if !errors.Is(err, injectedStateFault) || !errors.Is(err, ErrUnknown) || errors.Is(err, ErrFaultSave) {
						t.Fatal("false ACK or latch not saved", err)
					}
					if kind == faultHalt {
						copySession := *s
						if _, _, err := copySession.LoadReplayPoint(); !errors.Is(err, ErrUnknown) {
							t.Fatal("copy escaped")
						}
					}
					for i := 0; i < 3; i++ {
						if err := s.Close(); !errors.Is(err, injectedStateFault) {
							t.Fatal("close lost fault", err)
						}
						if err := s.Abort(); !errors.Is(err, injectedStateFault) {
							t.Fatal("abort lost fault", err)
						}
					}
				}
				if f.calls != 1 {
					t.Fatal("failed write retried", f.calls)
				}
				marker := assertLatch(t, root, kind)
				raw := readDiskRecord(t, root)
				if kind == faultClean {
					r, err := decode(raw)
					if err != nil || r.Clean != written {
						t.Fatal("actual clean image differs", err, r.Clean)
					}
				}
				for i := 0; i < 2; i++ {
					s, err := Open(root, network())
					want := ErrFaultLatched
					if kind == faultHalt && written {
						want = ErrHalted
					}
					if s != nil || !errors.Is(err, want) {
						t.Fatal("failed state resurrected", err)
					}
				}
				if !bytes.Equal(raw, readDiskRecord(t, root)) {
					t.Fatal("refusal advanced boot")
				}
				after, _ := os.ReadFile(filepath.Join(root, faultLatchName))
				if !bytes.Equal(marker, after) {
					t.Fatal("latch changed")
				}
			})
		}
	}
}

type markerFileFault struct {
	*os.File
	mode                  string
	writes, syncs, closes *int
}

func (f *markerFileFault) Write(b []byte) (int, error) {
	(*f.writes)++
	switch f.mode {
	case "zero":
		return 0, injectedMarkerFault
	case "partial":
		n, _ := f.File.Write(b[:17])
		return n, injectedMarkerFault
	case "short_nil":
		return f.File.Write(b[:17])
	case "full_error":
		n, err := f.File.Write(b)
		return n, errors.Join(err, injectedMarkerFault)
	}
	return f.File.Write(b)
}
func (f *markerFileFault) Sync() error {
	(*f.syncs)++
	if f.mode == "sync_before" {
		return injectedMarkerFault
	}
	err := f.File.Sync()
	if f.mode == "sync_after" {
		return errors.Join(err, injectedMarkerFault)
	}
	return err
}
func (f *markerFileFault) Close() error {
	(*f.closes)++
	err := f.File.Close()
	if f.mode == "close" {
		return errors.Join(err, injectedMarkerFault)
	}
	return err
}

func TestTerminalFaultMarkerIOErrorsNeverAck(t *testing.T) {
	for _, mode := range []string{"open", "zero", "partial", "short_nil", "full_error", "sync_before", "sync_after", "directory_sync", "close"} {
		t.Run(mode, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			db := &terminalDB{storeIO: s.core.db, kind: faultClean, written: true}
			s.core.db = db
			writes, syncs, closes, dirs := 0, 0, 0, 0
			s.core.faultIO = &faultLatchIO{open: func(p string) (faultFile, error) {
				if mode == "open" {
					return nil, injectedMarkerFault
				}
				fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
				if err != nil {
					return nil, err
				}
				return &markerFileFault{File: os.NewFile(uintptr(fd), "marker-test"), mode: mode, writes: &writes, syncs: &syncs, closes: &closes}, nil
			}, syncDir: func(p string) error {
				dirs++
				err := syncDirectory(p)
				if mode == "directory_sync" {
					return errors.Join(err, injectedMarkerFault)
				}
				return err
			}}
			err := s.Close()
			if !errors.Is(err, injectedStateFault) || !errors.Is(err, ErrFaultSave) || mode != "short_nil" && !errors.Is(err, injectedMarkerFault) {
				t.Fatal("failure hidden", err)
			}
			if mode != "open" && (writes != 1 || syncs != 1 || closes != 1 || dirs != 1) {
				t.Fatal("best effort sync/close not attempted exactly once", writes, syncs, closes, dirs)
			}
			if err := s.Abort(); !errors.Is(err, injectedStateFault) {
				t.Fatal("repeat hid failure")
			}
			b, re := os.ReadFile(filepath.Join(root, faultLatchName))
			if mode == "open" {
				if !errors.Is(re, os.ErrNotExist) {
					t.Fatal(re)
				}
				s = open(t, root)
				if snapshot(t, s).Recovery != "clean_restart" {
					t.Fatal("absent marker guarantee invented")
				}
				s.Abort()
				return
			}
			want := faultLatchBytes
			if mode == "zero" {
				want = 0
			}
			if mode == "partial" || mode == "short_nil" {
				want = 17
			}
			if re != nil || len(b) != want {
				t.Fatal("actual marker image", re, len(b), want)
			}
			for i := 0; i < 2; i++ {
				got, err := Open(root, network())
				if got != nil || !errors.Is(err, ErrFaultLatched) {
					t.Fatal("error marker ignored", err)
				}
			}
		})
	}
}

func TestTerminalFaultConcurrentCopiesAndRepeatedRelease(t *testing.T) {
	root := path(t)
	s := open(t, root)
	db := &terminalDB{storeIO: s.core.db, kind: faultHalt, written: false}
	s.core.db = db
	copySession := *s
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := copySession.HaltKnownHistory(); !errors.Is(err, ErrUnknown) {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if db.calls != 1 {
		t.Fatal("concurrent fault retried")
	}
	marker := assertLatch(t, root, faultHalt)
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			var err error
			if i%2 == 0 {
				err = s.Close()
			} else {
				err = copySession.Abort()
			}
			if !errors.Is(err, injectedStateFault) {
				t.Error(err)
			}
		}(i)
	}
	wg.Wait()
	after, _ := os.ReadFile(filepath.Join(root, faultLatchName))
	if !bytes.Equal(marker, after) {
		t.Fatal("repeat cleared marker")
	}
}

func TestTerminalFaultAnyImageBlocksAndNoAutomaticRewrite(t *testing.T) {
	for _, kind := range []string{"empty", "partial", "bad", "valid_wrong_domain", "directory", "broken_symlink", "fifo"} {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			g := s.core.guard
			s.Close()
			raw := readDiskRecord(t, root)
			p := filepath.Join(root, faultLatchName)
			switch kind {
			case "directory":
				os.Mkdir(p, 0700)
			case "broken_symlink":
				os.Symlink("absent", p)
			case "fifo":
				syscall.Mkfifo(p, 0600)
			default:
				b := []byte{}
				if kind == "partial" {
					b = []byte("SFFAIL01")
				}
				if kind == "bad" {
					b = bytes.Repeat([]byte{7}, faultLatchBytes)
				}
				if kind == "valid_wrong_domain" {
					r := g.first
					r.Network.NetworkID[0]++
					b = encodeFault(faultRecord{first: r, attempt: r, rootIno: 1, kind: faultBoot})
				}
				if err := os.WriteFile(p, b, 0600); err != nil {
					t.Fatal(err)
				}
			}
			before, err := os.Lstat(p)
			if err != nil {
				t.Fatal(err)
			}
			for i := 0; i < 2; i++ {
				got, err := Open(root, network())
				if got != nil || !errors.Is(err, ErrFaultLatched) {
					t.Fatal("bad image ignored", err)
				}
			}
			after, _ := os.Lstat(p)
			if !os.SameFile(before, after) || !bytes.Equal(raw, readDiskRecord(t, root)) {
				t.Fatal("refusal changed responsibility/state")
			}
		})
	}
}

func TestTerminalFaultNoSideEffectRejectionDoesNotLatch(t *testing.T) {
	root := path(t)
	s := open(t, root)
	if got, err := Open(root, network()); got != nil || !errors.Is(err, ErrLocked) {
		t.Fatal(err)
	}
	if err := s.CommitReplayPoint(point(), true, point()); !errors.Is(err, ErrReplayCAS) {
		t.Fatal(err)
	}
	s.Close()
	n := network()
	n.NetworkID[0]++
	if got, err := Open(root, n); got != nil || !errors.Is(err, ErrNetwork) {
		t.Fatal(err)
	}
	if _, err := os.Lstat(filepath.Join(root, faultLatchName)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("healthy root polluted", err)
	}
	s = open(t, root)
	s.Close()
}

func TestTerminalFaultUnsafeRootCannotBeMarked(t *testing.T) {
	root := path(t)
	s := open(t, root)
	s.core.db = &terminalDB{storeIO: s.core.db, kind: faultClean, written: true, after: func() {
		if err := os.Chmod(root, 0755); err != nil {
			t.Fatal(err)
		}
	}}
	if err := s.Close(); !errors.Is(err, injectedStateFault) || !errors.Is(err, ErrFaultSave) || !errors.Is(err, ErrPath) {
		t.Fatal("unsafe root error hidden", err)
	}
	if _, err := os.Lstat(filepath.Join(root, faultLatchName)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("unsafe root marked")
	}
	os.Chmod(root, 0700)
	s = open(t, root)
	s.Abort() // Explicit uncovered boundary: no safe marker could be saved.
}
