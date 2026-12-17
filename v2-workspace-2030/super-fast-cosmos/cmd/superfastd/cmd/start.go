package cmd

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"

	cmtcfg "github.com/cometbft/cometbft/config"
	"github.com/cometbft/cometbft/node"
	"github.com/cometbft/cometbft/p2p"
	"github.com/cometbft/cometbft/privval"
	"github.com/cometbft/cometbft/proxy"
	"github.com/cometbft/cometbft/rpc/client/local"
	cmttypes "github.com/cometbft/cometbft/types"
	dbm "github.com/cosmos/cosmos-db"
	"github.com/cosmos/cosmos-sdk/client"
	"github.com/cosmos/cosmos-sdk/client/flags"
	"github.com/cosmos/cosmos-sdk/server"
	serverlog "github.com/cosmos/cosmos-sdk/server/log"
	genutiltypes "github.com/cosmos/cosmos-sdk/x/genutil/types"
	serverconfig "github.com/cosmos/evm/server/config"
	"github.com/spf13/cobra"
	"golang.org/x/sync/errgroup"

	"superfast.local/cosmos/app"
)

func startCommand() *cobra.Command {
	cmd := &cobra.Command{Use: "start", Short: "Run a Windows-native node; Ctrl+C or private stdin shutdown stops safely", Args: cobra.NoArgs, RunE: runNode}
	cmd.Flags().String(flags.FlagHome, app.DefaultNodeHome, "Explicit absolute node directory")
	cmd.Flags().Bool("managed", false, "Stop gracefully on private stdin shutdown or EOF")
	cmd.Flags().String("rpc.laddr", "tcp://127.0.0.1:26657", "Loopback CometBFT RPC address")
	cmd.Flags().String("p2p.laddr", "tcp://127.0.0.1:26656", "Loopback P2P address")
	cmd.Flags().Bool("p2p.public", false, "Explicitly permit non-loopback P2P transport and discovery; RPC stays private")
	cmd.Flags().String("p2p.persistent_peers", "", "Comma-separated nodeID@host:port peers")
	cmd.Flags().String("p2p.seeds", "", "Comma-separated seed peers (requires public P2P)")
	cmd.Flags().String("p2p.external_address", "", "Advertised P2P address (requires public P2P)")
	cmd.Flags().Bool("p2p.pex", false, "Enable peer exchange (requires public P2P)")
	cmd.Flags().String("grpc.address", "127.0.0.1:9090", "Loopback gRPC address")
	cmd.Flags().Bool("grpc.enable", true, "Enable gRPC queries")
	cmd.Flags().String("minimum-gas-prices", "1000000000asfast", "Local minimum gas prices")
	cmd.Flags().String("json-rpc.address", "127.0.0.1:8545", "Loopback Ethereum HTTP JSON-RPC address")
	cmd.Flags().Bool("json-rpc.enable", true, "Enable Ethereum HTTP JSON-RPC")
	cmd.Flags().Bool("json-rpc.public", false, "Explicitly permit a public Ethereum RPC listener with host allowlist")
	cmd.Flags().StringSlice("json-rpc.vhosts", nil, "Exact allowed RPC DNS names/IPs, without ports or wildcards")
	cmd.Flags().StringSlice("json-rpc.cors", nil, "Exact allowed browser origins, e.g. https://wallet.example.org")
	cmd.Flags().Bool("api.enable", false, "Enable Cosmos REST API for Keplr and other clients")
	cmd.Flags().String("api.address", "tcp://127.0.0.1:1317", "Cosmos REST API listener")
	cmd.Flags().Bool("api.public", false, "Explicitly permit a public REST listener with host allowlist")
	cmd.Flags().StringSlice("api.vhosts", nil, "Exact allowed REST API DNS names/IPs")
	cmd.Flags().StringSlice("api.cors", nil, "Exact allowed REST browser origins")
	return cmd
}

func requireLoopback(address string) error {
	host, _, err := net.SplitHostPort(strings.TrimPrefix(address, "tcp://"))
	if err != nil {
		return err
	}
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return fmt.Errorf("development node requires literal loopback listener, got %q", address)
	}
	return nil
}

func runNode(cmd *cobra.Command, _ []string) (result error) {
	srv := server.GetServerContextFromCmd(cmd)
	cfg := srv.Config
	if err := validateConfigFiles(cfg.RootDir); err != nil {
		return err
	}
	appCfg, err := serverconfig.GetConfig(srv.Viper)
	if err != nil {
		return err
	}
	if err := appCfg.ValidateBasic(); err != nil {
		return err
	}
	for _, address := range []string{cfg.RPC.ListenAddress, appCfg.GRPC.Address} {
		if err := requireLoopback(address); err != nil {
			return err
		}
	}
	if cfg.RPC.PprofListenAddress != "" || cfg.Instrumentation.Prometheus || cfg.RPC.Unsafe || appCfg.API.EnableUnsafeCORS || appCfg.GRPCWeb.Enable {
		return fmt.Errorf("profiling, metrics, unsafe Comet RPC, wildcard API CORS and gRPC-Web are disabled")
	}
	apiPublic, _ := cmd.Flags().GetBool("api.public")
	apiHosts, _ := cmd.Flags().GetStringSlice("api.vhosts")
	apiOrigins, _ := cmd.Flags().GetStringSlice("api.cors")
	apiPolicy := RPCPolicy{Public: apiPublic, Hosts: apiHosts, Origins: apiOrigins}
	if err := apiPolicy.Validate(); err != nil {
		return err
	}
	if appCfg.API.Enable {
		if !appCfg.GRPC.Enable {
			return fmt.Errorf("REST API requires local gRPC")
		}
		if err := validatePeerEndpoint(strings.TrimPrefix(appCfg.API.Address, "tcp://"), apiPublic, true); err != nil {
			return err
		}
	}
	public, _ := cmd.Flags().GetBool("p2p.public")
	if err := validatePeers(cfg, public); err != nil {
		return err
	}
	if !public {
		// Multiple independent nodes on one Windows host share the loopback IP.
		cfg.P2P.AllowDuplicateIP = true
		cfg.P2P.AddrBookStrict = false
	}
	// Start never creates a missing identity; use init in a new directory first.
	for _, path := range []string{cfg.GenesisFile(), cfg.NodeKeyFile(), cfg.PrivValidatorKeyFile(), cfg.PrivValidatorStateFile()} {
		if _, err := os.Stat(path); err != nil {
			return fmt.Errorf("node is not initialized: %w", err)
		}
	}
	genesisBytes, err := os.ReadFile(cfg.GenesisFile())
	if err != nil {
		return err
	}
	if err := app.ValidateJSON(genesisBytes); err != nil {
		return fmt.Errorf("invalid genesis: %w", err)
	}
	genesis, err := genutiltypes.AppGenesisFromFile(cfg.GenesisFile())
	if err != nil {
		return err
	}
	if err := app.ValidateLocalChainID(genesis.ChainID); err != nil {
		return err
	}
	if err := app.ValidateGenesis(client.GetClientContextFromCmd(cmd).Codec, genesis.AppState); err != nil {
		return fmt.Errorf("genesis is incompatible with this build (use a new network or an explicit upgrade): %w", err)
	}
	if err := app.ValidateEconomicNetwork(genesis.ChainID, genesis.AppState, genesis.GenesisTime, genesis.InitialHeight); err != nil {
		return err
	}
	evmID, _ := app.EVMChainID(genesis.ChainID)
	if appCfg.EVM.EVMChainID != evmID {
		return fmt.Errorf("evm.evm-chain-id must match genesis chain ID (%d)", evmID)
	}
	if appCfg.JSONRPC.AllowInsecureUnlock || appCfg.JSONRPC.AllowUnprotectedTxs {
		return fmt.Errorf("RPC unlocking and unprotected Ethereum transactions are disabled")
	}
	rpcPublic, _ := cmd.Flags().GetBool("json-rpc.public")
	rpcHosts, _ := cmd.Flags().GetStringSlice("json-rpc.vhosts")
	rpcOrigins, _ := cmd.Flags().GetStringSlice("json-rpc.cors")
	rpcPolicy := RPCPolicy{Public: rpcPublic, Hosts: rpcHosts, Origins: rpcOrigins}
	if err := rpcPolicy.Validate(); err != nil {
		return err
	}
	if appCfg.JSONRPC.Enable {
		if err := validatePeerEndpoint(appCfg.JSONRPC.Address, rpcPublic, true); err != nil {
			return err
		}
		if rpcPublic && (appCfg.JSONRPC.GasCap == 0 || appCfg.JSONRPC.FilterCap <= 0 || appCfg.JSONRPC.LogsCap <= 0 || appCfg.JSONRPC.BlockRangeCap <= 0 || appCfg.JSONRPC.EVMTimeout <= 0) {
			return fmt.Errorf("public RPC requires finite gas, filter, log, block range and EVM time limits")
		}
	}
	genDoc, err := genesis.ToGenesisDoc()
	if err != nil {
		return err
	}
	if genDoc.ConsensusParams.Block.MaxGas <= 0 || genDoc.ConsensusParams.Block.MaxGas > 30_000_000 {
		return fmt.Errorf("block max gas must be positive and at most 30000000")
	}
	nodeKey, err := p2p.LoadNodeKey(cfg.NodeKeyFile())
	if err != nil {
		return err
	}
	database, err := dbm.NewDB("application", dbm.GoLevelDBBackend, filepath.Join(cfg.RootDir, "data"))
	if err != nil {
		return err
	}
	application := app.New(srv.Logger, database, nil, true, srv.Viper, server.DefaultBaseappOptions(srv.Viper)...)
	defer func() { result = errors.Join(result, application.Close()) }()
	if err := app.ValidateGenesis(application.Codec, genesis.AppState); err != nil {
		return err
	}
	ctx, cancel := context.WithCancel(cmd.Context())
	defer cancel()
	group, ctx := errgroup.WithContext(ctx)
	// Also drain gRPC workers when a later listener fails during startup.
	defer func() {
		cancel()
		if err := group.Wait(); err != nil && !errors.Is(err, context.Canceled) {
			result = errors.Join(result, err)
		}
	}()
	consensus, err := node.NewNodeWithContext(ctx, cfg,
		privval.LoadFilePV(cfg.PrivValidatorKeyFile(), cfg.PrivValidatorStateFile()), nodeKey,
		proxy.NewLocalClientCreator(server.NewCometABCIWrapper(application)),
		func() (*cmttypes.GenesisDoc, error) { return genDoc, nil },
		networkDBProvider(cmtcfg.DefaultDBProvider, genDoc), node.DefaultMetricsProvider(cfg.Instrumentation), serverlog.CometLoggerWrapper{Logger: srv.Logger})
	if err != nil {
		return err
	}
	if err := consensus.Start(); err != nil {
		return err
	}
	defer func() {
		if consensus.IsRunning() {
			result = errors.Join(result, consensus.Stop())
		}
		consensus.Wait()
	}()
	cc := client.GetClientContextFromCmd(cmd).WithClient(local.New(consensus))
	application.RegisterTxService(cc)
	application.RegisterTendermintService(cc)
	application.RegisterNodeService(cc, appCfg.Config)
	grpcServer, restClient, err := server.StartGrpcServer(ctx, group, appCfg.GRPC, cc, srv, application)
	if err != nil {
		return err
	}
	if restClient.GRPCClient != nil {
		defer restClient.GRPCClient.Close()
	}
	if appCfg.API.Enable {
		closeAPI, err := startREST(srv, restClient, application, appCfg.API, grpcServer, apiPolicy, group)
		if err != nil {
			return err
		}
		defer func() { result = errors.Join(result, closeAPI()) }()
	}
	if appCfg.JSONRPC.Enable {
		closeRPC, err := startEthereumRPC(srv, cc, application, appCfg.JSONRPC.Address, rpcPolicy, group)
		if err != nil {
			return err
		}
		defer func() { result = errors.Join(result, closeRPC()) }()
	}
	<-ctx.Done()
	cancel()
	srv.Logger.Info("graceful shutdown requested; closing node and database")
	return nil
}
