package cmd

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	cmtdb "github.com/cometbft/cometbft-db"
	cmtcfg "github.com/cometbft/cometbft/config"
	"github.com/cometbft/cometbft/node"
	cmttypes "github.com/cometbft/cometbft/types"
)

func TestPersistedGenesisBinding(t *testing.T) {
	genesis := &cmttypes.GenesisDoc{ChainID: "superfast-local-123456", GenesisTime: time.Unix(1000, 0).UTC(), InitialHeight: 1, ConsensusParams: cmttypes.DefaultConsensusParams(), AppState: json.RawMessage(`{"b":2,"amount":123456789012345678901234567890}`)}
	db := cmtdb.NewMemDB()
	t.Cleanup(func() { _ = db.Close() })
	_, stored, err := node.LoadStateFromDBOrGenesisDocProvider(db, func() (*cmttypes.GenesisDoc, error) { return genesis, nil })
	if err != nil {
		t.Fatal(err)
	}
	reordered := *genesis
	reordered.AppState = json.RawMessage(`{ "amount":123456789012345678901234567890, "b": 2 }`)
	if err := matchPersistedGenesis(&reordered, stored, genesis.ChainID); err != nil {
		t.Fatal(err)
	}
	changed := *genesis
	changed.AppState = json.RawMessage(`{"b":2,"amount":123456789012345678901234567891}`)
	if matchPersistedGenesis(&changed, stored, genesis.ChainID) == nil {
		t.Fatal("accepted changed genesis amount beyond float64 precision")
	}
	changed = *genesis
	changed.ChainID = "superfast-local-654321"
	provider := networkDBProvider(func(*cmtcfg.DBContext) (cmtdb.DB, error) { return db, nil }, &changed)
	if _, err := provider(&cmtcfg.DBContext{ID: "state"}); err == nil || !strings.Contains(err.Error(), "stored in node database") {
		t.Fatalf("accepted changed replay domain: %v", err)
	}
}
