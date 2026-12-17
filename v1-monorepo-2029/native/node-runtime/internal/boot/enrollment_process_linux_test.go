//go:build linux

package boot

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/internal/protocol/accountjournal"
	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/durablelog"
	"testing"
)

func TestEnrollmentProcessHelper(t *testing.T) {
	root, cut := os.Getenv("SUPERFAST_PUBLIC_TEST_ENROLL_ROOT"), os.Getenv("SUPERFAST_PUBLIC_TEST_ENROLL_CUT")
	if root == "" {
		t.Skip("process helper")
	}
	raw, err := os.ReadFile(os.Getenv("SUPERFAST_PUBLIC_TEST_ENROLL_FIXTURE"))
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Scenarios []struct {
			Config struct {
				Namespace [32]byte
				Given     accountledger.DevelopmentState
			}
			States []struct{ FileHex string }
		}
	}
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	sc := f.Scenarios[0]
	n := sc.Config.Given.Scope.Network
	b, err := Open(root, Network{NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash})
	if err != nil {
		t.Fatal(err)
	}
	base, err := accountjournal.DevelopmentBootstrapID(sc.Config.Namespace, sc.Config.Given)
	if err != nil {
		t.Fatal(err)
	}
	seed, _ := hex.DecodeString(sc.States[1].FileHex)
	var jid [32]byte
	copy(jid[:], seed[106:138])
	binding := EnrollmentBinding{Namespace: sc.Config.Namespace, BootstrapID: base, JournalID: jid}
	if os.Getenv("SUPERFAST_PUBLIC_TEST_ENROLL_SEEDED") == "1" {
		dir := filepath.Join(root, enrollmentJournalDir)
		os.Mkdir(dir, 0700)
		if err := os.WriteFile(filepath.Join(dir, enrollmentJournalName), seed, 0600); err != nil {
			t.Fatal(err)
		}
		file, _ := os.Open(filepath.Join(dir, enrollmentJournalName))
		file.Sync()
		file.Close()
		syncDirectory(dir)
		syncDirectory(root)
	}
	wait := func(stage string) {
		if stage == cut {
			if err := json.NewEncoder(os.Stdout).Encode(map[string]any{"event": "enrollment_cut", "stage": stage}); err != nil {
				t.Fatal(err)
			}
			var b [1]byte
			_, _ = os.Stdin.Read(b[:])
			t.Fatal("parent must SIGKILL")
		}
	}
	b.core.enrollmentObserver = func(stage string) error { wait(stage); return nil }
	ioMode, ioPhase := os.Getenv("SUPERFAST_PUBLIC_TEST_ENROLL_IO"), os.Getenv("SUPERFAST_PUBLIC_TEST_ENROLL_PHASE")
	var counts [4]int
	if ioMode != "" && ioPhase == "intent" {
		b.core.enrollmentIO = anchorFaultOps(ioMode, &counts)
	}
	h, err := b.BeginDevelopmentEnrollment(root, binding, true)
	if ioMode != "" && ioPhase == "intent" {
		if !errors.Is(err, ErrUnknown) {
			t.Fatal("IO false ACK", err)
		}
		wait("io_error")
		t.Fatal("missing IO cut")
	}
	if err != nil {
		t.Fatal(err)
	}
	j, err := signedjournal.OpenDevelopment(filepath.Join(root, enrollmentJournalDir), enrollmentJournalName, sc.Config.Namespace, sc.Config.Given, durablelog.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	wait("enrollment_journal_header")
	v, err := j.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	state, err := accountjournal.DevelopmentBootstrapID(sc.Config.Namespace, accountledger.DevelopmentState{Scope: v.Scope, Parameters: v.Parameters, Accounts: v.Accounts, FeeTotalLE: v.FeeTotalLE})
	if err != nil {
		t.Fatal(err)
	}
	if ioMode != "" && ioPhase == "image" {
		b.core.enrollmentIO = anchorFaultOps(ioMode, &counts)
	}
	err = h.Seal()
	if ioMode != "" && ioPhase == "image" {
		if !errors.Is(err, ErrUnknown) {
			t.Fatal("IO false ACK", err)
		}
		wait("io_error")
		t.Fatal("missing IO cut")
	}
	if err != nil {
		t.Fatal(err)
	}
	if cut == "sealed_halt" {
		b.HaltKnownHistory()
		wait(cut)
	}
	if cut == "sealed_fault" {
		b.ReportDevelopmentFailure(injectedStateFault)
		wait(cut)
	}
	file, err := os.ReadFile(filepath.Join(root, enrollmentJournalDir, enrollmentJournalName))
	if err != nil {
		t.Fatal(err)
	}
	p := ReplayPoint{JournalID: v.JournalID, BootstrapID: base, StateID: state, Revision: v.Revision, FileBytes: uint64(len(file)), FileHash: sha256.Sum256(file)}
	if err := h.Commit(p); err != nil {
		t.Fatal(err)
	}
	h.Close()
	if err := j.Close(); err != nil {
		t.Fatal(err)
	}
	if err := b.Close(); err != nil {
		t.Fatal(err)
	}
	wait("enrollment_clean_completed")
	t.Fatal("unknown process cut")
}
