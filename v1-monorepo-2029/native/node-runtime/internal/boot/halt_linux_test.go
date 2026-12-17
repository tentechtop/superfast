//go:build linux

package boot

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"

	storage "superfast.local/node-storage"
)

func TestHaltDurableOneWayAndCopiesStop(t *testing.T) {
	p := path(t)
	s := open(t, p)
	copySession := *s
	want := s.core.current
	before := snapshot(t, s)
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := copySession.HaltKnownHistory(); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if v, err := s.Snapshot(); !errors.Is(err, ErrHalted) || v != (Status{}) {
		t.Fatal("halted snapshot exposed", v, err)
	}
	if _, _, err := copySession.LoadReplayPoint(); !errors.Is(err, ErrHalted) {
		t.Fatal("halted checkpoint read exposed", err)
	}
	if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrHalted) {
		t.Fatal("halted write accepted", err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	db, err := storage.Open(filepath.Join(p, "infra-kv-v1"))
	if err != nil {
		t.Fatal(err)
	}
	raw, err := db.Get([]byte(haltKey))
	if err != nil || !bytes.Equal(raw, encode(want)) {
		t.Fatal("HALT did not preserve observing boot context", err)
	}
	got, err := decode(raw)
	if err != nil || got != want || got.Clean {
		t.Fatal("halt record encoding changed", err)
	}
	bootRaw, err := db.Get([]byte(recordKey))
	if err != nil || !bytes.Equal(bootRaw, raw) {
		t.Fatal("Close wrote clean after HALT", err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 3; i++ {
		if next, err := Open(p, network()); !errors.Is(err, ErrHalted) || next != nil {
			t.Fatal("reopen cleared HALT", next, err)
		}
	}
	after := mutate(t, p, func(b []byte) []byte { return b })
	if !bytes.Equal(after, bootRaw) || before.BootSequence != "1" {
		t.Fatal("halted opens advanced boot")
	}
}

func TestHaltAnyPresentValueOrReadErrorRefusesBeforeWrite(t *testing.T) {
	for _, value := range [][]byte{nil, {}, []byte("bad"), encode(record{Network: network(), StorageID: [32]byte{4}, RunID: [32]byte{5}, Boot: 1})} {
		g, _, err := prepareTest(t, path(t))
		if err != nil {
			t.Fatal(err)
		}
		f := &checkpointFault{values: map[string][]byte{haltKey: value}}
		if got, err := start(f, g, true, network()); !errors.Is(err, ErrHalted) || got != nil || f.applies != 0 {
			t.Fatal("present halt value permitted initialization", err)
		}
	}
	g, _, err := prepareTest(t, path(t))
	if err != nil {
		t.Fatal(err)
	}
	f := &haltReadFailure{checkpointFault: checkpointFault{values: map[string][]byte{}}}
	if got, err := start(f, g, true, network()); !errors.Is(err, storage.ErrWriteUnknown) || got != nil || f.applies != 0 {
		t.Fatal("unreadable halt key permitted write", err)
	}
}

type haltReadFailure struct{ checkpointFault }

func (f *haltReadFailure) Get(key []byte) ([]byte, error) {
	if string(key) == haltKey {
		return nil, storage.ErrWriteUnknown
	}
	return f.checkpointFault.Get(key)
}

func TestHaltUnknownWriteNoAcknowledgementNoRetry(t *testing.T) {
	for _, written := range []bool{false, true} {
		name := "not_written"
		if written {
			name = "written_but_error"
		}
		t.Run(name, func(t *testing.T) {
			g, _, err := prepareTest(t, path(t))
			if err != nil {
				t.Fatal(err)
			}
			f := &checkpointFault{values: map[string][]byte{}, failAt: 2, writeThenFail: written}
			s, err := start(f, g, true, network())
			if err != nil {
				t.Fatal(err)
			}
			if err := s.HaltKnownHistory(); !errors.Is(err, ErrUnknown) {
				t.Fatal("unknown HALT acknowledged", err)
			}
			copySession := *s
			if err := copySession.HaltKnownHistory(); !errors.Is(err, ErrUnknown) {
				t.Fatal("HALT failure hidden or retried", err)
			}
			if _, err := s.Snapshot(); !errors.Is(err, ErrUnknown) {
				t.Fatal(err)
			}
			if _, _, err := s.LoadReplayPoint(); !errors.Is(err, ErrUnknown) {
				t.Fatal(err)
			}
			if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) {
				t.Fatal(err)
			}
			if err := s.Close(); !errors.Is(err, ErrUnknown) || f.applies != 2 || f.closes != 1 {
				t.Fatal("retried failed HALT or wrote clean", err)
			}
			if _, found := f.values[haltKey]; found != written {
				t.Fatal("injected persistence outcome changed")
			}
			if written {
				reopened := &checkpointFault{values: f.values}
				if err := checkHalt(reopened); !errors.Is(err, ErrHalted) || reopened.applies != 0 {
					t.Fatal("surviving unacknowledged HALT ignored", err)
				}
			}
			// The separately guarded terminal latch now preserves an observed
			// failure even when this KV write did not survive. Failing marker
			// storage remains a separately tested, explicitly uncovered case.
		})
	}
}

// Invoked only by this batch's real Linux process consumer. The JSON line is
// an external observation after a genuine Pebble sync, not a production flag.
func TestHaltProcessHelper(t *testing.T) {
	p := os.Getenv("SUPERFAST_PUBLIC_TEST_HALT_ROOT")
	if p == "" {
		t.Skip("process helper")
	}
	s, err := Open(p, network())
	if err != nil {
		t.Fatal(err)
	}
	status, err := s.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if err := s.HaltKnownHistory(); err != nil {
		t.Fatal(err)
	}
	if err := json.NewEncoder(os.Stdout).Encode(map[string]any{"event": "halt_durable_ack", "storage": status}); err != nil {
		t.Fatal(err)
	}
	var b [1]byte
	_, _ = os.Stdin.Read(b[:]) // Wait for the parent's actual SIGKILL.
	t.Fatal("process consumer must terminate this helper")
}
