//go:build linux

package boot

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"superfast.local/node/internal/protocol/accountjournal"
	"superfast.local/node/internal/protocol/accountledger"
)

func TestReplayWriteProcessHelper(t *testing.T) {
	root, cut := os.Getenv("SUPERFAST_PUBLIC_TEST_REPLAY_ROOT"), os.Getenv("SUPERFAST_PUBLIC_TEST_REPLAY_CUT")
	if root == "" {
		t.Skip("process helper")
	}
	b, err := os.ReadFile(os.Getenv("SUPERFAST_PUBLIC_TEST_REPLAY_FIXTURE"))
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Scenarios []struct {
			Config struct {
				Namespace [32]byte
				Given     accountledger.DevelopmentState
			}
			States []struct{ FileHex, Revision, StateID string }
		}
	}
	if err := json.Unmarshal(b, &f); err != nil {
		t.Fatal(err)
	}
	sc := f.Scenarios[0]
	fact := sc.States[1]
	network := sc.Config.Given.Scope.Network
	s, err := Open(root, Network{NetworkID: network.NetworkID, ChainIDLE: network.ChainIDLE, GenesisHash: network.GenesisHash})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Abort()
	dir := filepath.Join(root, "development-account-journal-v1")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	raw, err := hex.DecodeString(fact.FileHex)
	if err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, "accounts.log")
	file, err := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := file.Write(raw); err != nil {
		t.Fatal(err)
	}
	if err := file.Sync(); err != nil {
		t.Fatal(err)
	}
	file.Close()
	if err := syncDirectory(dir); err != nil {
		t.Fatal(err)
	}
	if err := syncDirectory(root); err != nil {
		t.Fatal(err)
	}
	base, err := accountjournal.DevelopmentBootstrapID(sc.Config.Namespace, sc.Config.Given)
	if err != nil {
		t.Fatal(err)
	}
	point := ReplayPoint{BootstrapID: base, FileBytes: uint64(len(raw)), FileHash: sha256.Sum256(raw)}
	copy(point.JournalID[:], raw[106:138])
	point.Revision, err = strconv.ParseUint(fact.Revision, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	state, err := hex.DecodeString(fact.StateID)
	if err != nil {
		t.Fatal(err)
	}
	copy(point.StateID[:], state)
	wait := func(stage string) error {
		if stage == cut {
			if err := json.NewEncoder(os.Stdout).Encode(map[string]any{"event": "replay_write_cut", "stage": stage, "revision": point.Revision}); err != nil {
				t.Fatal(err)
			}
			var b [1]byte
			_, _ = os.Stdin.Read(b[:])
			t.Fatal("parent must SIGKILL helper")
		}
		return nil
	}
	s.core.replayObserver = wait
	if err := s.CommitReplayPoint(ReplayPoint{}, false, point); err != nil {
		t.Fatal(err)
	}
	wait("replay_success_ack")
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	wait("replay_clean_closed")
	t.Fatal("unknown cut stage")
}
