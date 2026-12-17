package cmd

import (
	"encoding/json"
	"fmt"
	"io"

	"cosmossdk.io/log"
	cmtproto "github.com/cometbft/cometbft/proto/tendermint/types"
	dbm "github.com/cosmos/cosmos-db"
	"github.com/cosmos/cosmos-sdk/server"
	servertypes "github.com/cosmos/cosmos-sdk/server/types"
	"github.com/cosmos/cosmos-sdk/x/staking"
	"superfast.local/cosmos/app"
)

func exportApp(logger log.Logger, db dbm.DB, trace io.Writer, height int64, zero bool, allowed []string, opts servertypes.AppOptions, modules []string) (servertypes.ExportedApp, error) {
	if zero || len(allowed) > 0 || len(modules) > 0 {
		return servertypes.ExportedApp{}, fmt.Errorf("export preserves height, all modules and slashing history; zero-height reset and selective export are disabled")
	}
	a := app.New(logger, db, trace, height == -1, opts, server.DefaultBaseappOptions(opts)...)
	defer a.Close()
	if height != -1 {
		if err := a.LoadHeight(height); err != nil {
			return servertypes.ExportedApp{}, err
		}
	}
	ctx := a.NewContextLegacy(true, cmtproto.Header{Height: a.LastBlockHeight()})
	state, err := a.ModuleManager.ExportGenesis(ctx, a.Codec)
	if err != nil {
		return servertypes.ExportedApp{}, err
	}
	data, err := json.MarshalIndent(state, "", "  ")
	if err != nil {
		return servertypes.ExportedApp{}, err
	}
	validators, err := staking.WriteValidators(ctx, a.StakingKeeper)
	return servertypes.ExportedApp{AppState: data, Validators: validators, Height: a.LastBlockHeight() + 1, ConsensusParams: a.GetConsensusParams(ctx)}, err
}
