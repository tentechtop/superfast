package posnode

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"superfast-node/consensus"
	"superfast-node/internal/lifecycle"
	"superfast-node/runtime"
	"superfast-node/utils"
	"syscall"
	"time"
)

func PeerIDFromSeed(seedText string) (string, error) {
	keyPair, err := rawKeyPairFromSeedText(seedText)
	if err != nil {
		return "", fmt.Errorf("posnode: derive peer id: %w", err)
	}
	return keyPair.peerID, nil
}

func Run(configPath string) (runErr error) {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return RunManaged(ctx, configPath)
}

// RunManaged owns the same logging and durable shutdown as the CLI while a
// desktop supervisor supplies cancellation through its private inherited pipe.
func RunManaged(parent context.Context, configPath string) (runErr error) {
	if err := parent.Err(); err != nil {
		return err
	}
	config, err := loadNodeConfig(configPath)
	if err != nil {
		return err
	}
	logs, err := utils.OpenLogging(config.Logging, config.DataPath)
	if err != nil {
		return err
	}
	defer func() { runErr = errors.Join(runErr, logs.Close()) }()
	logger := utils.NodeLogger(logs.Logger, config.NodeName, config.ChainID, "node")
	slog.SetDefault(logger)
	ctx, stopLogging := logs.Context(parent)
	defer stopLogging()
	return runContext(ctx, configPath, logger)
}

// RunContext embeds the existing node in an application. Cancellation closes
// its listeners and ledger without sending process-wide signals.
func RunContext(ctx context.Context, configPath string, logger *slog.Logger) error {
	return runContext(ctx, configPath, logger)
}

func runContext(parent context.Context, configPath string, logger *slog.Logger) (runErr error) {
	if err := parent.Err(); err != nil {
		return err
	}
	if logger == nil {
		logger = slog.Default()
	}
	config, err := loadNodeConfig(configPath)
	if err != nil {
		return err
	}
	if err := validateStartupProtocol(config); err != nil {
		return err
	}
	config, err = prepareBootstrapJoinConfig(parent, config, logger)
	if err != nil {
		return err
	}
	node, err := newPosNode(config, logger)
	if err != nil {
		return err
	}
	scope := lifecycle.New(parent, &node.workers)
	ctx := scope.Context()
	scope.BeforeWorkers("rpc", func(ctx context.Context) error {
		if node.rpcServer == nil {
			return nil
		}
		if err := node.rpcServer.Shutdown(ctx); err != nil {
			return errors.Join(err, node.rpcServer.Close())
		}
		return nil
	})
	scope.BeforeWorkers("p2p", node.closeP2P)
	scope.AfterWorkers("ledger", func(context.Context) error {
		if node.rpcServer != nil {
			<-node.rpcServer.RequestsDone()
		}
		if node.db != nil {
			return node.db.Close()
		}
		return nil
	})
	defer func() {
		shutdown, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		runErr = errors.Join(runErr, scope.Close(shutdown))
	}()

	if err := node.start(ctx); err != nil {
		return err
	}
	select {
	case <-ctx.Done():
		logger.Info("superfast node shutdown requested")
		return nil
	case err := <-node.terminalErrors:
		return err
	}
}

// Legacy decoders remain available for offline historical verification. The
// executable never selects the old signing engine through an omitted field.
func validateStartupProtocol(config nodeConfig) error {
	if err := validateNativeRuntimeOptions(config); err != nil {
		return err
	}
	if err := config.EconomicPolicy.Validate(); err != nil {
		return err
	}
	if !config.ChainIDExplicit || !config.GenesisTimeExplicit {
		return errors.New("superfast-node: pin chain_id and genesis_start_unix_millis for the isolated network")
	}
	return nil
}

func validateNativeRuntimeOptions(config nodeConfig) error {
	if config.ConsensusProtocol != consensus.HotStuff2Protocol {
		return fmt.Errorf("superfast-node: consensus_protocol must explicitly be %q", consensus.HotStuff2Protocol)
	}
	if config.EmergencyRecovery.Enabled {
		return errors.New("superfast-node: legacy elder recovery is unavailable with HotStuff-2")
	}
	if config.FaultInjection.ProposalDelayMillis != 0 || config.FaultInjection.DoubleVoteOnce || config.FaultInjection.DoubleProposalOnce {
		return errors.New("superfast-node: legacy signing fault injection is unavailable with HotStuff-2")
	}
	return nil
}

func newPosNode(config nodeConfig, logger *slog.Logger) (_ *posNode, createErr error) {
	if err := validateNativeRuntimeOptions(config); err != nil {
		return nil, err
	}
	executor, err := newRuntimeExecutorWithConfig(config, logger)
	if err != nil {
		return nil, fmt.Errorf("posnode: create executor: %w", err)
	}
	peerKeyPair, err := loadRawKeyPair(config.PeerSeed, config.PeerKeyPath, config, "peer")
	if err != nil {
		return nil, err
	}
	localKeys, err := loadLocalValidatorKeyPairs(config)
	if err != nil {
		return nil, err
	}
	node := &posNode{
		terminalErrors:   make(chan error, 1),
		config:           config,
		logger:           logger,
		startedAt:        time.Now(),
		executor:         executor,
		peerKeyPair:      peerKeyPair,
		stakerAddress:    localKeys.stakerAddress,
		stakerKeyPair:    localKeys.staker,
		validatorKeyPair: localKeys.validator,
		consensusKeyPair: localKeys.consensus,
		blsKeyPair:       localKeys.bls,

		rejectedTransactions:      make(map[string]rejectedTransactionStatus),
		rpcForwardFanoutLimiter:   make(chan struct{}, transactionFanoutWorkers),
		transactionForwardLimiter: make(chan struct{}, transactionForwardWorkers),
	}
	defer func() {
		if createErr != nil {
			node.closeRuntimeResources()
		}
	}()
	if config.BootstrapCoordinator.Enabled {
		coordinator, err := newBootstrapCoordinator(config, logger)
		if err != nil {
			return nil, err
		}
		node.bootstrapCoordinator = coordinator
		if coordinator.frozen && coordinator.frozenManifest.Ready {
			if err := node.activateBootstrapManifest(context.Background(), coordinator.frozenManifest); err != nil {
				return nil, err
			}
		}
	}
	if config.bootstrapCoordinatorOnly() {
		return node, nil
	}
	if config.bootstrapPairingPending() {
		return node, nil
	}
	if err := node.openLedger(); err != nil {
		return nil, err
	}
	driver, err := newHotStuff2Driver(node, time.Now())
	if err != nil {
		return nil, err
	}
	node.hotStuff2 = driver
	return node, nil
}

func (node *posNode) start(ctx context.Context) error {
	node.runtimeContext = ctx
	if node.config.bootstrapPairingPending() {
		node.logger.Info("posnode pairing mode started",
			slog.String("node", node.config.NodeName),
			slog.String("config_path", node.config.ConfigPath),
			slog.String("peer_id", node.peerKeyPair.peerID),
			slog.String("rpc_url", validatorPairingRPCURL(node.config)),
			slog.String("bootstrap_rpc_url", node.config.BootstrapJoin.RPCURL),
		)
		if err := node.startRPC(); err != nil {
			return err
		}
		return node.startValidatorPairing()
	}
	if err := node.startP2P(ctx); err != nil {
		return err
	}
	node.logger.Info("superfast node starting",
		slog.String("node", node.config.NodeName),
		slog.String("config_path", node.config.ConfigPath),
		slog.String("chain_id", node.config.ChainID),
		slog.String("chain_identity_hash", node.config.ChainIdentityHash),
		slog.String("genesis_hash", node.config.GenesisHash),
		slog.String("peer_id", node.peerKeyPair.peerID),
		slog.String("peer_key_source", keyMaterialSource(node.config.PeerKeyPath, node.config.PeerSeed, true)),
		slog.String("peer_key_location", keyMaterialLocation(node.config, node.config.PeerKeyPath, node.config.PeerSeed, true)),
		slog.String("node_role", string(node.config.ResolvedNodeRole)),
		slog.Uint64("node_capabilities", uint64(node.config.ResolvedNodeCapabilities)),
		slog.Bool("validator_enabled", node.config.validatorEnabled()),
		slog.Bool("consensus_enabled", node.config.consensusEnabled()),
		slog.Bool("transaction_forward_enabled", node.config.transactionForwardEnabled()),
		slog.String("staker", node.stakerAddress.String()),
		slog.String("staker_key_source", stakerKeyMaterialSource(node.config)),
		slog.String("staker_key_location", stakerKeyMaterialLocation(node.config)),
		slog.String("validator", node.validatorKeyPair.PublicKey.String()),
		slog.String("validator_key_source", keyMaterialSource(node.config.ValidatorKeyPath, node.config.ValidatorSeed, node.config.validatorEnabled())),
		slog.String("validator_key_location", keyMaterialLocation(node.config, node.config.ValidatorKeyPath, node.config.ValidatorSeed, node.config.validatorEnabled())),
		slog.String("consensus", node.consensusKeyPair.PublicKey.String()),
		slog.String("consensus_key_source", keyMaterialSource(node.config.ConsensusKeyPath, node.config.ConsensusSeed, node.config.validatorEnabled())),
		slog.String("consensus_key_location", keyMaterialLocation(node.config, node.config.ConsensusKeyPath, node.config.ConsensusSeed, node.config.validatorEnabled())),
		slog.String("bls_public_key", utils.Base58Encode(node.blsKeyPair.PublicKey)),
		slog.String("bls_key_source", keyMaterialSource(node.config.BLSKeyPath, node.config.ConsensusSeed, node.config.validatorEnabled())),
		slog.String("bls_key_location", keyMaterialLocation(node.config, node.config.BLSKeyPath, node.config.ConsensusSeed, node.config.validatorEnabled())),
		slog.String("treasury_key_source", keyMaterialSource(node.config.TreasuryKeyPath, "", !node.config.publicRPCMode())),
		slog.String("treasury_key_location", keyMaterialLocation(node.config, node.config.TreasuryKeyPath, "", !node.config.publicRPCMode())),
		slog.Uint64("genesis_supply", node.config.Genesis.InitialSupplyLamports),
		slog.Int64("genesis_start_unix_millis", node.config.GenesisStartMs),
		slog.Uint64("finality_depth", node.config.FinalityDepth),
		slog.Bool("p2p_insecure_allowed", node.config.allowInsecureP2P()),
		slog.String("program_execution_policy", runtime.NormalizeProgramExecutionPolicy(node.executor.ProgramExecutionPolicy).Fingerprint()),
		slog.Bool("state_recovery_enabled", !node.config.DisableStateRecovery),
		slog.String("data_root_path", node.config.DataRootPath),
		slog.String("data_path", node.config.DataPath),
	)
	if node.config.AutoRegister && node.config.validatorEnabled() {
		node.startWorker(func() { node.autoRegisterLoop(ctx) })
	}
	if err := node.startRPC(); err != nil {
		return err
	}
	if err := node.startValidatorPairing(); err != nil {
		return err
	}
	node.startLedgerWorkers(ctx)
	node.logger.Info("superfast node ready", "chain_id", node.config.ChainID)
	return nil
}

// startLedgerWorkers 启动链上后台任务 + 配对后热启动与普通启动共享同一套 worker 边界。
func (node *posNode) startLedgerWorkers(ctx context.Context) {
	if node.ledger == nil {
		return
	}
	if node.hotStuff2 == nil {
		node.reportFailure(fmt.Errorf("posnode: native consensus service unavailable"))
		return
	}
	node.startWorker(func() { node.mempoolMaintenanceLoop(ctx) })
	node.startWorker(func() { node.hotStuff2.run(ctx) })
	node.startWorker(func() { node.hotStuff2SyncLoop(ctx) })
}
