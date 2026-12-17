//go:build linux

package recovery

import (
	"errors"
	"path/filepath"
	"superfast.local/node/infra-runtime/internal/boot"
	"testing"
)

func TestEnrollmentRecoveryCompletesPriorSealedSignedState(t *testing.T) {
	for _, sc := range facts(t).Scenarios {
		t.Run(sc.ID, func(t *testing.T) {
			root := filepath.Join(t.TempDir(), "node")
			cfg := decodeConfig(t, sc.Config)
			b := bootOpen(t, root)
			fact := sc.States[len(sc.States)-1]
			seed(t, root, fact.FileHex)
			binding, err := enrollmentBinding(cfg)
			if err != nil {
				t.Fatal(err)
			}
			h, err := b.BeginDevelopmentEnrollment(root, binding, true)
			if err != nil {
				t.Fatal(err)
			}
			if err := h.Seal(); err != nil {
				t.Fatal(err)
			}
			h.Close()
			b.Abort()
			b2 := bootOpen(t, root)
			r := recoverOpen(t, root, cfg, false, b2)
			assertState(t, r, fact, "resumed_enrollment")
			r.Close()
			b2.Close()
			b3 := bootOpen(t, root)
			r = recoverOpen(t, root, cfg, false, b3)
			assertState(t, r, fact, "replayed_same_prefix")
		})
	}
}
func TestEnrollmentRecoveryWrongBootstrapDoesNotHalt(t *testing.T) {
	sc := facts(t).Scenarios[0]
	cfg := decodeConfig(t, sc.Config)
	root := filepath.Join(t.TempDir(), "node")
	b := bootOpen(t, root)
	seed(t, root, sc.States[0].FileHex)
	binding, _ := enrollmentBinding(cfg)
	h, err := b.BeginDevelopmentEnrollment(root, binding, true)
	if err != nil {
		t.Fatal(err)
	}
	h.Seal()
	h.Close()
	b.Abort()
	b = bootOpen(t, root)
	changed := decodeConfig(t, sc.Config)
	changed.Given.Accounts[0].BalanceLE[0]++
	if r, err := Open(root, changed, false, b); r != nil || !errors.Is(err, ErrConfig) || errors.Is(err, boot.ErrHalted) {
		t.Fatal(err)
	}
	if _, err := b.Snapshot(); err != nil {
		t.Fatal("config typo halted", err)
	}
	r := recoverOpen(t, root, cfg, false, b)
	r.Close()
	b.Close()
}
