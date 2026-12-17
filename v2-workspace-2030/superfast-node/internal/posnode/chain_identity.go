package posnode

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"sort"
	"strings"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
	"superfast-node/utils"
)

type chainIdentityPayload struct {
	EconomicPolicyHash            string `json:"economic_policy_hash,omitempty"`
	ConsensusProtocol             string `json:"consensus_protocol,omitempty"`
	IssuanceRule                  string `json:"issuance_rule,omitempty"`
	ContractVirtualMachine        string `json:"contract_virtual_machine"`
	HotStuff2DelayMillis          int    `json:"hotstuff2_delay_bound_millis,omitempty"`
	HotStuff2ViewTimeoutMillis    int    `json:"hotstuff2_view_timeout_millis,omitempty"`
	ChainID                       string `json:"chain_id"`
	GenesisHash                   string `json:"genesis_hash"`
	GenesisStartMs                int64  `json:"genesis_start_unix_millis"`
	SlotMillis                    int    `json:"slot_millis"`
	EpochSlots                    uint64 `json:"epoch_slots"`
	FinalityDepth                 uint64 `json:"finality_depth"`
	MultiValidatorThreshold       int    `json:"multi_validator_threshold"`
	TurbineFanout                 int    `json:"turbine_fanout"`
	TransactionLeaderForwardSlots int    `json:"transaction_leader_forward_slots"`
	TransactionForwardValidators  bool   `json:"transaction_forward_validators"`
	ProgramExecutionPolicy        string `json:"program_execution_policy"`
	ContractDeploymentPolicy      string `json:"contract_deployment_policy"`
}

func enrichNodeChainIdentity(config nodeConfig) (nodeConfig, error) {
	genesisConfig, err := buildBlockchainGenesisConfig(config)
	if err != nil {
		return nodeConfig{}, err
	}
	_, head, err := blockchain.BuildGenesisState(genesisConfig)
	if err != nil {
		return nodeConfig{}, fmt.Errorf("posnode: build chain identity genesis: %w", err)
	}
	programExecutionPolicy, err := defaultProgramExecutionPolicyFingerprint()
	if err != nil {
		return nodeConfig{}, err
	}
	identityPayload := chainIdentityPayload{
		ConsensusProtocol:             config.ConsensusProtocol,
		ContractVirtualMachine:        "evm-cancun-only-v3-authenticated-receipts",
		HotStuff2DelayMillis:          config.HotStuff2DelayMillis,
		HotStuff2ViewTimeoutMillis:    config.HotStuff2ViewTimeoutMillis,
		ChainID:                       config.ChainID,
		GenesisHash:                   head.BlockHash.String(),
		GenesisStartMs:                config.GenesisStartMs,
		SlotMillis:                    config.SlotMillis,
		EpochSlots:                    config.EpochSlots,
		FinalityDepth:                 config.FinalityDepth,
		MultiValidatorThreshold:       config.ConsensusPolicy.MultiValidatorThreshold,
		TurbineFanout:                 config.TurbineFanout,
		TransactionLeaderForwardSlots: config.TransactionLeaderForwardSlots,
		TransactionForwardValidators:  config.forwardTransactionsToValidators(),
		ProgramExecutionPolicy:        programExecutionPolicy,
		ContractDeploymentPolicy:      contractDeploymentPolicyFingerprint(config.ContractDeploymentPolicy),
	}
	if config.ConsensusProtocol == consensus.HotStuff2Protocol {
		config.EconomicPolicy = config.EconomicPolicy.Normalize()
		if err := config.EconomicPolicy.Validate(); err != nil {
			return nodeConfig{}, err
		}
		identityPayload.EconomicPolicyHash = config.EconomicPolicy.Hash().String()
		identityPayload.IssuanceRule = structure.HotStuff2IssuanceRuleID
	}
	identityBytes, err := json.Marshal(identityPayload)
	if err != nil {
		return nodeConfig{}, fmt.Errorf("posnode: marshal chain identity: %w", err)
	}
	identityHash, err := structure.NewHash(utils.SHA256(identityBytes))
	if err != nil {
		return nodeConfig{}, fmt.Errorf("posnode: hash chain identity: %w", err)
	}
	dataRootPath := strings.TrimSpace(config.DataRootPath)
	if dataRootPath == "" {
		dataRootPath = strings.TrimSpace(config.DataPath)
	}
	config.DataRootPath = filepath.Clean(dataRootPath)
	config.DataPath = resolveChainDataPath(config.DataRootPath, identityHash.String())
	config.GenesisHash = identityPayload.GenesisHash
	config.ChainIdentityHash = identityHash.String()
	config.P2PNetworkID = identityHash.String()
	return config, nil
}

func contractDeploymentPolicyFingerprint(config contractDeploymentPolicyConfig) string {
	requireManifest := false
	if config.RequireManifest != nil {
		requireManifest = *config.RequireManifest
	}
	allowUpgradeable := false
	if config.AllowUpgradeableContracts != nil {
		allowUpgradeable = *config.AllowUpgradeableContracts
	}
	deployers := make([]string, 0, len(config.ResolvedAllowedDeployers))
	for _, deployer := range config.ResolvedAllowedDeployers {
		deployers = append(deployers, deployer.String())
	}
	sort.Strings(deployers)
	return fmt.Sprintf(
		"contract_deployment_policy_v1|min_deposit=%d|require_manifest=%t|allow_upgradeable=%t|deployers=%s",
		config.MinDeploymentDepositLamports,
		requireManifest,
		allowUpgradeable,
		strings.Join(deployers, ","),
	)
}

func resolveChainDataPath(dataRootPath string, chainIdentityHash string) string {
	return filepath.Join(filepath.Clean(dataRootPath), "chains", chainIdentityHash)
}

func buildBlockchainGenesisConfig(config nodeConfig) (blockchain.GenesisConfig, error) {
	programExecutionPolicy, err := defaultProgramExecutionPolicyFingerprint()
	if err != nil {
		return blockchain.GenesisConfig{}, err
	}
	genesis := blockchain.GenesisConfig{
		HotStuff2Issuance:      config.ConsensusProtocol == consensus.HotStuff2Protocol,
		ChainID:                config.ChainID,
		InitialSupplyLamports:  config.Genesis.InitialSupplyLamports,
		ProgramExecutionPolicy: programExecutionPolicy,
		FundedAccounts:         make([]blockchain.GenesisAccount, 0, len(config.Genesis.FundedAccounts)),
		InitialValidators:      make([]blockchain.GenesisValidator, 0, len(config.Genesis.InitialValidators)),
	}
	if config.ConsensusProtocol == consensus.HotStuff2Protocol {
		policy := config.EconomicPolicy.Normalize()
		if err := policy.Validate(); err != nil {
			return blockchain.GenesisConfig{}, err
		}
		genesis.EconomicPolicy = &policy
		genesis.GenesisTimestampUnixMilli = config.GenesisStartMs
	}
	if config.Genesis.TreasuryAddress != "" {
		treasuryAddress, err := structure.PublicKeyFromBase58(config.Genesis.TreasuryAddress)
		if err != nil {
			return blockchain.GenesisConfig{}, fmt.Errorf("posnode: decode genesis treasury address: %w", err)
		}
		genesis.TreasuryAddress = treasuryAddress
	}
	for _, account := range config.Genesis.FundedAccounts {
		address, err := genesisPublicKeyFromAddressOrSeed(account.Address, account.Seed, "funded account")
		if err != nil {
			return blockchain.GenesisConfig{}, err
		}
		genesis.FundedAccounts = append(genesis.FundedAccounts, blockchain.GenesisAccount{
			Address:  address,
			Lamports: account.Lamports,
		})
	}
	for _, validator := range config.Genesis.InitialValidators {
		stakerAddress, err := genesisPublicKeyFromAddressOrSeed(validator.StakerAddress, validator.StakerSeed, "validator staker")
		if err != nil {
			return blockchain.GenesisConfig{}, err
		}
		validatorAddress, err := genesisPublicKeyFromAddressOrSeed(validator.ValidatorAddress, validator.ValidatorSeed, "validator account")
		if err != nil {
			return blockchain.GenesisConfig{}, err
		}
		consensusPublicKey, err := genesisPublicKeyFromAddressOrSeed(validator.ConsensusPublicKey, validator.ConsensusSeed, "validator consensus")
		if err != nil {
			return blockchain.GenesisConfig{}, err
		}
		blsPublicKey, err := genesisBLSPublicKey(validator.BLSPublicKeyBase64, validator.ConsensusSeed)
		if err != nil {
			return blockchain.GenesisConfig{}, err
		}
		genesis.InitialValidators = append(genesis.InitialValidators, blockchain.GenesisValidator{
			StakerAddress:      stakerAddress,
			ValidatorAddress:   validatorAddress,
			ConsensusPublicKey: consensusPublicKey,
			BLSPublicKey:       blsPublicKey,
			P2PPeerID:          validator.PeerID,
			StakeLamports:      validator.StakeLamports,
			CommissionBps:      validator.CommissionBps,
		})
	}
	return genesis, nil
}

func defaultProgramExecutionPolicyFingerprint() (string, error) {
	policy, err := runtimepkg.NewDefaultProgramExecutionPolicy(structure.DefaultBuiltinProgramIDs)
	if err != nil {
		return "", fmt.Errorf("posnode: program execution policy: %w", err)
	}
	return policy.Fingerprint(), nil
}
