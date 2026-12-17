package app

import (
	"encoding/json"
	"fmt"
	"io"
	"sync/atomic"

	"cosmossdk.io/depinject"
	"cosmossdk.io/log"
	abci "github.com/cometbft/cometbft/abci/types"
	dbm "github.com/cosmos/cosmos-db"
	"github.com/cosmos/cosmos-sdk/baseapp"
	"github.com/cosmos/cosmos-sdk/client"
	"github.com/cosmos/cosmos-sdk/codec"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	"github.com/cosmos/cosmos-sdk/runtime"
	servertypes "github.com/cosmos/cosmos-sdk/server/types"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"github.com/cosmos/cosmos-sdk/types/module"
	"github.com/cosmos/cosmos-sdk/x/auth/ante"
	authkeeper "github.com/cosmos/cosmos-sdk/x/auth/keeper"
	bankkeeper "github.com/cosmos/cosmos-sdk/x/bank/keeper"
	"github.com/cosmos/cosmos-sdk/x/consensus/keeper"
	distrkeeper "github.com/cosmos/cosmos-sdk/x/distribution/keeper"
	stakingkeeper "github.com/cosmos/cosmos-sdk/x/staking/keeper"
	fmkeeper "github.com/cosmos/evm/x/feemarket/keeper"
	evmkeeper "github.com/cosmos/evm/x/vm/keeper"
	"github.com/ethereum/go-ethereum/common"
	"superfast.local/cosmos/x/economy"
)

type App struct {
	*runtime.App
	Basics             module.BasicManager
	Codec              codec.Codec
	TxConfig           client.TxConfig
	AccountKeeper      authkeeper.AccountKeeper
	BankKeeper         bankkeeper.BaseKeeper
	StakingKeeper      *stakingkeeper.Keeper
	ConsensusKeeper    keeper.Keeper
	DistributionKeeper distrkeeper.Keeper
	EconomyKeeper      economy.Keeper
	EVMKeeper          *evmkeeper.Keeper
	FeeMarketKeeper    fmkeeper.Keeper
	pendingTxListener  atomic.Pointer[func(common.Hash)]
	nativeAnte         sdk.AnteHandler
}

func (a *App) SetPendingTxListener(listener func(common.Hash)) { a.pendingTxListener.Store(&listener) }

func New(logger log.Logger, db dbm.DB, trace io.Writer, loadLatest bool, opts servertypes.AppOptions, options ...func(*baseapp.BaseApp)) *App {
	a := &App{}
	var builder *runtime.AppBuilder
	var registry codectypes.InterfaceRegistry
	var amino *codec.LegacyAmino
	if err := depinject.Inject(depinject.Configs(AppConfig(), depinject.Supply(logger, opts)),
		&builder, &registry, &amino, &a.Codec, &a.TxConfig, &a.AccountKeeper, &a.BankKeeper, &a.StakingKeeper, &a.ConsensusKeeper, &a.DistributionKeeper, &a.Basics,
	); err != nil {
		panic(err)
	}
	a.App = builder.Build(db, trace, options...)
	RegisterEVMEncoding(registry, amino)
	a.installEVM(opts)
	a.installEconomy()
	standardAnte, err := ante.NewAnteHandler(ante.HandlerOptions{
		AccountKeeper: a.AccountKeeper, BankKeeper: a.BankKeeper,
		SignModeHandler: a.TxConfig.SignModeHandler(), SigGasConsumer: nativeSigGasConsumer,
	})
	if err != nil {
		panic(err)
	}
	a.nativeAnte = standardAnte
	a.SetAnteHandler(a.anteHandler)
	a.SetInitChainer(func(ctx sdk.Context, req *abci.RequestInitChain) (*abci.ResponseInitChain, error) {
		if err := ValidateLocalChainID(req.ChainId); err != nil {
			return nil, err
		}
		if err := ValidateGenesis(a.Codec, req.AppStateBytes); err != nil {
			return nil, err
		}
		if err := ValidateEconomicNetwork(req.ChainId, req.AppStateBytes, req.Time, req.InitialHeight); err != nil {
			return nil, err
		}
		var state map[string]json.RawMessage
		if err := json.Unmarshal(req.AppStateBytes, &state); err != nil {
			return nil, err
		}
		if err := a.Basics.ValidateGenesis(a.Codec, a.TxConfig, state); err != nil {
			return nil, err
		}
		return a.App.InitChainer(ctx, req)
	})
	if err := a.Load(loadLatest); err != nil {
		panic(err)
	}
	return a
}

func ValidateNativeFee(tx sdk.Tx) error {
	feeTx, ok := tx.(sdk.FeeTx)
	if !ok {
		return fmt.Errorf("transaction must expose a native fee")
	}
	fees := feeTx.GetFee()
	if !fees.IsValid() || len(fees) != 1 || fees[0].Denom != BaseDenom || !fees[0].Amount.IsPositive() {
		return fmt.Errorf("transaction requires a positive fee in %s", BaseDenom)
	}
	return nil
}
