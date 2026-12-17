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
	"path/filepath"
	"testing"

	storage "superfast.local/node-storage"
	"superfast.local/node/internal/protocol/durablelog"
)

func enableReplay(t *testing.T, s *Session) *replayWrites {
	t.Helper()
	w, err := loadReplayWrites(s.core.guard, s.core.db, s.core.current, false, true, nil)
	if err != nil {
		t.Fatal(err)
	}
	s.core.writes = w
	return w
}
func rewriteAnchor(t *testing.T, root string, change func([]byte) []byte) {
	t.Helper()
	p := filepath.Join(root, replayAnchorName)
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, change(b), 0600); err != nil {
		t.Fatal(err)
	}
}
func resealAnchor(b []byte) []byte { sum := sha256.Sum256(b[:578]); copy(b[578:], sum[:]); return b }
func replaceReplayLog(t *testing.T, root, kind string) {
	t.Helper()
	p := filepath.Join(root, replayWritesName)
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if kind == "header" {
		b[10] ^= 1
		if err := os.WriteFile(p, b, 0600); err != nil {
			t.Fatal(err)
		}
		return
	}
	if err := os.Rename(p, p+".original"); err != nil {
		t.Fatal(err)
	}
	if kind == "missing" {
		return
	}
	if kind == "empty" {
		b = b[:138]
	}
	if err := os.WriteFile(p, b, 0600); err != nil {
		t.Fatal(err)
	}
}

func TestReplayAnchorIndependentCodec(t *testing.T) {
	b, err := os.ReadFile("testdata/replay-anchor-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Absent, Present string
		Invalid         []struct{ Name, Hex string }
	}
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{f.Absent, f.Present} {
		b, err := hex.DecodeString(s)
		if err != nil {
			t.Fatal(err)
		}
		a, err := decodeReplayAnchor(b)
		if err != nil || !bytes.Equal(b, encodeReplayAnchor(a)) {
			t.Fatal("independent bytes", err)
		}
	}
	for _, c := range f.Invalid {
		t.Run(c.Name, func(t *testing.T) {
			b, _ := hex.DecodeString(c.Hex)
			if _, err := decodeReplayAnchor(b); !errors.Is(err, ErrReplayAnchor) {
				t.Fatal("accepted", err)
			}
		})
	}
}

func TestReplayAnchorLazyBaselineAndEmptyResume(t *testing.T) {
	for _, exists := range []bool{false, true} {
		t.Run(map[bool]string{false: "absent", true: "present"}[exists], func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			for _, name := range []string{replayAnchorName, replayWritesName} {
				if _, err := os.Lstat(filepath.Join(root, name)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("eager enable", err)
				}
			}
			before := ReplayPoint{}
			if exists {
				before = point()
				if err := s.core.db.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(before)}}); err != nil {
					t.Fatal(err)
				}
				if err := s.CommitReplayPoint(before, true, before); err != nil {
					t.Fatal(err)
				}
				if _, err := os.Lstat(filepath.Join(root, replayAnchorName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("noop enabled")
				}
			}
			w := enableReplay(t, s)
			if w.anchor.value.exists != exists || w.anchor.value.baseline != before || w.count != 0 {
				t.Fatal("baseline not actual")
			}
			original := encodeReplayAnchor(w.anchor.value)
			if err := s.Abort(); err != nil {
				t.Fatal(err)
			}
			s = open(t, root)
			if !bytes.Equal(encodeReplayAnchor(s.core.writes.anchor.value), original) {
				t.Fatal("anchor changed on resume")
			}
			next := point()
			if exists {
				next.Revision++
				next.FileBytes += 542
				next.FileHash[0]++
			}
			if err := s.CommitReplayPoint(before, exists, next); err != nil {
				t.Fatal(err)
			}
			if err := s.Close(); err != nil {
				t.Fatal(err)
			}
			s = open(t, root)
			s.Close()
		})
	}
}

func TestReplayAnchorRejectsUnownedAndMismatchedImagesBeforeBoot(t *testing.T) {
	kinds := []string{"missing", "copy", "empty", "header", "partial_anchor", "checksum", "version", "network", "storage", "root_inode", "log_inode", "baseline", "anchor_mode", "log_mode", "anchor_copy", "anchor_symlink", "log_hardlink", "unanchored_empty", "unanchored_nonempty"}
	for _, kind := range kinds {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			if kind == "unanchored_empty" || kind == "unanchored_nonempty" {
				raw := replayHeader(s.core.guard.first)
				var id [32]byte
				copy(id[:], raw[106:])
				n := network()
				l, err := durablelog.Open(root, replayWritesName, durablelog.Header{NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash, JournalID: id}, durablelog.DefaultLimits())
				if err != nil {
					t.Fatal(err)
				}
				if kind == "unanchored_nonempty" {
					if _, err := l.Append(encodeReplayWrite(replayWrite{run: s.core.current, after: point()})); err != nil {
						t.Fatal(err)
					}
				}
				l.Close()
			} else {
				enableReplay(t, s)
			}
			s.Abort()
			before := mutate(t, root, func(b []byte) []byte { return b })
			switch kind {
			case "missing", "copy", "empty", "header":
				replaceReplayLog(t, root, kind)
			case "anchor_mode":
				os.Chmod(filepath.Join(root, replayAnchorName), 0644)
			case "log_mode":
				os.Chmod(filepath.Join(root, replayWritesName), 0644)
			case "anchor_copy", "anchor_symlink":
				// At startup an identical replacement anchor is accepted: the anchor's
				// own inode is not recursively anchored. A symlink is always rejected.
				p := filepath.Join(root, replayAnchorName)
				os.Rename(p, p+".original")
				if kind == "anchor_symlink" {
					os.Symlink(p+".original", p)
				} else {
					b, _ := os.ReadFile(p + ".original")
					os.WriteFile(p, b, 0600)
				}
			case "log_hardlink":
				os.Link(filepath.Join(root, replayWritesName), filepath.Join(root, "log-link"))
			case "unanchored_empty", "unanchored_nonempty":
			default:
				rewriteAnchor(t, root, func(b []byte) []byte {
					switch kind {
					case "partial_anchor":
						return b[:609]
					case "checksum":
						b[609] ^= 1
						return b
					case "version":
						b[8] = 2
					case "network", "storage":
						a, _ := decodeReplayAnchor(b)
						if kind == "network" {
							a.first.Network.NetworkID[0] ^= 1
						} else {
							a.first.StorageID[0] ^= 1
						}
						return encodeReplayAnchor(a)
					case "root_inode":
						binary.LittleEndian.PutUint64(b[229:237], binary.LittleEndian.Uint64(b[229:237])+1)
					case "log_inode":
						binary.LittleEndian.PutUint64(b[245:253], binary.LittleEndian.Uint64(b[245:253])+1)
					case "baseline":
						b[391] = 1
						copy(b[392:578], encodeReplay(point()))
					}
					return resealAnchor(b)
				})
			}
			if kind == "anchor_copy" {
				s = open(t, root)
				s.Abort()
				return
			}
			for i := 0; i < 2; i++ {
				got, err := Open(root, network())
				if got != nil || err == nil {
					t.Fatal("bad image started", err)
				}
			}
			after := mutate(t, root, func(b []byte) []byte { return b })
			if !bytes.Equal(before, after) {
				t.Fatal("refusal wrote boot")
			}
			if kind == "missing" {
				if _, err := os.Lstat(filepath.Join(root, replayWritesName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("missing log recreated", err)
				}
			}
			if kind == "unanchored_empty" || kind == "unanchored_nonempty" {
				if _, err := os.Lstat(filepath.Join(root, replayAnchorName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("legacy adopted")
				}
			}
		})
	}
}

func TestReplayAnchorEnableFailureNoFalseAck(t *testing.T) {
	for _, stage := range []string{"replay_before_enable", "replay_log_header", "replay_anchor_opened", "replay_anchor_written", "replay_anchor_synced"} {
		t.Run(stage, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			f := &replayDBFault{storeIO: s.core.db}
			s.core.db = f
			s.core.replayObserver = func(at string) error {
				if at == stage {
					return initializationCut
				}
				return nil
			}
			if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) || f.writes != 0 {
				t.Fatal("enable failure acknowledged/wrote", err, f.writes)
			}
			copySession := *s
			if _, _, err := copySession.LoadReplayPoint(); !errors.Is(err, ErrUnknown) {
				t.Fatal("copy escaped", err)
			}
			s.Close()
			r, err := decode(mutate(t, root, func(b []byte) []byte { return b }))
			if err != nil || r.Clean {
				t.Fatal("failure marked clean")
			}
			p := filepath.Join(root, replayWritesName)
			if b, err := os.ReadFile(p); err == nil && len(b) != 138 {
				t.Fatal("intent before enable ACK")
			}
			got, err := Open(root, network())
			resume := stage == "replay_before_enable" || stage == "replay_anchor_written" || stage == "replay_anchor_synced"
			if resume {
				if err != nil {
					t.Fatal("complete unacknowledged image refused", err)
				}
				got.Abort()
			} else if got != nil || err == nil {
				t.Fatal("partial image accepted")
			}
		})
	}
}

func TestReplayAnchorRuntimeChecksAndSharedPoison(t *testing.T) {
	for _, stage := range []string{"replay_before_intent", "replay_intent_ack", "replay_db_ack"} {
		for _, kind := range []string{"missing", "copy", "header", "anchor_copy"} {
			t.Run(stage+"/"+kind, func(t *testing.T) {
				root := path(t)
				s := open(t, root)
				enableReplay(t, s)
				f := &replayDBFault{storeIO: s.core.db}
				s.core.db = f
				s.core.replayObserver = func(at string) error {
					if at == stage {
						if kind == "anchor_copy" {
							p := filepath.Join(root, replayAnchorName)
							b, _ := os.ReadFile(p)
							if err := os.Rename(p, p+".original"); err != nil {
								return err
							}
							return os.WriteFile(p, b, 0600)
						}
						replaceReplayLog(t, root, kind)
					}
					return nil
				}
				if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) {
					t.Fatal("bad binding ACK", err)
				}
				want := 0
				if stage == "replay_db_ack" {
					want = 1
				}
				if f.writes != want {
					t.Fatal("checkpoint crossed invalid binding", f.writes)
				}
				copySession := *s
				if err := copySession.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrUnknown) {
					t.Fatal("copy retried", err)
				}
				s.Close()
				r, _ := decode(mutate(t, root, func(b []byte) []byte { return b }))
				if r.Clean {
					t.Fatal("bad binding clean")
				}
			})
		}
	}
}

func TestReplayAnchorBaselineChainCloseAndHalt(t *testing.T) {
	for _, kind := range []string{"empty_target_mismatch", "first_before_mismatch", "clean_guard", "post_log_close", "halt_priority", "pending_init"} {
		t.Run(kind, func(t *testing.T) {
			root := path(t)
			s := open(t, root)
			w := enableReplay(t, s)
			switch kind {
			case "empty_target_mismatch":
				s.core.db.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(point())}})
			case "first_before_mismatch":
				before := point()
				next := before
				next.Revision++
				next.FileBytes += 542
				if _, err := w.log.Append(encodeReplayWrite(replayWrite{run: s.core.current, exists: true, before: before, after: next})); err != nil {
					t.Fatal(err)
				}
				s.core.db.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(next)}})
			case "clean_guard":
				replaceReplayLog(t, root, "missing")
				if err := s.Close(); err == nil {
					t.Fatal("clean succeeded")
				}
			case "post_log_close":
				w.log = &anchorCloseMutation{replayIntentLog: w.log, change: func() { replaceReplayLog(t, root, "missing") }}
				if err := s.Close(); err == nil {
					t.Fatal("post-close invalid binding clean")
				}
			case "halt_priority":
				if err := s.HaltKnownHistory(); err != nil {
					t.Fatal(err)
				}
				replaceReplayLog(t, root, "missing")
			case "pending_init":
				if err := os.Rename(filepath.Join(root, completionName), filepath.Join(root, completionName+".original")); err != nil {
					t.Fatal(err)
				}
			}
			s.Abort()
			got, err := Open(root, network())
			if got != nil || err == nil {
				t.Fatal("hazard accepted")
			}
			if kind == "halt_priority" && !errors.Is(err, ErrHalted) {
				t.Fatal("anchor bypassed HALT", err)
			}
			if kind == "clean_guard" || kind == "post_log_close" {
				r, _ := decode(mutate(t, root, func(b []byte) []byte { return b }))
				if r.Clean {
					t.Fatal("clean flag written")
				}
			}
		})
	}
}

type anchorCloseMutation struct {
	replayIntentLog
	change func()
}

func (l *anchorCloseMutation) Close() error { err := l.replayIntentLog.Close(); l.change(); return err }

func TestReplayAnchorRecheckImmediatelyBeforeBoot(t *testing.T) {
	root := path(t)
	s := open(t, root)
	enableReplay(t, s)
	s.Close()
	before := mutate(t, root, func(b []byte) []byte { return b })
	got, err := openObserved(root, network(), func(stage string) error {
		if stage == "boot_before_write" {
			replaceReplayLog(t, root, "copy")
		}
		return nil
	})
	if got != nil || !errors.Is(err, ErrReplayAnchor) {
		t.Fatal("boot used stale binding", err)
	}
	after := mutate(t, root, func(b []byte) []byte { return b })
	if !bytes.Equal(before, after) {
		t.Fatal("boot wrote before recheck")
	}
}
