package posnode

import (
	"fmt"
	"log/slog"
	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/database"
)

func (node *posNode) openLedger() (openErr error) {
	db, err := database.OpenStore(database.DatabaseConfig{
		Path:       node.config.DataPath,
		Engine:     database.EnginePebble,
		WAL:        true,
		SyncWrites: node.config.ConsensusProtocol == consensus.HotStuff2Protocol,
	})
	if err != nil {
		return fmt.Errorf("posnode: open blockchain database: %w", err)
	}
	node.db = db
	defer func() {
		if openErr != nil {
			_ = db.Close()
			node.db = nil
			node.ledger = nil
		}
	}()
	genesisConfig, err := node.blockchainGenesisConfig()
	if err != nil {
		return err
	}
	ledger, err := blockchain.LoadOrCreateLedgerWithConfig(db, genesisConfig, blockchain.LedgerConfig{
		FinalityDepth:        node.config.FinalityDepth,
		DisableStateRecovery: node.config.DisableStateRecovery,
	})
	if err != nil {
		return fmt.Errorf("posnode: load blockchain ledger: %w", err)
	}
	node.ledger = ledger
	node.ledger.SetLogger(node.logger)
	if err := node.ensureStakePayoutSchedule(); err != nil {
		return err
	}
	head := ledger.Head()
	node.blockhashQueue, err = restoreRecentBlockhashQueue(ledger)
	if err != nil {
		return fmt.Errorf("posnode: init blockhash queue: %w", err)
	}
	if err := node.loadMempool(); err != nil {
		return err
	}
	node.logger.Info("posnode ledger ready",
		slog.String("chain_id", node.config.ChainID),
		slog.String("chain_identity_hash", node.config.ChainIdentityHash),
		slog.String("genesis_hash", node.config.GenesisHash),
		slog.Uint64("height", head.Height),
		slog.Uint64("slot", head.Slot),
		slog.String("block_hash", head.BlockHash.String()),
		slog.String("state_root", head.StateRoot.String()),
		slog.Int("mempool", node.pendingCount()),
	)
	return nil
}

func (node *posNode) blockchainGenesisConfig() (blockchain.GenesisConfig, error) {
	return buildBlockchainGenesisConfig(node.config)
}
