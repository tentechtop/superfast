//go:build linux

package boot

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"syscall"
	"testing"

	storage "superfast.local/node-storage"
)

var initializationCut = errors.New("PUBLIC_TEST: initialization cut")

func cutInitialization(t *testing.T, root, stage string) {
	t.Helper()
	seen := false
	s, err := openObserved(root, network(), func(at string) error {
		if at == stage {
			seen = true
			return initializationCut
		}
		return nil
	})
	if s != nil || !seen || !errors.Is(err, ErrUnknown) || !errors.Is(err, initializationCut) {
		t.Fatal(stage, s, err)
	}
}

func TestInitializationCutsPreserveIdentityOrRefuse(t *testing.T) {
	for _, tc := range []struct{ stage, mode, sequence string }{
		{"root_created", "refuse", ""}, {"intent_opened", "refuse", ""},
		{"intent_written", "initialization_recovered", "1"}, {"intent_synced", "initialization_recovered", "1"},
		{"kv_created", "initialization_recovered", "1"}, {"boot_before_write", "refuse", ""},
		{"boot_synced", "fault_latched", ""}, {"completion_opened", "refuse", ""},
		{"completion_written", "unclean_restart", "2"}, {"completion_synced", "unclean_restart", "2"},
	} {
		t.Run(tc.stage, func(t *testing.T) {
			root := path(t)
			cutInitialization(t, root, tc.stage)
			before, _ := os.ReadFile(filepath.Join(root, identityName))
			s, err := Open(root, network())
			if tc.mode == "fault_latched" {
				if s != nil || !errors.Is(err, ErrFaultLatched) {
					t.Fatal("observed fault resumed", err)
				}
				return
			}
			if tc.mode == "refuse" {
				if s != nil || !errors.Is(err, ErrIdentity) {
					t.Fatal("uncertain cut recovered", err)
				}
				after, _ := os.ReadFile(filepath.Join(root, identityName))
				if !bytes.Equal(before, after) {
					t.Fatal("refusal rewrote identity")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			defer s.Abort()
			first, err := decodeIdentity(before)
			if err != nil {
				t.Fatal(err)
			}
			v := snapshot(t, s)
			if v.StorageID != hex.EncodeToString(first.StorageID[:]) || v.BootSequence != tc.sequence || v.Recovery != tc.mode {
				t.Fatal(v)
			}
			if tc.sequence == "1" && v.RunID != hex.EncodeToString(first.RunID[:]) {
				t.Fatal("pending recovery regenerated first run")
			}
			seal, err := os.ReadFile(filepath.Join(root, completionName))
			if err != nil || !bytes.Equal(seal, before) {
				t.Fatal("completion changed identity", err)
			}
			bound, err := s.core.db.Get([]byte(identityKey))
			if err != nil || !bytes.Equal(bound, before) {
				t.Fatal("KV identity mismatch", err)
			}
		})
	}
}

func TestInitializationLegacyMissingAndChangedIdentityRefusals(t *testing.T) {
	for _, kind := range []string{"legacy_empty", "legacy_kv", "legacy_halt", "missing_kv", "empty_completed_kv", "missing_intent", "missing_completion", "wrong_completion_id", "wrong_kv_id", "wrong_boot_id", "wrong_network"} {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			if kind == "legacy_empty" || kind == "legacy_kv" || kind == "legacy_halt" {
				if err := os.Mkdir(root, 0700); err != nil {
					t.Fatal(err)
				}
				if kind != "legacy_empty" {
					kv := filepath.Join(root, "infra-kv-v1")
					if err := os.Mkdir(kv, 0700); err != nil {
						t.Fatal(err)
					}
					db, err := storage.Open(kv)
					if err != nil {
						t.Fatal(err)
					}
					key := recordKey
					if kind == "legacy_halt" {
						key = haltKey
					}
					if err := db.Apply([]storage.Mutation{{Key: []byte(key), Value: []byte("legacy-public-data")}}); err != nil {
						t.Fatal(err)
					}
					db.Close()
				}
			} else {
				s := open(t, root)
				s.Close()
				switch kind {
				case "missing_kv", "empty_completed_kv":
					if err := os.Rename(filepath.Join(root, "infra-kv-v1"), filepath.Join(root, "retained-original-kv")); err != nil {
						t.Fatal(err)
					}
					if kind == "empty_completed_kv" {
						if err := os.Mkdir(filepath.Join(root, "infra-kv-v1"), 0700); err != nil {
							t.Fatal(err)
						}
					}
				case "missing_intent", "missing_completion":
					name := identityName
					if kind == "missing_completion" {
						name = completionName
					}
					if err := os.Rename(filepath.Join(root, name), filepath.Join(root, "retained-"+name)); err != nil {
						t.Fatal(err)
					}
				case "wrong_completion_id":
					r, _, err := readIdentity(filepath.Join(root, identityName), false)
					if err != nil {
						t.Fatal(err)
					}
					r.StorageID[0] ^= 1
					if err := os.WriteFile(filepath.Join(root, completionName), encode(r), 0600); err != nil {
						t.Fatal(err)
					}
				case "wrong_kv_id", "wrong_boot_id":
					db, err := storage.Open(filepath.Join(root, "infra-kv-v1"))
					if err != nil {
						t.Fatal(err)
					}
					key := identityKey
					if kind == "wrong_boot_id" {
						key = recordKey
					}
					raw, err := db.Get([]byte(key))
					if err != nil {
						t.Fatal(err)
					}
					r, err := decode(raw)
					if err != nil {
						t.Fatal(err)
					}
					r.StorageID[0] ^= 1
					if err := db.Apply([]storage.Mutation{{Key: []byte(key), Value: encode(r)}}); err != nil {
						t.Fatal(err)
					}
					db.Close()
				}
			}
			n := network()
			want := ErrIdentity
			if kind == "wrong_network" {
				n.NetworkID[0]++
				want = ErrNetwork
			}
			if got, err := Open(root, n); got != nil || !errors.Is(err, want) {
				t.Fatal("changed/legacy identity accepted", err)
			}
			if kind == "missing_kv" {
				if _, err := os.Lstat(filepath.Join(root, "infra-kv-v1")); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("missing initialized KV recreated")
				}
			}
			if kind == "empty_completed_kv" {
				entries, err := os.ReadDir(filepath.Join(root, "infra-kv-v1"))
				if err != nil || len(entries) != 0 {
					t.Fatal("Pebble recreated lost database files", err)
				}
			}
			if kind == "legacy_empty" || kind == "legacy_kv" || kind == "legacy_halt" {
				if _, err := os.Lstat(filepath.Join(root, identityName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("legacy identity manufactured")
				}
			}
		})
	}
}

func TestInitializationIdentityFilesStrictAndGuarded(t *testing.T) {
	for _, name := range []string{identityName, completionName} {
		for _, kind := range []string{"truncated", "extra", "checksum", "permissions", "symlink", "hardlink", "fifo"} {
			t.Run(name+"/"+kind, func(t *testing.T) {
				root := path(t)
				s := open(t, root)
				s.Close()
				p := filepath.Join(root, name)
				b, err := os.ReadFile(p)
				if err != nil {
					t.Fatal(err)
				}
				switch kind {
				case "truncated":
					b = b[:210]
				case "extra":
					b = append(b, 0)
				case "checksum":
					b[179] ^= 1
				case "permissions":
					if err := os.Chmod(p, 0644); err != nil {
						t.Fatal(err)
					}
				case "symlink", "fifo":
					backup := filepath.Join(root, "retained-original")
					if err := os.Rename(p, backup); err != nil {
						t.Fatal(err)
					}
					if kind == "symlink" {
						err = os.Symlink(backup, p)
					} else {
						err = syscall.Mkfifo(p, 0600)
					}
					if err != nil {
						t.Fatal(err)
					}
				case "hardlink":
					if err := os.Link(p, filepath.Join(root, "retained-link")); err != nil {
						t.Fatal(err)
					}
				}
				if kind == "truncated" || kind == "extra" || kind == "checksum" {
					if err := os.WriteFile(p, b, 0600); err != nil {
						t.Fatal(err)
					}
				}
				if next, err := Open(root, network()); next != nil || !errors.Is(err, ErrIdentity) {
					t.Fatal("unsafe identity accepted", err)
				}
			})
		}
	}
	root := path(t)
	s := open(t, root)
	p := filepath.Join(root, identityName)
	raw, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(p, filepath.Join(root, "retained-identity")); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, raw, 0600); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); !errors.Is(err, ErrIdentity) {
		t.Fatal("inode drift allowed clean write", err)
	}
}

func TestInitializationRootLeaseAndCompetingInitializers(t *testing.T) {
	root := path(t)
	var wg sync.WaitGroup
	release := make(chan struct{})
	entered := make(chan struct{})
	result := make(chan error, 1)
	go func() {
		s, err := openObserved(root, network(), func(stage string) error {
			if stage == "intent_synced" {
				close(entered)
				<-release
			}
			return nil
		})
		if err == nil {
			err = s.Close()
		}
		result <- err
	}()
	<-entered
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if s, err := Open(root, network()); s != nil || !errors.Is(err, ErrLocked) {
				t.Error("initializer overlap", err)
			}
		}()
	}
	wg.Wait()
	close(release)
	if err := <-result; err != nil {
		t.Fatal(err)
	}
	s := open(t, root)
	if snapshot(t, s).BootSequence != "2" {
		t.Fatal("competing initializer changed boot")
	}
	if other, err := Open(root, network()); other != nil || !errors.Is(err, ErrLocked) {
		t.Fatal("running lease lost", err)
	}
}

func TestInitializationUnknownAtomicWriteAndHaltNotBypassed(t *testing.T) {
	for _, written := range []bool{false, true} {
		t.Run(fmt.Sprint("unknown_written_", written), func(t *testing.T) {
			root := path(t)
			g, _, err := prepareTest(t, root)
			if err != nil {
				t.Fatal(err)
			}
			f := &checkpointFault{values: map[string][]byte{}, failAt: 1, writeThenFail: written}
			if s, err := start(f, g, true, network()); s != nil || !errors.Is(err, ErrUnknown) || f.applies != 1 {
				t.Fatal("unknown init acknowledged", err)
			}
			if _, err := os.Lstat(filepath.Join(root, completionName)); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("unknown init completed")
			}
			g.release()
			g, pending, err := prepareTest(t, root)
			if err != nil {
				t.Fatal(err)
			}
			reopened := &checkpointFault{values: f.values}
			if s, err := start(reopened, g, pending, network()); s != nil || !errors.Is(err, ErrFaultLatched) || reopened.applies != 0 {
				t.Fatal("observed boot error responsibility forgotten", err)
			}
			// A reported write failure with a surviving latch differs from a
			// normal crash before any error was observed (R03).
		})
	}
	for _, missingSeal := range []bool{false, true} {
		t.Run(fmt.Sprint("halt_missing_seal_", missingSeal), func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			if err := s.HaltKnownHistory(); err != nil {
				t.Fatal(err)
			}
			s.Abort()
			if missingSeal {
				if err := os.Rename(filepath.Join(root, completionName), filepath.Join(root, "retained-completion")); err != nil {
					t.Fatal(err)
				}
			}
			if next, err := Open(root, network()); next != nil || !errors.Is(err, ErrHalted) {
				t.Fatal("initialization bypassed HALT", err)
			}
		})
	}
}

func TestInitializationPendingPartialAndAdvancedImagesRefused(t *testing.T) {
	for _, kind := range []string{"only_boot", "only_identity", "wrong_id", "checkpoint", "advanced_boot"} {
		t.Run(kind, func(t *testing.T) {
			g, _, err := prepareTest(t, path(t))
			if err != nil {
				t.Fatal(err)
			}
			first := encode(g.first)
			values := map[string][]byte{recordKey: first, identityKey: first}
			switch kind {
			case "only_boot":
				delete(values, identityKey)
			case "only_identity":
				delete(values, recordKey)
			case "wrong_id":
				r := g.first
				r.StorageID[0] ^= 1
				values[recordKey] = encode(r)
			case "checkpoint":
				values[replayKey] = encodeReplay(point())
			case "advanced_boot":
				r := g.first
				r.Boot++
				values[recordKey] = encode(r)
			}
			f := &checkpointFault{values: values}
			if s, err := start(f, g, true, network()); s != nil || !errors.Is(err, ErrIdentity) || f.applies != 0 {
				t.Fatal("partial/advanced image overwritten", err)
			}
		})
	}
}

// Public-test helper for real cut points; never selected by a production flag.
func TestInitializationProcessHelper(t *testing.T) {
	root, cut := os.Getenv("SUPERFAST_PUBLIC_TEST_INIT_ROOT"), os.Getenv("SUPERFAST_PUBLIC_TEST_INIT_CUT")
	if root == "" {
		t.Skip("process helper")
	}
	wait := func(stage string) error {
		if stage == cut {
			if err := json.NewEncoder(os.Stdout).Encode(map[string]string{"event": "initialization_cut", "stage": stage}); err != nil {
				t.Fatal(err)
			}
			var b [1]byte
			_, _ = os.Stdin.Read(b[:])
			t.Fatal("parent must SIGKILL cut process")
		}
		return nil
	}
	s, err := openObserved(root, network(), wait)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Abort()
	wait("session_ready")
	t.Fatal("unknown process cut")
}
