//go:build linux

package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"testing"

	storage "superfast.local/node-storage"
)

func point() ReplayPoint {
	return ReplayPoint{JournalID: [32]byte{1}, BootstrapID: [32]byte{2}, StateID: [32]byte{3}, Revision: 1, FileBytes: 680, FileHash: [32]byte{4}}
}
func TestReplayIndependentCheckpointVector(t *testing.T) {
	b, err := os.ReadFile("../../testdata/recovery-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct{ CheckpointHex string }
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	raw, err := hex.DecodeString(f.CheckpointHex)
	if err != nil || len(raw) != 186 {
		t.Fatal("bad fixture")
	}
	p, err := decodeReplay(raw)
	if err != nil || p.Revision != 7 || p.FileBytes != 1234 || p.JournalID[0] != 0x11 || p.FileHash[31] != 0x44 || !bytes.Equal(raw, encodeReplay(p)) {
		t.Fatal(p, err)
	}
	for i := 0; i < len(raw); i++ {
		if got, err := decodeReplay(raw[:i]); !errors.Is(err, ErrReplayPoint) || got != (ReplayPoint{}) {
			t.Fatalf("prefix %d", i)
		}
		bad := append([]byte{}, raw...)
		bad[i] ^= 1
		if _, err := decodeReplay(bad); !errors.Is(err, ErrReplayPoint) {
			t.Fatalf("corruption %d", i)
		}
	}
	if _, err := decodeReplay(append(raw, 0)); !errors.Is(err, ErrReplayPoint) {
		t.Fatal("accepted tail")
	}
	for _, offset := range []int{8, 10, 42, 74, 114, 122} {
		bad := append([]byte{}, raw...)
		if offset == 8 {
			bad[8] = 2
		} else if offset == 114 {
			binary.LittleEndian.PutUint64(bad[114:122], 137)
		} else {
			clear(bad[offset : offset+32])
		}
		sum := sha256.Sum256(bad[:154])
		copy(bad[154:], sum[:])
		if _, err := decodeReplay(bad); !errors.Is(err, ErrReplayPoint) {
			t.Fatal("semantic field", offset)
		}
	}
}

func TestReplayCASAndNoRegression(t *testing.T) {
	p := path(t)
	s := open(t, p)
	first := point()
	if got, found, err := s.LoadReplayPoint(); err != nil || found || got != (ReplayPoint{}) {
		t.Fatal(got, found, err)
	}
	if err := s.CommitReplayPoint(ReplayPoint{}, false, first); err != nil {
		t.Fatal(err)
	}
	if err := s.CommitReplayPoint(ReplayPoint{}, false, first); !errors.Is(err, ErrReplayCAS) {
		t.Fatal(err)
	}
	if err := s.CommitReplayPoint(first, true, first); err != nil {
		t.Fatal(err)
	}
	for _, kind := range []string{"revision", "size", "domain", "same_revision_state", "same_revision_hash", "higher_without_bytes"} {
		t.Run(kind, func(t *testing.T) {
			next := first
			switch kind {
			case "revision":
				next.Revision = 0
			case "size":
				next.FileBytes--
			case "domain":
				next.JournalID[0]++
			case "same_revision_state":
				next.StateID[0]++
			case "same_revision_hash":
				next.FileHash[0]++
			case "higher_without_bytes":
				next.Revision++
			}
			if err := s.CommitReplayPoint(first, true, next); !errors.Is(err, ErrReplayHistory) {
				t.Fatal(err)
			}
			got, found, err := s.LoadReplayPoint()
			if err != nil || !found || got != first {
				t.Fatal("changed on failure")
			}
		})
	}
	next := first
	next.Revision++
	next.FileBytes += 542
	next.FileHash[0]++
	next.StateID[0]++
	if err := s.CommitReplayPoint(first, true, next); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := open(t, p)
	got, found, err := reopened.LoadReplayPoint()
	if err != nil || !found || got != next {
		t.Fatal(got, found, err)
	}
}

type checkpointFault struct {
	values          map[string][]byte
	applies, closes int
	failAt          int
	writeThenFail   bool
}

func (f *checkpointFault) Get(k []byte) ([]byte, error) {
	v, ok := f.values[string(k)]
	if !ok {
		return nil, storage.ErrNotFound
	}
	return append([]byte{}, v...), nil
}
func (f *checkpointFault) Apply(ms []storage.Mutation) error {
	f.applies++
	if f.applies != f.failAt || f.writeThenFail {
		for _, m := range ms {
			f.values[string(m.Key)] = append([]byte{}, m.Value...)
		}
	}
	if f.applies == f.failAt {
		return storage.ErrWriteUnknown
	}
	return nil
}
func (f *checkpointFault) Close() error { f.closes++; return nil }
func TestReplayUnknownWriteStopsReadsAndCleanMarker(t *testing.T) {
	for _, written := range []bool{false, true} {
		g, _, err := prepareTest(t, path(t))
		if err != nil {
			t.Fatal(err)
		}
		f := &checkpointFault{values: map[string][]byte{}, failAt: 2, writeThenFail: written}
		s, err := start(f, g, true, network())
		if err != nil {
			t.Fatal(err)
		}
		if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) {
			t.Fatal(err)
		}
		if v, ok, err := s.LoadReplayPoint(); !errors.Is(err, ErrUnknown) || ok || v != (ReplayPoint{}) {
			t.Fatal("unknown write published")
		}
		if v, err := s.Snapshot(); !errors.Is(err, ErrUnknown) || v != (Status{}) {
			t.Fatal("unknown snapshot published")
		}
		if err := s.Close(); !errors.Is(err, ErrUnknown) {
			t.Fatal(err)
		}
		if f.applies != 2 || f.closes != 1 {
			t.Fatal("retried or wrote clean")
		}
		r, err := decode(f.values[recordKey])
		if err != nil || r.Clean {
			t.Fatal("incorrect clean", r, err)
		}
	}
}
func TestReplayCorruptionPoisonsSession(t *testing.T) {
	g, _, err := prepareTest(t, path(t))
	if err != nil {
		t.Fatal(err)
	}
	f := &checkpointFault{values: map[string][]byte{}}
	s, err := start(f, g, true, network())
	if err != nil {
		t.Fatal(err)
	}
	f.values[replayKey] = []byte("broken")
	if _, _, err := s.LoadReplayPoint(); !errors.Is(err, ErrReplayPoint) {
		t.Fatal(err)
	}
	if _, err := s.Snapshot(); !errors.Is(err, ErrUnknown) {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	if f.applies != 1 {
		t.Fatal("wrote clean after corrupt checkpoint")
	}
}
