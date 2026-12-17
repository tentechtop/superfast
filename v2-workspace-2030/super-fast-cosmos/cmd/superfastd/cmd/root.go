// CLI wiring follows the Apache-2.0 Cosmos SDK v0.53.8 reference application.
package cmd

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"cosmossdk.io/client/v2/autocli"
	"cosmossdk.io/depinject"
	"cosmossdk.io/log"
	cmtcfg "github.com/cometbft/cometbft/config"
	cmtcli "github.com/cometbft/cometbft/libs/cli"
	dbm "github.com/cosmos/cosmos-db"
	"github.com/spf13/cobra"

	"github.com/cosmos/cosmos-sdk/client"
	clientconfig "github.com/cosmos/cosmos-sdk/client/config"
	"github.com/cosmos/cosmos-sdk/client/flags"
	"github.com/cosmos/cosmos-sdk/client/keys"
	"github.com/cosmos/cosmos-sdk/client/rpc"
	"github.com/cosmos/cosmos-sdk/codec"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	"github.com/cosmos/cosmos-sdk/server"
	servercmd "github.com/cosmos/cosmos-sdk/server/cmd"
	serverconfig "github.com/cosmos/cosmos-sdk/server/config"
	servertypes "github.com/cosmos/cosmos-sdk/server/types"
	"github.com/cosmos/cosmos-sdk/types/module"
	"github.com/cosmos/cosmos-sdk/version"
	authcmd "github.com/cosmos/cosmos-sdk/x/auth/client/cli"
	"github.com/cosmos/cosmos-sdk/x/auth/tx"
	authtxconfig "github.com/cosmos/cosmos-sdk/x/auth/tx/config"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
	genutilcli "github.com/cosmos/cosmos-sdk/x/genutil/client/cli"
	genutiltypes "github.com/cosmos/cosmos-sdk/x/genutil/types"
	"github.com/cosmos/evm/crypto/hd"
	evmconfig "github.com/cosmos/evm/server/config"

	"superfast.local/cosmos/app"
	"superfast.local/cosmos/x/economy"
)

func Execute(ctx context.Context) error {
	root := NewRootCmd()
	root.PersistentFlags().String(flags.FlagLogLevel, "info", "Logging level")
	root.PersistentFlags().String(flags.FlagLogFormat, "plain", "Logging format")
	root.PersistentFlags().Bool(flags.FlagLogNoColor, false, "Disable colored logs")
	return cmtcli.PrepareBaseCmd(root, "SFAST", app.DefaultNodeHome).ExecuteContext(servercmd.CreateExecuteContext(ctx))
}

func NewRootCmd() *cobra.Command {
	version.Name, version.AppName, version.Version = app.Name, "superfastd", app.Version
	var auto autocli.AppOptions
	var basics module.BasicManager
	var clientCtx client.Context
	if err := depinject.Inject(depinject.Configs(app.AppConfig(), depinject.Supply(log.NewNopLogger()), depinject.Provide(ProvideClientContext)), &auto, &basics, &clientCtx); err != nil {
		panic(err)
	}
	app.AddEVMBasics(basics)
	app.ConfigureGenesisDefaults(basics)
	root := &cobra.Command{
		Use: "superfastd", Short: "superfast Cosmos SDK / EVM node (Windows native)",
		SilenceErrors: true, SilenceUsage: true,
		PersistentPreRunE: func(cmd *cobra.Command, _ []string) error {
			cmd.SetOut(cmd.OutOrStdout())
			cmd.SetErr(cmd.ErrOrStderr())
			if cmd.Name() == "version" {
				return nil
			}
			home, err := cmd.Flags().GetString(flags.FlagHome)
			if err != nil {
				return err
			}
			if !cmd.Flags().Changed(flags.FlagHome) || !filepath.IsAbs(home) {
				return fmt.Errorf("provide --home with an explicit absolute directory; no implicit wallet or node data is loaded")
			}
			if cmd.Name() == "init" {
				chainID, _ := cmd.Flags().GetString(flags.FlagChainID)
				if err := app.ValidateLocalChainID(chainID); err != nil {
					return err
				}
				entries, err := os.ReadDir(home)
				if err != nil && !os.IsNotExist(err) {
					return err
				}
				if len(entries) > 0 {
					return fmt.Errorf("init requires a new empty home directory")
				}
				denom, _ := cmd.Flags().GetString("default-denom")
				if denom != "" && denom != app.BaseDenom {
					return fmt.Errorf("default-denom must be %s", app.BaseDenom)
				}
			}
			cc := clientCtx.WithCmdContext(cmd.Context()).WithOutput(cmd.OutOrStdout()).WithViper("SFAST")
			cc, err = client.ReadPersistentCommandFlags(cc, cmd.Flags())
			if err != nil {
				return err
			}
			cc, err = clientconfig.ReadFromClientConfig(cc)
			if err != nil {
				return err
			}
			if err := client.SetCmdClientContextHandler(cc, cmd); err != nil {
				return err
			}
			cfg := DefaultServerConfig()
			if cmd.Name() == "init" {
				id, _ := cmd.Flags().GetString(flags.FlagChainID)
				cfg.EVM.EVMChainID, _ = app.EVMChainID(id)
			}
			if err := server.InterceptConfigsPreRunHandler(cmd, serverconfig.DefaultConfigTemplate+evmconfig.DefaultEVMConfigTemplate, cfg, DefaultCometConfig()); err != nil {
				return err
			}
			if cmd.Name() == "init" {
				// SDK interceptConfigs enables pprof when it sees the Comet default
				// empty value. Restore our choice before InitCmd writes config.toml.
				server.GetServerContextFromCmd(cmd).Config.RPC.PprofListenAddress = ""
			}
			if cmd.Name() == "start" {
				managed, _ := cmd.Flags().GetBool("managed")
				if managed {
					ctx, cancel := context.WithCancel(cmd.Context())
					cmd.SetContext(ctx)
					go managedShutdown(cmd.InOrStdin(), cancel)
				}
			}
			return nil
		},
	}
	initCmd := genutilcli.InitCmd(basics, app.DefaultNodeHome)
	initCmd.Flags().Bool("fixed-economy", false, "Initialize the fixed 10 billion SFAST policy and original authority")
	initRun := initCmd.RunE
	initCmd.RunE = func(cmd *cobra.Command, args []string) error {
		if err := initRun(cmd, args); err != nil {
			return err
		}
		path := server.GetServerContextFromCmd(cmd).Config.GenesisFile()
		genesis, err := genutiltypes.AppGenesisFromFile(path)
		if err != nil {
			return err
		}
		genesis.Consensus.Params.Block.MaxGas = 30_000_000
		fixed, _ := cmd.Flags().GetBool("fixed-economy")
		if fixed {
			var state map[string]json.RawMessage
			if err := json.Unmarshal(genesis.AppState, &state); err != nil {
				return err
			}
			if err := app.InstallFixedEconomyGenesis(clientCtx.Codec, state, genesis.GenesisTime.UnixMilli()); err != nil {
				return err
			}
			genesis.AppState, err = json.Marshal(state)
			if err != nil {
				return err
			}
		}
		if err := app.ValidateEconomicNetwork(genesis.ChainID, genesis.AppState, genesis.GenesisTime, genesis.InitialHeight); err != nil {
			return err
		}
		return genesis.SaveAs(path)
	}
	root.AddCommand(initCmd)
	server.AddCommandsWithStartCmdOptions(root, app.DefaultNodeHome, newApp, exportApp, server.StartCmdOptions{
		AddFlags: func(start *cobra.Command) {
			start.Flags().Bool("managed", false, "Stop gracefully on private stdin shutdown or EOF")
		},
	})
	// SDK v0.53's stock start waits for OS signals. Windows managed children
	// need a context-driven lifecycle to flush stores on private stdin shutdown.
	for _, child := range root.Commands() {
		if child.Name() == "start" || child.Name() == "in-place-testnet" {
			root.RemoveCommand(child)
		}
	}
	root.AddCommand(startCommand())
	genesisCmd := genutilcli.Commands(clientCtx.TxConfig, basics, app.DefaultNodeHome)
	genesisCmd.AddCommand(fundValidatorCommand())
	root.AddCommand(server.StatusCommand(), genesisCmd, queryCommand(), txCommand(), keys.Commands())
	auto.ClientCtx = clientCtx
	if err := auto.EnhanceRootCommand(root); err != nil {
		panic(err)
	}
	return root
}

func ProvideClientContext(cdc codec.Codec, registry codectypes.InterfaceRegistry, opts tx.ConfigOptions, amino *codec.LegacyAmino) client.Context {
	app.RegisterEVMEncoding(registry, amino)
	cc := client.Context{}.WithCodec(cdc).WithInterfaceRegistry(registry).WithLegacyAmino(amino).
		WithInput(os.Stdin).WithAccountRetriever(authtypes.AccountRetriever{}).WithHomeDir(app.DefaultNodeHome).WithViper("SFAST").WithKeyringOptions(hd.EthSecp256k1Option())
	opts.TextualCoinMetadataQueryFn = authtxconfig.NewGRPCCoinMetadataQueryFn(cc)
	txCfg, err := tx.NewTxConfigWithOptions(cdc, opts)
	if err != nil {
		panic(err)
	}
	return cc.WithTxConfig(txCfg)
}

func DefaultCometConfig() *cmtcfg.Config {
	cfg := cmtcfg.DefaultConfig()
	cfg.RPC.ListenAddress = "tcp://127.0.0.1:26657"
	cfg.RPC.PprofListenAddress = ""
	cfg.P2P.ListenAddress = "tcp://127.0.0.1:26656"
	cfg.P2P.PexReactor = false
	return cfg
}

func DefaultServerConfig() *evmconfig.Config {
	cfg := evmconfig.DefaultConfig()
	cfg.MinGasPrices = "1000000000" + app.BaseDenom
	cfg.API.Address = "tcp://127.0.0.1:1317"
	cfg.GRPC.Address = "127.0.0.1:9090"
	cfg.GRPC.Enable = true
	cfg.GRPCWeb.Enable = false
	cfg.JSONRPC.Enable = true
	cfg.JSONRPC.API = []string{"eth", "net", "web3"}
	cfg.JSONRPC.AllowInsecureUnlock = false
	return cfg
}

func managedShutdown(input io.Reader, cancel context.CancelFunc) {
	defer cancel()
	scanner := bufio.NewScanner(input)
	for scanner.Scan() {
		if strings.TrimSpace(scanner.Text()) == "shutdown" {
			return
		}
	}
}

func newApp(logger log.Logger, db dbm.DB, trace io.Writer, opts servertypes.AppOptions) servertypes.Application {
	return app.New(logger, db, trace, true, opts, server.DefaultBaseappOptions(opts)...)
}

func queryCommand() *cobra.Command {
	cmd := &cobra.Command{Use: "query", Aliases: []string{"q"}, Short: "Query chain state", RunE: client.ValidateCmd}
	cmd.AddCommand(rpc.WaitTxCmd(), server.QueryBlockCmd(), server.QueryBlocksCmd(), server.QueryBlockResultsCmd(), authcmd.QueryTxsByEventsCmd(), authcmd.QueryTxCmd())
	cmd.AddCommand(economy.AppModuleBasic{}.GetQueryCmd())
	return cmd
}

func txCommand() *cobra.Command {
	cmd := &cobra.Command{Use: "tx", Short: "Sign and submit Cosmos transactions", RunE: client.ValidateCmd}
	cmd.AddCommand(authcmd.GetSignCommand(), authcmd.GetMultiSignCommand(), authcmd.GetValidateSignaturesCommand(), authcmd.GetBroadcastCommand(), authcmd.GetEncodeCommand(), authcmd.GetDecodeCommand(), authcmd.GetSimulateCmd())
	cmd.AddCommand(economy.AppModuleBasic{}.GetTxCmd())
	return cmd
}
