//go:build linux

package boot

import (
	"encoding/json"
	"errors"
	"os"
	"syscall"
	"testing"

	storage "superfast.local/node-storage"
)

func TestTerminalFaultProcessHelper(t *testing.T) {
	root, cut := os.Getenv("SUPERFAST_PUBLIC_TEST_FAULT_ROOT"), os.Getenv("SUPERFAST_PUBLIC_TEST_FAULT_CUT")
	if root == "" {
		t.Skip("process helper")
	}
	name, mode := os.Getenv("SUPERFAST_PUBLIC_TEST_FAULT_KIND"), os.Getenv("SUPERFAST_PUBLIC_TEST_FAULT_MODE")
	kind := map[string]faultKind{"boot": faultBoot, "clean": faultClean, "halt": faultHalt}[name]
	if kind == 0 {
		t.Fatal("invalid public test kind")
	}
	written := os.Getenv("SUPERFAST_PUBLIC_TEST_FAULT_WRITTEN") == "1"
	wait := func(stage string) error {
		if stage == cut {
			out := map[string]any{"event": "terminal_fault_cut", "stage": stage, "kind": name, "written": written, "markerMode": mode, "observedStateError": true}
			if stage == "fault_returned" {
				raw := readDiskRecord(t, root)
				if len(raw) > 0 {
					r, err := decode(raw)
					if err != nil {
						t.Fatal(err)
					}
					out["diskClean"] = r.Clean
				}
			}
			if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
				t.Fatal(err)
			}
			var b [1]byte
			_, _ = os.Stdin.Read(b[:])
			t.Fatal("parent must SIGKILL")
		}
		return nil
	}
	var ops *faultLatchIO
	if mode != "" {
		writes, syncs, closes := 0, 0, 0
		ops = &faultLatchIO{open: func(p string) (faultFile, error) {
			if mode == "open" {
				return nil, injectedMarkerFault
			}
			fd, err := syscall.Open(p, syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
			if err != nil {
				return nil, err
			}
			return &markerFileFault{File: os.NewFile(uintptr(fd), "public-process-marker"), mode: mode, writes: &writes, syncs: &syncs, closes: &closes}, nil
		}, syncDir: func(p string) error {
			err := syncDirectory(p)
			if mode == "directory_sync" {
				return errors.Join(err, injectedMarkerFault)
			}
			return err
		}}
	}
	if kind == faultBoot {
		g, pending, err := prepareDirectories(root, network(), nil)
		if err != nil {
			t.Fatal(err)
		}
		db, err := storage.Open(g.kv)
		if err != nil {
			t.Fatal(err)
		}
		f := &terminalDB{storeIO: db, kind: kind, written: written}
		s, err := startFaultObserved(f, g, pending, network(), nil, ops, wait)
		if s != nil || !errors.Is(err, injectedStateFault) {
			t.Fatal("boot failure hidden", err)
		}
		db.Close()
		g.release()
	} else {
		s, err := Open(root, network())
		if err != nil {
			t.Fatal(err)
		}
		s.core.db = &terminalDB{storeIO: s.core.db, kind: kind, written: written}
		s.core.faultIO = ops
		s.core.faultObserver = wait
		if kind == faultClean {
			err = s.Close()
		} else {
			err = s.HaltKnownHistory()
			s.Close()
		}
		if !errors.Is(err, injectedStateFault) {
			t.Fatal("state error hidden", err)
		}
	}
	wait("fault_returned")
	t.Fatal("unknown process cut")
}
