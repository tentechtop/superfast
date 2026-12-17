//go:build linux

package boot

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"superfast.local/node/internal/protocol/durablelog"
	"sync"
	"testing"
)

func enrollmentSetup(t *testing.T) (string, *Session, EnrollmentBinding) {
	t.Helper()
	root := path(t)
	s := open(t, root)
	return root, s, EnrollmentBinding{Namespace: [32]byte{8}, BootstrapID: [32]byte{9}, JournalID: [32]byte{10}}
}
func materializeEnrollment(t *testing.T, s *Session, b EnrollmentBinding) {
	t.Helper()
	n := network()
	l, err := durablelog.Open(filepath.Join(s.core.guard.root, enrollmentJournalDir), enrollmentJournalName, durablelog.Header{NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash, JournalID: b.JournalID}, durablelog.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	l.Close()
}
func TestEnrollmentIndependentCodec(t *testing.T) {
	b, err := os.ReadFile("testdata/enrollment-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Intent, Image, Fault string
		Invalid              []struct {
			Name, Hex string
			Image     bool
		}
	}
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	raw, _ := hex.DecodeString(f.Intent)
	e, err := decodeEnrollment(raw)
	if err != nil || !bytes.Equal(raw, encodeEnrollment(e)) {
		t.Fatal(err)
	}
	raw, _ = hex.DecodeString(f.Image)
	im, err := decodeEnrollmentImage(raw)
	if err != nil || !bytes.Equal(raw, encodeEnrollmentImage(im)) {
		t.Fatal(err)
	}
	raw, _ = hex.DecodeString(f.Fault)
	fr, err := decodeFault(raw)
	if err != nil || fr.kind != faultEnrollment || !bytes.Equal(raw, encodeFault(fr)) {
		t.Fatal(err)
	}
	for _, v := range f.Invalid {
		t.Run(v.Name, func(t *testing.T) {
			b, _ := hex.DecodeString(v.Hex)
			var err error
			if v.Image {
				_, err = decodeEnrollmentImage(b)
			} else {
				_, err = decodeEnrollment(b)
			}
			if err == nil {
				t.Fatal("accepted")
			}
		})
	}
}
func TestEnrollmentResumeOnlySealedImageAndOwnedCAS(t *testing.T) {
	root, s, b := enrollmentSetup(t)
	h, err := s.BeginDevelopmentEnrollment(root, b, true)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); !errors.Is(err, ErrEnrollmentBusy) {
		t.Fatal("released owned enrollment", err)
	}
	if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, ErrEnrollmentBusy) {
		t.Fatal("external point accepted", err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if h, err := s.BeginDevelopmentEnrollment(root, b, true); h != nil || !errors.Is(err, ErrEnrollmentBusy) {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	materializeEnrollment(t, s, b)
	if err := h.Seal(); err != nil {
		t.Fatal(err)
	}
	h.Close()
	s.Abort()
	s = open(t, root)
	h, err = s.BeginDevelopmentEnrollment(root, b, false)
	if err != nil || !h.Resumed() {
		t.Fatal("same sealed enrollment not resumed", err)
	}
	p := point()
	p.JournalID = b.JournalID
	p.BootstrapID = b.BootstrapID
	p.FileBytes = h.intent.size
	p.FileHash = h.intent.hash
	bad := p
	bad.StateID = [32]byte{}
	if err := h.Commit(bad); !errors.Is(err, ErrReplayPoint) {
		t.Fatal("invalid point bypassed existing codec guard", err)
	}
	if _, exists, err := s.LoadReplayPoint(); err != nil || exists {
		t.Fatal("invalid point wrote state", err)
	}
	if err := h.Commit(p); err != nil {
		t.Fatal(err)
	}
	if err := h.Commit(p); !errors.Is(err, ErrEnrollmentBusy) {
		t.Fatal("duplicate handle committed", err)
	}
	h.Close()
	s.Close()
	s = open(t, root)
	if _, found, err := s.LoadReplayPoint(); err != nil || !found {
		t.Fatal(err)
	}
}
func TestEnrollmentIncompleteConfigAndHistoryRefusals(t *testing.T) {
	for _, mode := range []string{"no_intent_late", "intent_only", "header_only", "config", "root", "namespace", "journal", "missing", "truncated", "rewrite", "replace", "partial_intent", "partial_image", "fault", "halt"} {
		t.Run(mode, func(t *testing.T) {
			root, s, b := enrollmentSetup(t)
			if mode == "no_intent_late" {
				s.Close()
				s = open(t, root)
				h, err := s.BeginDevelopmentEnrollment(root, b, true)
				if h != nil || !errors.Is(err, ErrEnrollmentRequired) {
					t.Fatal(err)
				}
				return
			}
			h, err := s.BeginDevelopmentEnrollment(root, b, true)
			if err != nil {
				t.Fatal(err)
			}
			if mode != "intent_only" {
				materializeEnrollment(t, s, b)
				if mode != "header_only" {
					if err := h.Seal(); err != nil {
						t.Fatal(err)
					}
				}
			}
			h.Close()
			if mode == "fault" {
				s.ReportDevelopmentFailure(injectedStateFault)
			}
			if mode == "halt" {
				s.HaltKnownHistory()
			}
			s.Abort()
			if mode == "fault" || mode == "halt" {
				got, err := Open(root, network())
				if got != nil || err == nil {
					t.Fatal("terminal bypass")
				}
				return
			}
			p := filepath.Join(root, enrollmentJournalDir, enrollmentJournalName)
			switch mode {
			case "config":
				b.BootstrapID[0]++
			case "namespace":
				b.Namespace[0]++
			case "journal":
				b.JournalID[0]++
			case "root":
				root = filepath.Join(root, "wrong")
			case "missing":
				os.Rename(p, p+".original")
			case "truncated":
				os.Truncate(p, 137)
			case "rewrite":
				raw, _ := os.ReadFile(p)
				raw[10] ^= 1
				os.WriteFile(p, raw, 0600)
			case "replace":
				raw, _ := os.ReadFile(p)
				os.Rename(p, p+".original")
				os.WriteFile(p, raw, 0600)
			case "partial_intent":
				os.Truncate(filepath.Join(root, enrollmentIntentName), 421)
			case "partial_image":
				os.Truncate(filepath.Join(root, enrollmentImageName), 495)
			}
			actualRoot := root
			if mode == "root" {
				actualRoot = filepath.Dir(root)
			}
			s = open(t, actualRoot)
			got, err := s.BeginDevelopmentEnrollment(root, b, false)
			if got != nil || err == nil {
				t.Fatal("invalid enrollment resumed", mode)
			}
			if mode == "config" || mode == "namespace" || mode == "journal" || mode == "root" {
				if !errors.Is(err, ErrEnrollmentConfig) {
					t.Fatal(err)
				}
				if _, err := s.Snapshot(); err != nil {
					t.Fatal("config poisoned root", err)
				}
			}
		})
	}
}
func TestEnrollmentUnknownIONeverAcknowledges(t *testing.T) {
	for _, phase := range []string{"intent", "image"} {
		for _, mode := range []string{"partial", "sync_after", "close"} {
			t.Run(phase+"/"+mode, func(t *testing.T) {
				root, s, b := enrollmentSetup(t)
				var h *EnrollmentHandle
				var err error
				if phase == "image" {
					h, err = s.BeginDevelopmentEnrollment(root, b, true)
					if err != nil {
						t.Fatal(err)
					}
					materializeEnrollment(t, s, b)
				}
				var counts [4]int
				s.core.enrollmentIO = anchorFaultOps(mode, &counts)
				if phase == "intent" {
					h, err = s.BeginDevelopmentEnrollment(root, b, true)
				} else {
					err = h.Seal()
				}
				if !errors.Is(err, ErrUnknown) || !errors.Is(err, injectedMarkerFault) {
					t.Fatal("IO false ACK", err)
				}
				if h != nil {
					h.Close()
				}
				if err := s.Close(); !errors.Is(err, ErrUnknown) {
					t.Fatal(err)
				}
				assertResourceRefuses(t, root, faultEnrollment)
			})
		}
	}
}
