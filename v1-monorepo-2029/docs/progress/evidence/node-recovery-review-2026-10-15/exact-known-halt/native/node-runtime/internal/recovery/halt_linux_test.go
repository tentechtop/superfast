//go:build linux

package recovery

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	storage "superfast.local/node-storage"
	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/internal/protocol/durablelog"
)

func checkpointBytes(t *testing.T, root string) []byte {
	t.Helper()
	db, err := storage.Open(filepath.Join(root, "infra-kv-v1"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	b, err := db.Get([]byte("superfast/infra/development-replay/v1"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestHaltRecoveryConfigurationAndLockAreNotHistoryHazards(t *testing.T) {
	sc := facts(t).Scenarios[0]
	for _, kind := range []string{"namespace", "rules", "height", "parameter", "account", "fee", "repeat_enrollment", "locked"} {
		t.Run(kind, func(t *testing.T) {
			root := filepath.Join(t.TempDir(), "node")
			cfg := decodeConfig(t, sc.Config)
			seed(t, root, sc.States[0].FileHex)
			b := bootOpen(t, root)
			recoverOpen(t, root, cfg, true, b).Close()
			b.Close()
			changed := decodeConfig(t, sc.Config)
			switch kind {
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
			var held *signedjournal.Store
			if kind == "locked" {
				var err error
				held, err = signedjournal.OpenDevelopment(filepath.Join(root, JournalDirectory), JournalName, cfg.Namespace, cfg.Given, durablelog.DefaultLimits())
				if err != nil {
					t.Fatal(err)
				}
				defer held.Close()
			}
			b2 := bootOpen(t, root)
			if got, err := Open(root, changed, kind == "repeat_enrollment", b2); err == nil || errors.Is(err, boot.ErrHalted) || got != nil {
				t.Fatal("bad config/lock classified as permanent history failure", err)
			}
			if _, err := b2.Snapshot(); err != nil {
				t.Fatal("unrelated failure poisoned storage", err)
			}
			b2.Abort()
			if held != nil {
				held.Close()
			}
			b3 := bootOpen(t, root)
			r := recoverOpen(t, root, cfg, false, b3)
			assertState(t, r, sc.States[0], "replayed_same_prefix")
		})
	}
}

func TestHaltRecoveryErrorClassification(t *testing.T) {
	for _, code := range []string{"LOG_PATH", "LOG_HEADER", "LOG_CORRUPT", "REPLAY_FRAME", "REPLAY_TXID", "REPLAY_PROOF_SIGNATURE"} {
		if !knownJournalHistoryFault(&signedjournal.Error{Code: code}) {
			t.Fatal("known history fault missed", code)
		}
	}
	for _, err := range []error{nil, os.ErrPermission, &signedjournal.Error{Code: "LOG_IO"}, &signedjournal.Error{Code: "LOG_LOCKED"}, &signedjournal.Error{Code: "LOG_LIMIT"}, &signedjournal.Error{Code: "REPLAY_INTERNAL"}, &signedjournal.Error{Code: "LOG_INTERNAL"}} {
		if knownJournalHistoryFault(err) {
			t.Fatal("unclassified failure marked as proven history fault", err)
		}
	}
}
