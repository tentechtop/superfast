package rpc

import (
	"context"
	"encoding/json"
)

const (
	MethodGetBalance                 = "getBalance"
	MethodGetAccountType             = "getAccountType"
	MethodGetAccountInfo             = "getAccountInfo"
	MethodGetLatestBlockhash         = "getLatestBlockhash"
	MethodSendTransaction            = "sendTransaction"
	MethodSimulateTransaction        = "simulateTransaction"
	MethodGetBlock                   = "getBlock"
	MethodGetTransaction             = "getTransaction"
	MethodGetAddressTransactions     = "getAddressTransactions"
	MethodGetContractPrograms        = "getContractPrograms"
	MethodGetAssetState              = "getAssetState"
	MethodTreasuryTransfer           = "treasuryTransfer"
	MethodTransfer                   = "transfer"
	MethodRegisterValidator          = "registerValidator"
	MethodRegisterValidatorIdentity  = "registerValidatorIdentity"
	MethodStake                      = "stake"
	MethodUnstake                    = "unstake"
	MethodSlashValidator             = "slashValidator"
	MethodJailValidator              = "jailValidator"
	MethodGetLocalValidatorIdentity  = "getLocalValidatorIdentity"
	MethodGetValidatorSet            = "getValidatorSet"
	MethodGetNodeStatus              = "getNodeStatus"
	MethodGetPeerNetwork             = "getPeerNetwork"
	MethodGetConsensusStatus         = "getConsensusStatus"
	MethodGetMetrics                 = "getMetrics"
	MethodGetHealth                  = "getHealth"
	MethodGetValidatorPairing        = "getValidatorPairing"
	MethodCompleteValidatorPairing   = "completeValidatorPairing"
	MethodBootstrapRegisterValidator = "bootstrapRegisterValidator"
	MethodGetBootstrapManifest       = "getBootstrapManifest"
	MethodGetBootstrapStatus         = "getBootstrapStatus"
)

// LedgerBackend 定义链业务后端 + 让 RPC 层只负责协议转换和参数校验。
type LedgerBackend interface {
	GetBalance(ctx context.Context, address string) (BalanceResult, error)
	GetLatestBlockhash(ctx context.Context) (LatestBlockhashResult, error)
	SendTransaction(ctx context.Context, encodedTransaction string) (string, error)
	GetBlock(ctx context.Context, slot uint64) (BlockResult, error)
}

type TreasuryTransferBackend interface {
	TreasuryTransfer(ctx context.Context, destination string, lamports uint64) (string, error)
}

type TransferBackend interface {
	Transfer(ctx context.Context, sourceSeed string, destination string, lamports uint64) (string, error)
}

type AccountTypeBackend interface {
	GetAccountType(ctx context.Context, address string) (AccountTypeResult, error)
}

type TransactionLookupBackend interface {
	GetTransaction(ctx context.Context, signature string) (TransactionDetailResult, error)
}

type AccountHistoryBackend interface {
	GetAddressTransactions(ctx context.Context, address string, cursor string, limit int) (AccountTransactionHistoryResult, error)
}

type ContractProgramBackend interface {
	GetContractPrograms(ctx context.Context, limit int) (ContractProgramListResult, error)
}

type AssetStateBackend interface {
	GetAssetState(ctx context.Context, program string, owner string) (AssetStateResult, error)
}

type ValidatorJoinBackend interface {
	RegisterValidator(ctx context.Context, stakerSeed string, validatorSeed string, consensusSeed string, peerID string, stakeLamports uint64) (string, error)
	RegisterValidatorIdentity(ctx context.Context, stakerSeed string, validatorAddress string, consensusPublicKey string, blsPublicKey string, peerID string, stakeLamports uint64) (string, error)
	Stake(ctx context.Context, stakerSeed string, validatorAddress string, lamports uint64) (string, error)
	Unstake(ctx context.Context, stakerSeed string, validatorAddress string, lamports uint64, unlockEpoch uint64) (string, error)
}

type LocalValidatorIdentityBackend interface {
	GetLocalValidatorIdentity(ctx context.Context) (LocalValidatorIdentityResult, error)
}

type PunishmentBackend interface {
	SlashValidator(ctx context.Context, stakerSeed string, validatorAddress string, lamports uint64) (string, error)
	JailValidator(ctx context.Context, stakerSeed string, validatorAddress string, jailUntilEpoch uint64) (string, error)
}

type ValidatorSetBackend interface {
	GetValidatorSet(ctx context.Context) (ValidatorSetResult, error)
}

type NodeStatusBackend interface {
	GetNodeStatus(ctx context.Context) (any, error)
	GetHealth(ctx context.Context) (HealthResult, error)
}

// PeerNetworkBackend 定义 peer 拓扑后端 + 让钱包区分已发现地址和当前连接。
type PeerNetworkBackend interface {
	GetPeerNetwork(ctx context.Context) (PeerNetworkResult, error)
}

type ConsensusStatusBackend interface {
	GetConsensusStatus(ctx context.Context) (any, error)
}

type MetricsBackend interface {
	GetMetrics(ctx context.Context) (any, error)
}

type ValidatorPairingBackend interface {
	GetValidatorPairing(ctx context.Context) (ValidatorPairingResult, error)
	CompleteValidatorPairing(ctx context.Context, request ValidatorPairingCompleteRequest) (ValidatorPairingCompleteResult, error)
}

type BootstrapBackend interface {
	BootstrapRegisterValidator(ctx context.Context, request BootstrapValidatorRegistrationRequest) (BootstrapRegisterValidatorResult, error)
	GetBootstrapManifest(ctx context.Context) (BootstrapManifestResult, error)
	GetBootstrapStatus(ctx context.Context) (BootstrapStatusResult, error)
}

type PublicRPCForwardBackend interface {
	ForwardPublicRPC(ctx context.Context, method string, params json.RawMessage) (json.RawMessage, *Error, error)
}

type BootstrapNodeBackend interface {
	BootstrapBackend
	PublicRPCForwardBackend
	NodeStatusBackend
	PeerNetworkBackend
}
