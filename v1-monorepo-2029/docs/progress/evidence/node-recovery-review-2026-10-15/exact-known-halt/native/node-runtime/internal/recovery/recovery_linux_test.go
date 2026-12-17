//go:build linux

package recovery

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"

	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/durablelog"
)

type fact struct {
	FileHex                     string
	Given                       accountledger.DevelopmentState
	Revision, StateID, FileHash string
}
type scenario struct {
	ID     string
	Config json.RawMessage
	States []fact
}
type fixture struct {
	PublicTestDataOnly bool
	Scenarios          []scenario
	Fork               struct {
		Config       json.RawMessage
		Files        []string
		ExtendedFile string
	}
	BadSignatureFile string
}

func facts(t *testing.T) fixture {
	t.Helper()
	b, err := os.ReadFile("../../testdata/recovery-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var f fixture
	if err := json.Unmarshal(b, &f); err != nil || !f.PublicTestDataOnly || len(f.Scenarios) != 2 {
		t.Fatal("fixture", err)
	}
	return f
}
func netContext() boot.Network {
	var n boot.Network
	for i := range n.NetworkID {
		n.NetworkID[i] = 0x11
		n.ChainIDLE[i] = 0x22
		n.GenesisHash[i] = 0x33
	}
	return n
}
func decodeConfig(t *testing.T, b []byte) File {
	t.Helper()
	f, err := Decode(b, netContext())
	if err != nil {
		t.Fatal(err)
	}
	return f
}
func seed(t *testing.T, root, content string) {
	t.Helper()
	dir := filepath.Join(root, JournalDirectory)
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	b, err := hex.DecodeString(content)
	if err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, JournalName)
	if err := os.WriteFile(p, b, 0600); err != nil {
		t.Fatal(err)
	}
	f, err := os.OpenFile(p, os.O_RDWR, 0)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Sync(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
}
func bootOpen(t *testing.T, root string) *boot.Session {
	t.Helper()
	s, err := boot.Open(root, netContext())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Abort() })
	return s
}
func recoverOpen(t *testing.T, root string, c File, enroll bool, s *boot.Session) *Session {
	t.Helper()
	r, err := Open(root, c, enroll, s)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { r.Close() })
	return r
}
func assertState(t *testing.T, r *Session, want fact, mode string) {
	t.Helper()
	v, status, err := r.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	got := accountledger.DevelopmentState{Scope: v.Scope, Parameters: v.Parameters, Accounts: v.Accounts, FeeTotalLE: v.FeeTotalLE}
	if !reflect.DeepEqual(got, want.Given) || strconv.FormatUint(v.Revision, 10) != want.Revision {
		t.Fatalf("complete replay state differs: %+v", v)
	}
	if status.Recovery != mode || status.LocalStateID != want.StateID || status.FileHash != want.FileHash || status.Revision != want.Revision || !status.LocalDurable || status.Finalized || status.ProductionAccepted || status.FundsAuthorized || v.Finalized || v.ProductionAccepted || v.FundsAuthorized || v.Trust != "unverified_development_state" {
		t.Fatalf("authority/status mismatch %+v", status)
	}
	if len(v.Accounts) > 0 {
		v.Accounts[0].BalanceLE[0] ^= 1
		v2, _, err := r.Snapshot()
		if err != nil || !reflect.DeepEqual(v2.Accounts, want.Given.Accounts) {
			t.Fatal("state alias")
		}
	}
}

func TestRecoveryCompletePublicStatesAndRestart(t *testing.T) {
	for _, sc := range facts(t).Scenarios {
		t.Run(sc.ID, func(t *testing.T) {
			root := filepath.Join(t.TempDir(), "node")
			cfg := decodeConfig(t, sc.Config)
			last := sc.States[len(sc.States)-1]
			seed(t, root, last.FileHex)
			b := bootOpen(t, root)
			r := recoverOpen(t, root, cfg, true, b)
			assertState(t, r, last, "enrolled")
			if err := r.Close(); err != nil {
				t.Fatal(err)
			}
			if err := b.Close(); err != nil {
				t.Fatal(err)
			}
			b2 := bootOpen(t, root)
			r2 := recoverOpen(t, root, cfg, false, b2)
			assertState(t, r2, last, "replayed_same_prefix")
			if other, err := signedjournal.OpenDevelopment(filepath.Join(root, JournalDirectory), JournalName, cfg.Namespace, cfg.Given, durablelog.DefaultLimits()); err == nil {
				other.Close()
				t.Fatal("recovery did not retain log ownership")
			}
			copySession := *r2
			if err := copySession.Close(); err != nil {
				t.Fatal(err)
			}
			if _, _, err := r2.Snapshot(); !errors.Is(err, ErrClosed) {
				t.Fatal("copy bypassed close")
			}
		})
	}
}

func TestRecoveryCatchesUpOnlyByExtendingRememberedPrefix(t *testing.T) {
	sc := facts(t).Scenarios[0]
	cfg := decodeConfig(t, sc.Config)
	root := filepath.Join(t.TempDir(), "node")
	seed(t, root, sc.States[0].FileHex)
	b := bootOpen(t, root)
	r := recoverOpen(t, root, cfg, true, b)
	assertState(t, r, sc.States[0], "enrolled")
	r.Close()
	b.Close()
	seed(t, root, sc.States[1].FileHex)
	b2 := bootOpen(t, root)
	r2 := recoverOpen(t, root, cfg, false, b2)
	assertState(t, r2, sc.States[1], "replayed_extended_prefix")
}

func TestRecoveryRefusesRegressedForkedMissingAndBadLogs(t *testing.T) {
	f := facts(t)
	sc := f.Scenarios[0]
	for _, kind := range []string{"regressed", "equal_length_fork", "longer_valid_fork", "missing", "bad_tail", "bad_signature"} {
		t.Run(kind, func(t *testing.T) {
			root := filepath.Join(t.TempDir(), "node")
			cfg := decodeConfig(t, sc.Config)
			start := sc.States[0].FileHex
			if kind == "regressed" {
				start = sc.States[1].FileHex
			}
			seed(t, root, start)
			b := bootOpen(t, root)
			r := recoverOpen(t, root, cfg, true, b)
			r.Close()
			b.Close()
			before := checkpointBytes(t, root)
			switch kind {
			case "regressed":
				seed(t, root, sc.States[0].FileHex)
			case "equal_length_fork":
				seed(t, root, f.Fork.Files[1])
			case "longer_valid_fork":
				seed(t, root, f.Fork.ExtendedFile)
			case "missing":
				if err := os.Remove(filepath.Join(root, JournalDirectory, JournalName)); err != nil {
					t.Fatal(err)
				}
			case "bad_tail":
				seed(t, root, start+"00")
			case "bad_signature":
				seed(t, root, f.BadSignatureFile)
			}
			if kind == "equal_length_fork" || kind == "longer_valid_fork" {
				j, err := signedjournal.OpenDevelopment(filepath.Join(root, JournalDirectory), JournalName, cfg.Namespace, cfg.Given, durablelog.DefaultLimits())
				if err != nil {
					t.Fatal("fork fixture is not independently valid", err)
				}
				j.Close()
			}
			b2 := bootOpen(t, root)
			if got, err := Open(root, cfg, false, b2); !errors.Is(err, boot.ErrHalted) || got != nil {
				t.Fatal("bad history exposed", kind)
			}
			if _, _, err := b2.LoadReplayPoint(); !errors.Is(err, boot.ErrHalted) {
				t.Fatal("halted session remained usable", err)
			}
			b2.Close()
			after := checkpointBytes(t, root)
			if !bytes.Equal(after, before) {
				t.Fatal("checkpoint changed on refusal")
			}
			if kind == "missing" {
				if _, err := os.Stat(filepath.Join(root, JournalDirectory, JournalName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("missing log recreated")
				}
			}
			seed(t, root, start)
			if next, err := boot.Open(root, netContext()); !errors.Is(err, boot.ErrHalted) || next != nil {
				t.Fatal("restored log cleared known history fault", err)
			}
		})
	}
}

func TestRecoveryEnrollmentAndBootstrapDriftRefusals(t *testing.T) {
	sc := facts(t).Scenarios[0]
	cfg := decodeConfig(t, sc.Config)
	t.Run("missing_enrollment", func(t *testing.T) {
		root := filepath.Join(t.TempDir(), "node")
		b := bootOpen(t, root)
		if s, err := Open(root, cfg, false, b); !errors.Is(err, ErrEnrollment) || s != nil {
			t.Fatal(err)
		}
	})
	t.Run("late_enrollment", func(t *testing.T) {
		root := filepath.Join(t.TempDir(), "node")
		b := bootOpen(t, root)
		b.Close()
		b2 := bootOpen(t, root)
		if s, err := Open(root, cfg, true, b2); !errors.Is(err, ErrEnrollment) || s != nil {
			t.Fatal(err)
		}
	})
	for _, field := range []string{"namespace", "rules", "height", "parameter", "account", "fee", "repeat_enrollment"} {
		t.Run(field, func(t *testing.T) {
			root := filepath.Join(t.TempDir(), "node")
			seed(t, root, sc.States[0].FileHex)
			b := bootOpen(t, root)
			r := recoverOpen(t, root, cfg, true, b)
			r.Close()
			b.Close()
			changed := decodeConfig(t, sc.Config)
			switch field {
			case "namespace":
				changed.Namespace[0]++
			case "rules":
				changed.Given.Scope.RulesDigest[0]++
			case "height":
				changed.Given.Scope.Height++
			case "parameter":
				changed.Given.Parameters.MinimumBalanceLE[0]++
			case "account":
				changed.Given.Accounts[0].BalanceLE[0]++
			case "fee":
				changed.Given.FeeTotalLE[0]++
			}
			b2 := bootOpen(t, root)
			if s, err := Open(root, changed, field == "repeat_enrollment", b2); err == nil || s != nil {
				t.Fatal("bootstrap drift accepted", field)
			}
		})
	}
}

func TestRecoveryStrictConfigFile(t *testing.T) {
	sc := facts(t).Scenarios[0]
	cfg := decodeConfig(t, sc.Config)
	canonical, err := json.Marshal(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(canonical, sc.Config) {
		t.Fatal("fixture is not canonical")
	}
	for _, kind := range []string{"duplicate", "unknown", "missing", "short_array", "reordered", "trailing", "oversize", "wrong_network", "nil_accounts", "wrong_format"} {
		t.Run(kind, func(t *testing.T) {
			bad := append([]byte{}, sc.Config...)
			switch kind {
			case "duplicate":
				bad = append([]byte(`{"Format":"superfast.infra.development-recovery.v1",`), bad[1:]...)
			case "unknown":
				bad = append([]byte(`{"Unknown":0,`), bad[1:]...)
			case "missing":
				bad = []byte(strings.Replace(string(bad), `"FeeTotalLE":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]`, `"FeeTotalLE":null`, 1))
			case "short_array":
				bad = []byte(strings.Replace(string(bad), `"Namespace":[153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153,153]`, `"Namespace":[153]`, 1))
			case "reordered":
				var reordered map[string]any
				json.Unmarshal(bad, &reordered)
				bad, _ = json.Marshal(reordered)
			case "trailing":
				bad = append(bad, []byte(" {}")...)
			case "oversize":
				bad = bytes.Repeat([]byte(" "), MaxConfigBytes+1)
			case "wrong_network":
				changed := decodeConfig(t, sc.Config)
				changed.Given.Scope.Network.NetworkID[0]++
				bad, _ = json.Marshal(changed)
			case "nil_accounts":
				changed := decodeConfig(t, sc.Config)
				changed.Given.Accounts = nil
				bad, _ = json.Marshal(changed)
			case "wrong_format":
				changed := decodeConfig(t, sc.Config)
				changed.Format = "other"
				bad, _ = json.Marshal(changed)
			}
			if bytes.Equal(bad, canonical) {
				t.Fatal("negative fixture did not change")
			}
			if f, err := Decode(bad, netContext()); !errors.Is(err, ErrConfig) || f.Format != "" {
				t.Fatal("invalid bootstrap accepted", kind, err)
			}
		})
	}
	p := filepath.Join(t.TempDir(), "bootstrap.json")
	if err := os.WriteFile(p, canonical, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(p, netContext()); err != nil {
		t.Fatal(err)
	}
}
