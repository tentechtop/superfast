//go:build linux

package infraruntime

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/infra-runtime/internal/recovery"
)

func TestRecoveryHostRequiresCompleteReplayedStateBeforeStartup(t *testing.T) {
	b, err := os.ReadFile("testdata/recovery-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var facts struct {
		Scenarios []struct {
			Config json.RawMessage
			States []struct{ FileHex, Revision, StateID string }
		}
	}
	if err := json.Unmarshal(b, &facts); err != nil {
		t.Fatal(err)
	}
	f := facts.Scenarios[1]
	last := f.States[len(f.States)-1]
	cfg := config(t)
	cfg.ChainIDLE = strings.Repeat("22", 32)
	cfg.InitializeDevelopmentRecovery = true
	cfg.DevelopmentBootstrap = filepath.Join(t.TempDir(), "bootstrap.json")
	if err := os.WriteFile(cfg.DevelopmentBootstrap, f.Config, 0600); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(cfg.DataDir, recovery.JournalDirectory)
	e0, cancel0, done0 := startHost(t, cfg)
	if e0.DevelopmentRecovery == nil || e0.DevelopmentRecovery.Revision != "0" {
		t.Fatal("fresh identity did not precede journal enrollment", e0)
	}
	cancel0()
	stopped(t, done0)
	cfg.InitializeDevelopmentRecovery = false
	log, err := hex.DecodeString(last.FileHex)
	if err != nil {
		t.Fatal(err)
	}
	logPath := filepath.Join(dir, recovery.JournalName)
	if err := os.WriteFile(logPath, log, 0600); err != nil {
		t.Fatal(err)
	}
	e, cancel, done := startHost(t, cfg)
	if e.DevelopmentRecovery == nil || e.DevelopmentRecovery.Revision != last.Revision || e.DevelopmentRecovery.LocalStateID != last.StateID || e.DevelopmentRecovery.Finalized || e.DevelopmentRecovery.FundsAuthorized || e.ChainInitialized {
		t.Fatal("startup preceded full state recovery", e)
	}
	cancel()
	stopped(t, done)
	cfg.InitializeDevelopmentRecovery = false
	missing := cfg
	missing.DevelopmentBootstrap = ""
	if err := Run(context.Background(), missing, io.Discard); err == nil {
		t.Fatal("silently disabled remembered recovery")
	}
	broken := append([]byte{}, log...)
	broken[len(broken)-1] ^= 1
	if err := os.WriteFile(logPath, broken, 0600); err != nil {
		t.Fatal(err)
	}
	output := make(events, 1)
	if err := Run(context.Background(), cfg, output); err == nil {
		t.Fatal("corrupt log started")
	}
	if len(output) != 0 {
		t.Fatal("corrupt log produced startup ACK")
	}
	if err := os.WriteFile(logPath, log, 0600); err != nil {
		t.Fatal(err)
	}
	if err := Run(context.Background(), cfg, output); !errors.Is(err, boot.ErrHalted) {
		t.Fatal("restoring log cleared permanent HALT", err)
	}
	missingOutput := make(events, 1)
	if err := Run(context.Background(), missing, missingOutput); !errors.Is(err, boot.ErrHalted) {
		t.Fatal("omitting recovery bypassed permanent HALT", err)
	}
	if len(output) != 0 || len(missingOutput) != 0 {
		t.Fatal("HALTED data directory produced startup ACK")
	}
}
