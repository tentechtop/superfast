//go:build linux

package recovery

import (
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/durablelog"
)

func TestDevelopmentIdentityConsumerMatchesSignedState(t *testing.T) {
	for _, sc := range facts(t).Scenarios {
		t.Run(sc.ID, func(t *testing.T) {
			cfg := decodeConfig(t, sc.Config)
			before := cfg.Given
			before.Accounts = append([]accountplan.Account(nil), cfg.Given.Accounts...)
			binding, err := enrollmentBinding(cfg)
			if err != nil {
				t.Fatal(err)
			}
			base, journal, err := signedjournal.DevelopmentIdentity(cfg.Namespace, cfg.Given)
			if err != nil || binding.Namespace != cfg.Namespace || binding.BootstrapID != base || binding.JournalID != journal || !reflect.DeepEqual(cfg.Given, before) {
				t.Fatal("consumer changed IDs or input", err)
			}
			for i, j := 0, len(cfg.Given.Accounts)-1; i < j; i, j = i+1, j-1 {
				cfg.Given.Accounts[i], cfg.Given.Accounts[j] = cfg.Given.Accounts[j], cfg.Given.Accounts[i]
			}
			reordered, err := enrollmentBinding(cfg)
			if err != nil || reordered != binding {
				t.Fatal("canonical order changed binding", err)
			}
			root := filepath.Join(t.TempDir(), "node")
			seed(t, root, sc.States[0].FileHex)
			store, err := signedjournal.OpenDevelopment(filepath.Join(root, JournalDirectory), JournalName, cfg.Namespace, cfg.Given, durablelog.DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			defer store.Close()
			view, err := store.Snapshot()
			if err != nil || view.BaseBootstrapID != binding.BootstrapID || view.JournalID != binding.JournalID || view.Namespace != binding.Namespace {
				t.Fatal("actual signed StateView differs", err)
			}
			if view.Trust != "unverified_development_state" || view.Finalized || view.ProductionAccepted || view.FundsAuthorized {
				t.Fatal("identity consumption changed authority")
			}
		})
	}
}

func TestDevelopmentIdentityConsumerInvalidInputHasNoEnrollmentWrites(t *testing.T) {
	sc := facts(t).Scenarios[0]
	for _, mode := range []string{"zero_namespace", "duplicate_account"} {
		t.Run(mode, func(t *testing.T) {
			root := filepath.Join(t.TempDir(), "node")
			storage := bootOpen(t, root)
			before, err := storage.Snapshot()
			if err != nil {
				t.Fatal(err)
			}
			cfg := decodeConfig(t, sc.Config)
			if mode == "zero_namespace" {
				cfg.Namespace = [32]byte{}
			} else {
				cfg.Given.Accounts = append(cfg.Given.Accounts, cfg.Given.Accounts[0])
			}
			binding, err := enrollmentBinding(cfg)
			if !errors.Is(err, ErrConfig) || binding != (boot.EnrollmentBinding{}) {
				t.Fatal("invalid helper result leaked binding", err)
			}
			if recovered, err := Open(root, cfg, true, storage); recovered != nil || !errors.Is(err, ErrConfig) || errors.Is(err, boot.ErrHalted) {
				t.Fatal("invalid input enrolled or halted", err)
			}
			after, err := storage.Snapshot()
			if err != nil || before != after {
				t.Fatal("invalid adapter input advanced boot/state", err)
			}
			if _, exists, err := storage.LoadReplayPoint(); err != nil || exists {
				t.Fatal("invalid adapter input created point", err)
			}
			if exists, err := storage.HasDevelopmentEnrollment(); err != nil || exists {
				t.Fatal("invalid adapter input created enrollment", err)
			}
			for _, name := range []string{"infra-enrollment-intent-v1", "infra-enrollment-image-v1", JournalDirectory} {
				if _, err := os.Lstat(filepath.Join(root, name)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("unexpected enrollment artifact", name, err)
				}
			}
		})
	}
}
