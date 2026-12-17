package rpc

import (
	"encoding/json"
	"superfast-node/structure"
)

type BalanceResult struct {
	Value uint64 `json:"value"`
}

type LatestBlockhashResult struct {
	Blockhash            string `json:"blockhash"`
	Slot                 uint64 `json:"slot"`
	Height               uint64 `json:"height"`
	LastValidSlot        uint64 `json:"last_valid_slot"`
	LastValidBlockHeight uint64 `json:"last_valid_block_height"`
}

type AccountTypeResult struct {
	Address string `json:"address"`
	Exists  bool   `json:"exists"`
	Owner   string `json:"owner,omitempty"`
	Type    string `json:"type"`
}

type BlockResult struct {
	Slot                 uint64  `json:"slot"`
	Height               uint64  `json:"height,omitempty"`
	EpochID              uint64  `json:"epoch_id,omitempty"`
	Blockhash            string  `json:"blockhash,omitempty"`
	ParentSlot           uint64  `json:"parentSlot,omitempty"`
	BlockTimeUnixMilli   int64   `json:"block_time_unix_milli,omitempty"`
	StateRoot            string  `json:"state_root,omitempty"`
	EpochSnapshotRoot    string  `json:"epoch_snapshot_root,omitempty"`
	TxRoot               string  `json:"tx_root,omitempty"`
	ReceiptRoot          string  `json:"receipt_root,omitempty"`
	RewardQCRoot         string  `json:"reward_qc_root,omitempty"`
	EvidenceRoot         string  `json:"evidence_root,omitempty"`
	RewardRoot           string  `json:"reward_root,omitempty"`
	RewardQCCount        int     `json:"reward_qc_count"`
	EvidenceCount        int     `json:"evidence_count"`
	RewardCount          int     `json:"reward_count"`
	LeaderAddress        string  `json:"leader_address,omitempty"`
	LeaderAddressSource  string  `json:"leader_address_source,omitempty"`
	LeaderCommissionBps  *uint16 `json:"leader_commission_bps,omitempty"`
	LeaderStakeLamports  *uint64 `json:"leader_stake_lamports,omitempty"`
	LeaderVoteCredits    *uint64 `json:"leader_vote_credits,omitempty"`
	LeaderRewardLamports *uint64 `json:"leader_reward_lamports,omitempty"`
	Transactions         []any   `json:"transactions"`
}

// MarshalJSON 固定区块交易数组输出 + 空区块也要返回 [] 方便客户端区分无交易和 RPC 字段缺失。
func (result BlockResult) MarshalJSON() ([]byte, error) {
	type blockResultAlias BlockResult
	alias := blockResultAlias(result)
	if alias.Transactions == nil {
		alias.Transactions = []any{}
	}
	return json.Marshal(alias)
}

type TransactionDetailResult struct {
	ExecutionReceipt          *ExecutionReceiptResult `json:"execution_receipt,omitempty"`
	ExecutionStatusAvailable  bool                    `json:"execution_status_available,omitempty"`
	Signature                 string                  `json:"signature"`
	Found                     bool                    `json:"found"`
	Location                  string                  `json:"location"`
	Status                    string                  `json:"status"`
	Error                     string                  `json:"error,omitempty"`
	Sender                    string                  `json:"sender,omitempty"`
	RecentBlockhash           string                  `json:"recent_blockhash,omitempty"`
	FeeLamports               uint64                  `json:"fee_lamports"`
	BaseFeeLamports           uint64                  `json:"base_fee_lamports"`
	PrioritizationFeeLamports uint64                  `json:"prioritization_fee_lamports"`
	BurnedFeeLamports         uint64                  `json:"burned_fee_lamports"`
	LeaderFeeLamports         uint64                  `json:"leader_fee_lamports"`
	LeaderAddress             string                  `json:"leader_address,omitempty"`
	SubmitTimeUnixMilli       int64                   `json:"submit_time_unix_milli"`
	AccountAddresses          []string                `json:"account_addresses,omitempty"`
	WritableAddresses         []string                `json:"writable_addresses,omitempty"`
	InstructionCount          int                     `json:"instruction_count"`
	BlockHeight               uint64                  `json:"block_height,omitempty"`
	Slot                      uint64                  `json:"slot,omitempty"`
	Blockhash                 string                  `json:"blockhash,omitempty"`
	Finalized                 bool                    `json:"finalized"`
	TransactionBase64         string                  `json:"transaction_base64,omitempty"`
}

type AccountTransactionRecordResult struct {
	Signature           string `json:"signature"`
	Direction           string `json:"direction"`
	Kind                string `json:"kind"`
	Counterparty        string `json:"counterparty,omitempty"`
	AmountLamports      string `json:"amount_lamports"`
	BlockHeight         uint64 `json:"block_height"`
	Slot                uint64 `json:"slot"`
	Blockhash           string `json:"blockhash"`
	SubmitTimeUnixMilli int64  `json:"submit_time_unix_milli"`
	Finalized           bool   `json:"finalized"`
	Status              string `json:"status"`
	Location            string `json:"location"`
}

type AccountTransactionHistoryResult struct {
	Address    string                           `json:"address"`
	Scope      string                           `json:"scope"`
	Records    []AccountTransactionRecordResult `json:"records"`
	NextCursor string                           `json:"next_cursor,omitempty"`
	HasMore    bool                             `json:"has_more"`
}

type ContractProgramResult struct {
	Address    string `json:"address"`
	Owner      string `json:"owner"`
	Executable bool   `json:"executable"`
	Lamports   string `json:"lamports"`
	DataLength int    `json:"data_length"`
	CodeHash   string `json:"code_hash"`
	RentEpoch  uint64 `json:"rent_epoch"`
}

type ContractProgramListResult struct {
	Scope    string                  `json:"scope"`
	Programs []ContractProgramResult `json:"programs"`
}

type AssetMintStateResult struct {
	Address   string `json:"address"`
	Exists    bool   `json:"exists"`
	Owner     string `json:"owner,omitempty"`
	Kind      string `json:"kind,omitempty"`
	Decimals  uint8  `json:"decimals,omitempty"`
	Authority string `json:"authority,omitempty"`
	Supply    string `json:"supply,omitempty"`
	MaxSupply string `json:"max_supply,omitempty"`
	Name      string `json:"name,omitempty"`
	Symbol    string `json:"symbol,omitempty"`
	URI       string `json:"uri,omitempty"`
	Error     string `json:"error,omitempty"`
}

type AssetBalanceStateResult struct {
	Address string `json:"address"`
	Exists  bool   `json:"exists"`
	Owner   string `json:"owner,omitempty"`
	Mint    string `json:"mint,omitempty"`
	Amount  string `json:"amount,omitempty"`
	Error   string `json:"error,omitempty"`
}

type AssetStateResult struct {
	Program string                  `json:"program"`
	Owner   string                  `json:"owner"`
	Mint    AssetMintStateResult    `json:"mint"`
	Balance AssetBalanceStateResult `json:"balance"`
}

type TransactionSubmitResult struct {
	Signature string `json:"signature"`
}

type ValidatorInfo struct {
	ValidatorID                string           `json:"validator_id"`
	AccountAddress             string           `json:"account_address"`
	StakerAddress              string           `json:"staker_address"`
	ConsensusPublicKey         string           `json:"consensus_public_key"`
	P2PPeerID                  string           `json:"p2p_peer_id"`
	StakeLamports              uint64           `json:"stake_lamports"`
	BondedStakeLamports        uint64           `json:"bonded_stake_lamports"`
	EffectiveStakeLamports     uint64           `json:"effective_stake_lamports"`
	SelfStakeLamports          uint64           `json:"self_stake_lamports"`
	SelfPendingStakeLamports   uint64           `json:"self_pending_stake_lamports"`
	SelfUnlockingStakeLamports uint64           `json:"self_unlocking_stake_lamports"`
	UnlockEpoch                uint64           `json:"unlock_epoch"`
	UnlockUnix                 uint64           `json:"unlock_unix"`
	SelfRewardLamports         uint64           `json:"self_reward_lamports"`
	CommissionRewardLamports   uint64           `json:"commission_reward_lamports"`
	WithdrawableRewardLamports uint64           `json:"withdrawable_reward_lamports"`
	RewardWithdrawalError      string           `json:"reward_withdrawal_error,omitempty"`
	DelegatedLamports          uint64           `json:"delegated_lamports"`
	DelegatorCount             int              `json:"delegator_count"`
	Status                     string           `json:"status"`
	CommissionBps              uint16           `json:"commission_bps"`
	VoteCredits                uint64           `json:"vote_credits"`
	RewardLamports             uint64           `json:"reward_lamports"`
	LastRewardedSlot           uint64           `json:"last_rewarded_slot"`
	LastRewardEpoch            uint64           `json:"last_reward_epoch"`
	JailUntilEpoch             uint64           `json:"jail_until_epoch"`
	ActivationEpoch            uint64           `json:"activation_epoch"`
	DeactivationEpoch          uint64           `json:"deactivation_epoch"`
	LastEffectiveStakeLamports uint64           `json:"last_effective_stake_lamports"`
	LastSlashedSlot            uint64           `json:"last_slashed_slot"`
	Delegations                []DelegationInfo `json:"delegations,omitempty"`
}

type DelegationInfo struct {
	DelegatorAddress       string `json:"delegator_address"`
	ActiveStakeLamports    uint64 `json:"active_stake_lamports"`
	PendingStakeLamports   uint64 `json:"pending_stake_lamports"`
	UnlockingStakeLamports uint64 `json:"unlocking_stake_lamports"`
	TotalStakeLamports     uint64 `json:"total_stake_lamports"`
	RewardLamports         uint64 `json:"reward_lamports"`
	ActivationEpoch        uint64 `json:"activation_epoch"`
	DeactivationEpoch      uint64 `json:"deactivation_epoch"`
	UnlockEpoch            uint64 `json:"unlock_epoch"`
	UnlockUnix             uint64 `json:"unlock_unix"`
}

type ValidatorSetResult struct {
	Validators []ValidatorInfo `json:"validators"`
}

type LocalValidatorIdentityResult struct {
	NodeName                 string `json:"node_name"`
	StakerAddress            string `json:"staker_address"`
	ValidatorAddress         string `json:"validator_address"`
	ConsensusPublicKey       string `json:"consensus_public_key"`
	BLSPublicKey             string `json:"bls_public_key"`
	P2PPeerID                string `json:"p2p_peer_id"`
	RecommendedStakeLamports uint64 `json:"recommended_stake_lamports"`
	Registered               bool   `json:"registered"`
	Status                   string `json:"status"`
	ActiveStakeLamports      uint64 `json:"active_stake_lamports"`
	PendingStakeLamports     uint64 `json:"pending_stake_lamports"`
	UnlockingStakeLamports   uint64 `json:"unlocking_stake_lamports"`
	EffectiveStakeLamports   uint64 `json:"effective_stake_lamports"`
	ActivationEpoch          uint64 `json:"activation_epoch"`
	DeactivationEpoch        uint64 `json:"deactivation_epoch"`
	CurrentEpoch             uint64 `json:"current_epoch"`
	CommissionBps            uint16 `json:"commission_bps"`
	VoteCredits              uint64 `json:"vote_credits"`
	RewardLamports           uint64 `json:"reward_lamports"`
	SelfRewardLamports       uint64 `json:"self_reward_lamports"`
	CommissionRewardLamports uint64 `json:"commission_reward_lamports"`
	LastRewardedSlot         uint64 `json:"last_rewarded_slot"`
	LastRewardEpoch          uint64 `json:"last_reward_epoch"`
	LastSlashedSlot          uint64 `json:"last_slashed_slot"`
}

// PeerConnectionInfo 保存连接细节 + 让前端展示当前连通性和最近活跃时间。
type PeerConnectionInfo struct {
	Protocol               string `json:"protocol,omitempty"`
	RemoteAddress          string `json:"remote_address,omitempty"`
	ObservedRemoteAddress  string `json:"observed_remote_address,omitempty"`
	Encrypted              bool   `json:"encrypted"`
	ConnectedAtUnixMilli   int64  `json:"connected_at_unix_milli"`
	LastReadUnixMilli      int64  `json:"last_read_unix_milli"`
	LastWriteUnixMilli     int64  `json:"last_write_unix_milli"`
	LastHeartbeatUnixMilli int64  `json:"last_heartbeat_unix_milli"`
	FailureCount           uint32 `json:"failure_count"`
}

// PeerNetworkPeerResult 保存单个 peer 状态 + 让前端展示地址解析和连接结果。
type PeerNetworkPeerResult struct {
	PeerID                    string              `json:"peer_id"`
	Status                    string              `json:"status"`
	Role                      string              `json:"role"`
	Roles                     []string            `json:"roles,omitempty"`
	Capabilities              uint64              `json:"capabilities"`
	CapabilityNames           []string            `json:"capability_names,omitempty"`
	Validator                 bool                `json:"validator"`
	Connected                 bool                `json:"connected"`
	BestAddress               string              `json:"best_address,omitempty"`
	AdvertisedAddresses       []string            `json:"advertised_addresses,omitempty"`
	VerifiedAddresses         []string            `json:"verified_addresses,omitempty"`
	PreferredProtocols        []string            `json:"preferred_protocols,omitempty"`
	LatestSlot                uint64              `json:"latest_slot"`
	BlockHeight               uint64              `json:"block_height"`
	FailureCount              uint32              `json:"failure_count"`
	LastError                 string              `json:"last_error,omitempty"`
	LastSeenUnixMilli         int64               `json:"last_seen_unix_milli"`
	LastConnectedUnixMilli    int64               `json:"last_connected_unix_milli"`
	LastDisconnectedUnixMilli int64               `json:"last_disconnected_unix_milli"`
	Connection                *PeerConnectionInfo `json:"connection,omitempty"`
}

// PeerNetworkResult 保存 peer 拓扑结果 + 让前端按本地节点视角分析网络状态。
type PeerNetworkResult struct {
	LocalPeerID string                  `json:"local_peer_id"`
	Peers       []PeerNetworkPeerResult `json:"peers"`
}

type HealthResult struct {
	OK                                bool   `json:"ok"`
	HeadHeight                        uint64 `json:"head_height"`
	HeadSlot                          uint64 `json:"head_slot"`
	FinalizedHeight                   uint64 `json:"finalized_height"`
	HeadUpdatedUnixMilli              int64  `json:"head_updated_unix_milli"`
	HeadAgeMillis                     int64  `json:"head_age_millis"`
	HeadStaleThresholdMillis          int64  `json:"head_stale_threshold_millis"`
	ChainProgressing                  bool   `json:"chain_progressing"`
	TransactionSubmissionEnabled      bool   `json:"transaction_submission_enabled"`
	TransactionSubmissionReason       string `json:"transaction_submission_reason,omitempty"`
	MempoolSize                       int    `json:"mempool_size"`
	LivenessState                     string `json:"liveness_state,omitempty"`
	LivenessMode                      string `json:"liveness_mode,omitempty"`
	LivenessReason                    string `json:"liveness_reason,omitempty"`
	LivenessQuorumReady               bool   `json:"liveness_quorum_ready"`
	LivenessProductionEnabled         bool   `json:"liveness_production_enabled"`
	ReachableStakeLamports            uint64 `json:"reachable_stake_lamports"`
	RequiredStakeLamports             uint64 `json:"required_stake_lamports"`
	TotalActiveStakeLamports          uint64 `json:"total_active_stake_lamports"`
	RecentReachabilityWindowMillis    int64  `json:"recent_reachability_window_millis"`
	LastReachableStakeUpdateUnixMilli int64  `json:"last_reachable_stake_update_unix_milli"`
}

type BootstrapValidatorRegistrationRequest struct {
	ChainID               string `json:"chain_id"`
	NodeName              string `json:"node_name"`
	PeerID                string `json:"peer_id"`
	AdvertisedIP          string `json:"advertised_ip"`
	AdvertisedPort        int    `json:"advertised_port"`
	Network               string `json:"network"`
	StakerAddress         string `json:"staker_address"`
	ValidatorAddress      string `json:"validator_address"`
	ConsensusPublicKey    string `json:"consensus_public_key"`
	BLSPublicKeyBase64    string `json:"bls_public_key_base64"`
	StakeLamports         uint64 `json:"stake_lamports"`
	CommissionBps         uint16 `json:"commission_bps"`
	RegisteredAtUnixMilli int64  `json:"registered_at_unix_milli"`
	StakerSignature       string `json:"staker_signature"`
	Signature             string `json:"signature"`
}

type BootstrapRegisterValidatorResult struct {
	Accepted              bool   `json:"accepted"`
	Ready                 bool   `json:"ready"`
	ValidatorCount        int    `json:"validator_count"`
	MinValidators         int    `json:"min_validators"`
	GenesisStartUnixMilli int64  `json:"genesis_start_unix_millis,omitempty"`
	ChainIdentityHash     string `json:"chain_identity_hash,omitempty"`
	GenesisHash           string `json:"genesis_hash,omitempty"`
}

type BootstrapPeerConfigResult struct {
	PeerID       string   `json:"peer_id"`
	IP           string   `json:"ip"`
	Port         int      `json:"port"`
	Network      string   `json:"network"`
	Role         string   `json:"role,omitempty"`
	Roles        []string `json:"roles,omitempty"`
	Capabilities []string `json:"capabilities,omitempty"`
}

type BootstrapGenesisAccountResult struct {
	Address  string `json:"address,omitempty"`
	Seed     string `json:"seed,omitempty"`
	Lamports uint64 `json:"lamports"`
}

type BootstrapGenesisValidatorResult struct {
	StakerAddress      string `json:"staker_address"`
	ValidatorAddress   string `json:"validator_address"`
	ConsensusPublicKey string `json:"consensus_public_key"`
	BLSPublicKeyBase64 string `json:"bls_public_key_base64"`
	PeerID             string `json:"peer_id"`
	StakeLamports      uint64 `json:"stake_lamports"`
	CommissionBps      uint16 `json:"commission_bps,omitempty"`
}

type BootstrapGenesisResult struct {
	InitialSupplyLamports uint64                            `json:"initial_supply_lamports"`
	TreasuryAddress       string                            `json:"treasury_address,omitempty"`
	FundedAccounts        []BootstrapGenesisAccountResult   `json:"funded_accounts"`
	InitialValidators     []BootstrapGenesisValidatorResult `json:"initial_validators"`
}

type BootstrapContractDeploymentPolicyResult struct {
	AllowedDeployers             []string `json:"allowed_deployers,omitempty"`
	MinDeploymentDepositLamports uint64   `json:"min_deployment_deposit_lamports,omitempty"`
	RequireManifest              bool     `json:"require_manifest"`
	AllowUpgradeableContracts    bool     `json:"allow_upgradeable_contracts"`
}

// NetworkParameters v1 carries legacy replay/recovery settings. Version 2 also
// binds the HotStuff-2 protocol and timing assumptions to the network identity;
// older nodes must reject that version rather than join with legacy rules.
type BootstrapNetworkParametersResult struct {
	EconomicPolicy             *structure.StageEconomicPolicy `json:"economic_policy,omitempty"`
	ConsensusProtocol          string                         `json:"consensus_protocol,omitempty"`
	HotStuff2DelayMillis       int                            `json:"hotstuff2_delay_bound_millis,omitempty"`
	HotStuff2ViewTimeoutMillis int                            `json:"hotstuff2_view_timeout_millis,omitempty"`
	Version                    int                            `json:"version"`
	MultiValidatorThreshold    int                            `json:"multi_validator_threshold"`
	StakeRewardExactRatioEpoch uint64                         `json:"stake_reward_exact_ratio_epoch"`
	RecoveryEnabled            bool                           `json:"recovery_enabled"`
	GovernancePublicKeys       []string                       `json:"governance_public_keys,omitempty"`
	GovernanceThreshold        int                            `json:"governance_threshold,omitempty"`
}

type BootstrapManifestResult struct {
	NetworkParameters             *BootstrapNetworkParametersResult       `json:"network_parameters,omitempty"`
	Ready                         bool                                    `json:"ready"`
	ValidatorCount                int                                     `json:"validator_count"`
	MinValidators                 int                                     `json:"min_validators"`
	ChainID                       string                                  `json:"chain_id,omitempty"`
	ChainIdentityHash             string                                  `json:"chain_identity_hash,omitempty"`
	GenesisHash                   string                                  `json:"genesis_hash,omitempty"`
	GenesisStartUnixMilli         int64                                   `json:"genesis_start_unix_millis,omitempty"`
	SlotMillis                    int                                     `json:"slot_millis,omitempty"`
	EpochSlots                    uint64                                  `json:"epoch_slots,omitempty"`
	FinalityDepth                 uint64                                  `json:"finality_depth,omitempty"`
	TurbineFanout                 int                                     `json:"turbine_fanout,omitempty"`
	TransactionLeaderForwardSlots int                                     `json:"transaction_leader_forward_slots,omitempty"`
	TransactionForwardValidators  bool                                    `json:"transaction_forward_validators"`
	ContractDeploymentPolicy      BootstrapContractDeploymentPolicyResult `json:"contract_deployment_policy"`
	Genesis                       BootstrapGenesisResult                  `json:"genesis"`
	BootstrapPeers                []BootstrapPeerConfigResult             `json:"bootstrap_peers"`
}

type BootstrapStatusResult struct {
	Ready                 bool     `json:"ready"`
	ValidatorCount        int      `json:"validator_count"`
	MinValidators         int      `json:"min_validators"`
	RegisteredPeerIDs     []string `json:"registered_peer_ids"`
	GenesisStartUnixMilli int64    `json:"genesis_start_unix_millis,omitempty"`
	ChainIdentityHash     string   `json:"chain_identity_hash,omitempty"`
	GenesisHash           string   `json:"genesis_hash,omitempty"`
}

type ValidatorPairingResult struct {
	Enabled            bool                           `json:"enabled"`
	State              string                         `json:"state"`
	Mode               string                         `json:"mode,omitempty"`
	RPCURL             string                         `json:"rpc_url,omitempty"`
	BootstrapRPCURL    string                         `json:"bootstrap_rpc_url,omitempty"`
	ChainID            string                         `json:"chain_id,omitempty"`
	ChainIdentityHash  string                         `json:"chain_identity_hash,omitempty"`
	GenesisHash        string                         `json:"genesis_hash,omitempty"`
	NodeName           string                         `json:"node_name,omitempty"`
	NodePeerID         string                         `json:"node_peer_id,omitempty"`
	AdvertisedIP       string                         `json:"advertised_ip,omitempty"`
	AdvertisedPort     int                            `json:"advertised_port,omitempty"`
	Network            string                         `json:"network,omitempty"`
	ValidatorAddress   string                         `json:"validator_address,omitempty"`
	ConsensusAddress   string                         `json:"consensus_address,omitempty"`
	BLSPublicKey       string                         `json:"bls_public_key,omitempty"`
	RegisteredAtUnixMS int64                          `json:"registered_at_unix_millis,omitempty"`
	ExpiresAtUnixMS    int64                          `json:"expires_at_unix_millis,omitempty"`
	Completed          ValidatorPairingCompleteResult `json:"completed,omitempty"`
}

type ValidatorPairingCompleteRequest struct {
	Token                    string `json:"token"`
	StakerAddress            string `json:"staker_address"`
	ValidatorAddress         string `json:"validator_address"`
	ConsensusAddress         string `json:"consensus_address"`
	BLSPublicKey             string `json:"bls_public_key"`
	NodePeerID               string `json:"node_peer_id"`
	StakeLamports            uint64 `json:"stake_lamports"`
	Signature                string `json:"signature"`
	BootstrapStakerSignature string `json:"bootstrap_staker_signature,omitempty"`
}

type ValidatorPairingCompleteResult struct {
	State                    string `json:"state,omitempty"`
	StakerAddress            string `json:"staker_address,omitempty"`
	ValidatorAddress         string `json:"validator_address,omitempty"`
	ConsensusAddress         string `json:"consensus_address,omitempty"`
	BLSPublicKey             string `json:"bls_public_key,omitempty"`
	NodePeerID               string `json:"node_peer_id,omitempty"`
	StakeLamports            uint64 `json:"stake_lamports,omitempty"`
	Signature                string `json:"signature,omitempty"`
	BootstrapStakerSignature string `json:"bootstrap_staker_signature,omitempty"`
	ConfigUpdated            bool   `json:"config_updated"`
	RestartRequired          bool   `json:"restart_required"`
	ActivationStarted        bool   `json:"activation_started,omitempty"`
	ActivationError          string `json:"activation_error,omitempty"`
	ConfigPath               string `json:"config_path,omitempty"`
	ActivationNote           string `json:"activation_note,omitempty"`
}
