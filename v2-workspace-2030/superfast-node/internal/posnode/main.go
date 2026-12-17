package posnode

import (
	"context"
	"log/slog"
	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/internal/committeeview"
	"superfast-node/internal/lifecycle"
	"superfast-node/internal/txpool"
	"superfast-node/p2p"
	"superfast-node/rpc"
	"superfast-node/runtime"
	"superfast-node/structure"
	"sync"
	"sync/atomic"
	"time"
)

const (
	protocolNetworkID      = "pos-localnet"
	posNodeSoftwareVersion = "superfast-node/0.1.0"
	defaultConsensusQuorum = 2
	defaultTimeoutQuorum   = 2
)

type posNode struct {
	committee            committeeview.View
	pendingInit          sync.Mutex
	rpcSubmitMutex       sync.Mutex
	preflightPoints      pendingPreflightCheckpoints
	evmHistory           evmHistoryCache
	pending              *txpool.Pool
	workers              lifecycle.Group
	terminalErrors       chan error
	hotStuff2            *hotStuff2Driver
	mutex                sync.Mutex
	runtimeTransition    sync.Mutex
	config               nodeConfig
	logger               *slog.Logger
	startedAt            time.Time
	runtimeContext       context.Context
	host                 *p2p.Host
	rpcServer            *rpc.Server
	bootstrapCoordinator *bootstrapCoordinator
	db                   database.ManagedStore
	ledger               *blockchain.Ledger
	executor             runtime.FixedExecutor
	peerKeyPair          rawKeyPair
	stakerAddress        structure.PublicKey
	stakerKeyPair        structure.SuperfastKeyPair
	validatorKeyPair     structure.SuperfastKeyPair
	consensusKeyPair     structure.SuperfastKeyPair
	blsKeyPair           consensus.BLSKeyPair
	blockhashQueue       structure.BlockhashQueue

	rejectedTransactions      map[string]rejectedTransactionStatus
	metrics                   nodeMetrics
	livenessGate              livenessGateJSON
	registeredSelf            bool
	knownPeerIDs              []string
	bootstrapManifestApplied  bool
	validatorPairing          *validatorPairingSession
	pairingActivationRunning  bool
	nextRPCForwardPeer        atomic.Uint64
	rpcForwardFanoutLimiter   chan struct{}
	livenessQuorumReadySince  time.Time
	livenessQuorumFingerprint string
	transactionForwardLimiter chan struct{}
}

type rawKeyPair struct {
	publicKey  []byte
	privateKey []byte
	peerID     string
}

type localValidatorKeyPairs struct {
	stakerAddress structure.PublicKey
	staker        structure.SuperfastKeyPair
	validator     structure.SuperfastKeyPair
	consensus     structure.SuperfastKeyPair
	bls           consensus.BLSKeyPair
}
