package cmd

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"

	cmtdb "github.com/cometbft/cometbft-db"
	cmtcfg "github.com/cometbft/cometbft/config"
	cmtjson "github.com/cometbft/cometbft/libs/json"
	"github.com/cometbft/cometbft/node"
	cmttypes "github.com/cometbft/cometbft/types"
)

// Comet resumes from the genesis stored in its database, ignoring later edits
// to genesis.json. EVM replay protection is configured separately, so accepting
// edited files could otherwise give one ledger a different Ethereum chain ID.
func networkDBProvider(open cmtcfg.DBProvider, configured *cmttypes.GenesisDoc) cmtcfg.DBProvider {
	return func(ctx *cmtcfg.DBContext) (cmtdb.DB, error) {
		db, err := open(ctx)
		if err != nil {
			return nil, err
		}
		if ctx.ID != "state" {
			return db, nil
		}
		state, persisted, err := node.LoadStateFromDBOrGenesisDocProvider(db, func() (*cmttypes.GenesisDoc, error) { return configured, nil })
		if err == nil {
			err = matchPersistedGenesis(configured, persisted, state.ChainID)
		}
		if err != nil {
			return nil, errors.Join(err, db.Close())
		}
		return db, nil
	}
}

func canonicalGenesis(doc *cmttypes.GenesisDoc) ([]byte, error) {
	data, err := cmtjson.Marshal(doc)
	if err != nil {
		return nil, err
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return nil, err
	}
	return json.Marshal(value)
}

func matchPersistedGenesis(configured, persisted *cmttypes.GenesisDoc, stateChainID string) error {
	if configured.ChainID != stateChainID || persisted.ChainID != stateChainID {
		return fmt.Errorf("configured genesis does not match the chain ID stored in node database; use a new home for a new chain")
	}
	expected, err := canonicalGenesis(persisted)
	if err != nil {
		return err
	}
	actual, err := canonicalGenesis(configured)
	if err != nil {
		return err
	}
	if !bytes.Equal(expected, actual) {
		return fmt.Errorf("configured genesis does not match the genesis stored in node database; restore the original genesis or use a new home")
	}
	return nil
}
