//go:build linux

package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"sync"
	"testing"

	storage "superfast.local/node-storage"
)

func network() Network {
	return Network{NetworkID: [32]byte{1}, ChainIDLE: [32]byte{2}, GenesisHash: [32]byte{3}}
}
func path(t *testing.T) string { t.Helper(); return filepath.Join(t.TempDir(), "node") }
func prepareTest(t *testing.T, p string) (directoryGuard, bool, error) {
	t.Helper()
	g, pending, err := prepareDirectories(p, network(), nil)
	if err == nil {
		t.Cleanup(func() { _ = g.release() })
	}
	return g, pending, err
}
func open(t *testing.T, p string) *Session {
	t.Helper()
	s, err := Open(p, network())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Abort() })
	return s
}
func snapshot(t *testing.T, s *Session) Status {
	t.Helper()
	v, err := s.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	return v
}
func mutate(t *testing.T, p string, f func([]byte) []byte) []byte {
	t.Helper()
	db, err := storage.Open(filepath.Join(p, "infra-kv-v1"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	raw, err := db.Get([]byte(recordKey))
	if err != nil {
		t.Fatal(err)
	}
	next := f(raw)
	m := storage.Mutation{Key: []byte(recordKey), Value: next}
	if next == nil {
		m.Delete = true
	}
	if err := db.Apply([]storage.Mutation{m}); err != nil {
		t.Fatal(err)
	}
	return next
}

func TestIndependentRecordVectorAndStrictRejections(t *testing.T) {
	raw, err := os.ReadFile("../../testdata/boot-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Hex, BootSequence, StorageID, RunID string
		Length                              int
		Clean                               bool
	}
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	b, err := hex.DecodeString(fixture.Hex)
	if err != nil || len(b) != fixture.Length {
		t.Fatal("bad independent fixture")
	}
	r, err := decode(b)
	if err != nil || strconv.FormatUint(r.Boot, 10) != fixture.BootSequence || r.Clean != fixture.Clean ||
		hex.EncodeToString(r.StorageID[:]) != fixture.StorageID || hex.EncodeToString(r.RunID[:]) != fixture.RunID {
		t.Fatalf("independent decode: %+v %v", r, err)
	}
	if !bytes.Equal(encode(r), b) {
		t.Fatal("not the independently specified bytes")
	}
	for n := 0; n < len(b); n++ {
		if _, err := decode(b[:n]); !errors.Is(err, ErrMetadata) {
			t.Fatalf("accepted prefix %d", n)
		}
	}
	if _, err := decode(append(append([]byte{}, b...), 0)); !errors.Is(err, ErrMetadata) {
		t.Fatal("accepted trailing byte")
	}
	for _, tc := range []struct {
		name   string
		change func([]byte)
	}{
		{"domain", func(b []byte) { b[0] = 'X' }},
		{"version", func(b []byte) { b[8] = 2 }},
		{"clean_enum", func(b []byte) { b[178] = 2 }},
		{"zero_network", func(b []byte) { clear(b[10:42]) }},
		{"zero_chain", func(b []byte) { clear(b[42:74]) }},
		{"zero_genesis", func(b []byte) { clear(b[74:106]) }},
		{"zero_storage", func(b []byte) { clear(b[106:138]) }},
		{"zero_run", func(b []byte) { clear(b[138:170]) }},
		{"zero_sequence", func(b []byte) { clear(b[170:178]) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			bad := append([]byte{}, b...)
			tc.change(bad)
			// Valid checksum must not bypass format or semantic checks.
			sum := sha256.Sum256(bad[:179])
			copy(bad[179:], sum[:])
			got, err := decode(bad)
			if !errors.Is(err, ErrMetadata) || got != (record{}) {
				t.Fatalf("accepted %s: %+v %v", tc.name, got, err)
			}
		})
	}
	for i := range b {
		bad := append([]byte{}, b...)
		bad[i] ^= 1
		if _, err := decode(bad); !errors.Is(err, ErrMetadata) {
			t.Fatalf("accepted corruption %d", i)
		}
	}
}

func TestNetworkConfigurationStrict(t *testing.T) {
	valid := []string{"01" + string(bytes.Repeat([]byte("00"), 31)), "02" + string(bytes.Repeat([]byte("00"), 31)), "03" + string(bytes.Repeat([]byte("00"), 31))}
	if got, err := ParseNetwork(valid[0], valid[1], valid[2]); err != nil || got != network() {
		t.Fatalf("%+v %v", got, err)
	}
	for _, bad := range []string{"", "01", string(bytes.Repeat([]byte("00"), 32)), string(bytes.Repeat([]byte("AA"), 32)), string(bytes.Repeat([]byte("zz"), 32)), valid[0] + "00"} {
		for i := range valid {
			parts := append([]string{}, valid...)
			parts[i] = bad
			if got, err := ParseNetwork(parts[0], parts[1], parts[2]); !errors.Is(err, ErrConfig) || got != (Network{}) {
				t.Fatal("configuration accepted", parts)
			}
		}
	}
}

func TestDurableBootLifecycleAndExclusiveOwner(t *testing.T) {
	p := path(t)
	s := open(t, p)
	first := snapshot(t, s)
	if first.BootSequence != "1" || first.Recovery != "new" {
		t.Fatal(first)
	}
	if other, err := Open(p, network()); err == nil || other != nil {
		t.Fatal("second owner accepted")
	}
	if snapshot(t, s) != first {
		t.Fatal("failed owner changed current session")
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	if got, err := s.Snapshot(); !errors.Is(err, ErrClosed) || got != (Status{}) {
		t.Fatal("closed session usable")
	}
	s2 := open(t, p)
	second := snapshot(t, s2)
	if second.BootSequence != "2" || second.Recovery != "clean_restart" || second.StorageID != first.StorageID || second.RunID == first.RunID {
		t.Fatal(second)
	}
	if err := s2.Abort(); err != nil {
		t.Fatal(err)
	}
	s3 := open(t, p)
	third := snapshot(t, s3)
	if third.BootSequence != "3" || third.Recovery != "unclean_restart" || third.StorageID != first.StorageID || third.RunID == second.RunID {
		t.Fatal(third)
	}
}

func TestWrongNetworkPreservesEntireRecord(t *testing.T) {
	p := path(t)
	s := open(t, p)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	before := mutate(t, p, func(b []byte) []byte { return b })
	for i := 0; i < 3; i++ {
		n := network()
		switch i {
		case 0:
			n.NetworkID[0]++
		case 1:
			n.ChainIDLE[0]++
		case 2:
			n.GenesisHash[0]++
		}
		if got, err := Open(p, n); !errors.Is(err, ErrNetwork) || got != nil {
			t.Fatal("wrong network accepted", err)
		}
		after := mutate(t, p, func(b []byte) []byte { return b })
		if !bytes.Equal(before, after) {
			t.Fatal("wrong network rewrote metadata")
		}
	}
	if got := snapshot(t, open(t, p)); got.BootSequence != "2" || got.Recovery != "clean_restart" {
		t.Fatal(got)
	}
}

func TestMissingCorruptAndExhaustedRecordsAreNeverReset(t *testing.T) {
	for _, tc := range []struct {
		name  string
		alter func([]byte) []byte
		want  error
	}{
		{"missing", func([]byte) []byte { return nil }, ErrMetadata},
		{"truncated", func(b []byte) []byte { return b[:100] }, ErrMetadata},
		{"checksum", func(b []byte) []byte { b[179] ^= 1; return b }, ErrMetadata},
		{"unsupported", func(b []byte) []byte { b[8] = 2; sum := sha256.Sum256(b[:179]); copy(b[179:], sum[:]); return b }, ErrMetadata},
		{"exhausted", func(b []byte) []byte {
			binary.LittleEndian.PutUint64(b[170:178], math.MaxUint64)
			sum := sha256.Sum256(b[:179])
			copy(b[179:], sum[:])
			return b
		}, ErrExhausted},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := path(t)
			s := open(t, p)
			if err := s.Close(); err != nil {
				t.Fatal(err)
			}
			before := mutate(t, p, tc.alter)
			if got, err := Open(p, network()); !errors.Is(err, tc.want) || got != nil {
				t.Fatalf("%v %v", got, err)
			}
			db, err := storage.Open(filepath.Join(p, "infra-kv-v1"))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			after, err := db.Get([]byte(recordKey))
			if before == nil {
				if !errors.Is(err, storage.ErrNotFound) {
					t.Fatal("missing record regenerated")
				}
			} else if err != nil || !bytes.Equal(before, after) {
				t.Fatal("bad record modified")
			}
		})
	}
}

func TestPrivatePathsAndPreinitializationInterruption(t *testing.T) {
	for _, tc := range []string{"relative", "root_symlink", "kv_symlink", "root_permissions", "kv_permissions", "interrupted_before_record"} {
		t.Run(tc, func(t *testing.T) {
			p := path(t)
			want := ErrPath
			switch tc {
			case "relative":
				p = "relative"
			case "root_symlink":
				target := path(t)
				if err := os.Mkdir(target, 0700); err != nil {
					t.Fatal(err)
				}
				if err := os.Symlink(target, p); err != nil {
					t.Fatal(err)
				}
			case "root_permissions":
				if err := os.Mkdir(p, 0755); err != nil {
					t.Fatal(err)
				}
			default:
				want = ErrIdentity // Existing roots without new identity cannot migrate implicitly.
				if err := os.Mkdir(p, 0700); err != nil {
					t.Fatal(err)
				}
				kv := filepath.Join(p, "infra-kv-v1")
				if tc == "kv_symlink" {
					target := path(t)
					if err := os.Mkdir(target, 0700); err != nil {
						t.Fatal(err)
					}
					if err := os.Symlink(target, kv); err != nil {
						t.Fatal(err)
					}
				} else {
					mode := os.FileMode(0700)
					if tc == "kv_permissions" {
						mode = 0755
					}
					if err := os.Mkdir(kv, mode); err != nil {
						t.Fatal(err)
					}
				}
			}
			if got, err := Open(p, network()); !errors.Is(err, want) || got != nil {
				t.Fatalf("accepted %s: %v %v", tc, got, err)
			}
		})
	}
}

func TestSessionCopiesShareConcurrentCloseAndSnapshots(t *testing.T) {
	p := path(t)
	s := open(t, p)
	copySession := *s
	first := snapshot(t, s)
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 20; j++ {
				got, err := copySession.Snapshot()
				if err != nil && !errors.Is(err, ErrClosed) {
					t.Error(err)
				}
				if err == nil && got != first {
					t.Error("torn snapshot")
				}
			}
		}()
	}
	wg.Add(1)
	go func() {
		defer wg.Done()
		if err := copySession.Close(); err != nil {
			t.Error(err)
		}
	}()
	wg.Wait()
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	if got := snapshot(t, open(t, p)); got.BootSequence != "2" || got.Recovery != "clean_restart" {
		t.Fatal(got)
	}
}

type faultStore struct {
	value         []byte
	applies       int
	closes        int
	failAt        int
	writeThenFail bool
}

func (f *faultStore) Get(key []byte) ([]byte, error) {
	if string(key) != recordKey || f.value == nil {
		return nil, storage.ErrNotFound
	}
	return append([]byte{}, f.value...), nil
}
func (f *faultStore) Apply(ms []storage.Mutation) error {
	f.applies++
	if f.applies == f.failAt {
		if f.writeThenFail {
			f.value = append([]byte{}, ms[0].Value...)
		}
		return storage.ErrWriteUnknown
	}
	f.value = append([]byte{}, ms[0].Value...)
	return nil
}
func (f *faultStore) Close() error { f.closes++; return nil }

func TestUnknownWriteDoesNotPublishOrRetry(t *testing.T) {
	for _, written := range []bool{false, true} {
		p := path(t)
		g, _, err := prepareTest(t, p)
		if err != nil {
			t.Fatal(err)
		}
		f := &faultStore{failAt: 1, writeThenFail: written}
		if s, err := start(f, g, true, network()); !errors.Is(err, ErrUnknown) || s != nil {
			t.Fatalf("startup acknowledged unknown %v %v", s, err)
		}
		if f.applies != 1 {
			t.Fatal("startup retried")
		}
		// A reported boot fault now permanently latches this root. Exercise
		// the independent clean-write case on another correctly owned root.
		g, _, err = prepareTest(t, path(t))
		if err != nil {
			t.Fatal(err)
		}
		f = &faultStore{failAt: 2, writeThenFail: written}
		s, err := start(f, g, true, network())
		if err != nil {
			t.Fatal(err)
		}
		if err := s.Close(); !errors.Is(err, ErrUnknown) {
			t.Fatal(err)
		}
		copySession := *s
		if err := copySession.Close(); !errors.Is(err, ErrUnknown) {
			t.Fatal("lost close error", err)
		}
		if err := s.Abort(); !errors.Is(err, ErrUnknown) {
			t.Fatal("abort hid close error", err)
		}
		if f.applies != 2 || f.closes != 1 {
			t.Fatalf("retried unknown write or close %+v", f)
		}
		if got, err := s.Snapshot(); !errors.Is(err, ErrClosed) || !reflect.DeepEqual(got, Status{}) {
			t.Fatal("published closed/unknown snapshot")
		}
	}
}

func TestDirectoryDriftRefusesCleanMarker(t *testing.T) {
	p := path(t)
	s := open(t, p)
	if err := os.Chmod(p, 0755); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); !errors.Is(err, ErrPath) {
		t.Fatal(err)
	}
	if err := os.Chmod(p, 0700); err != nil {
		t.Fatal(err)
	}
	if got := snapshot(t, open(t, p)); got.Recovery != "unclean_restart" {
		t.Fatal(got)
	}
}
