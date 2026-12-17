package consensus

import (
	"bytes"
	"context"
	"fmt"
	"sort"
	"time"

	"superfast-node/runtime"
	"superfast-node/structure"
	"superfast-node/utils"
)

const (
	MaxProposalTransactions = 8192
	// Bound larger batches to amortize authenticated propagation and durable
	// consensus journals. The per-transaction limit, metering and fees remain
	// unchanged; all validators must use the same block limits.
	MaxBlockComputeUnits = structure.MaxComputeUnitsPerTransaction * 20
	// MaxBlockCostUnits 与当前执行器的确定性成本计量一致 + 独立成本模型上线前不允许绕过计算上限。
	MaxBlockCostUnits = MaxBlockComputeUnits
)

// BlockHeader 描述 PoS 区块头 + 补齐 QC、epoch、leader 签名所需字段。
type BlockHeader struct {
	ConsensusProtocol  string `json:"consensus_protocol,omitempty"`
	ChainID            string
	Slot               uint64
	Height             uint64
	ParentHash         structure.Hash
	PreviousQCHash     structure.Hash
	TimeoutQCHash      structure.Hash
	LeaderID           ValidatorID
	EpochID            uint64
	EpochSnapshotRoot  structure.Hash
	TxRoot             structure.Hash
	ReceiptRoot        structure.Hash
	RewardQCRoot       structure.Hash
	EvidenceRoot       structure.Hash
	RewardRoot         structure.Hash
	StateRoot          structure.Hash
	AccountRoot        structure.Hash
	TimestampUnixMilli int64
}

// BlockProposal 描述区块提案 + 由 leader 对 header 签名后广播。
type BlockProposal struct {
	HotStuff2Rewards []HotStuff2CommitProof `json:"hotstuff2_rewards,omitempty"`
	Header           BlockHeader
	Transactions     []structure.Transaction
	RewardQCs        []QuorumCertificate
	TimeoutQC        *QuorumCertificate
	Evidence         []SlashingEvidence
	Rewards          []BlockReward
	LeaderSignature  structure.Signature
}

// BlockProductionResult 描述本地出块结果 + 将未入块失败交易返回给节点清理 mempool。
type BlockProductionResult struct {
	TransactionOutcomes  []structure.TransactionOutcome
	Proposal             BlockProposal
	State                ChainState
	RejectedTransactions []RejectedTransaction
}

// ChainState 保存本地账户状态 + 单进程测试中代替数据库快照。
type ChainState struct {
	Accounts []structure.AddressedAccount
}

// BlockProducer 生产区块 + 只依赖 runtime 执行接口和本地账户快照。
type BlockProducer struct {
	ProofVerifier            *HotStuff2ProofVerifier
	ConsensusProtocol        string
	ChainID                  string
	Executor                 runtime.TransactionExecutor
	ParallelExecutionWorkers int
}

// ProposalVerifier 验证区块 + 验签、leader、交易执行和状态根必须全部通过。
type ProposalVerifier struct {
	ProofVerifier            *HotStuff2ProofVerifier
	ConsensusProtocol        string
	ChainID                  string
	Executor                 runtime.TransactionExecutor
	ParallelExecutionWorkers int
}

// ProduceBlock 生产区块 + 执行成功交易进入区块并更新状态根。
func (producer BlockProducer) ProduceBlock(
	contextValue context.Context,
	request ProduceBlockRequest,
) (BlockProposal, ChainState, error) {
	result, err := producer.ProduceBlockWithReport(contextValue, request)
	if err != nil {
		return BlockProposal{}, ChainState{}, err
	}
	return result.Proposal, result.State, nil
}

func (producer BlockProducer) ProduceBlockWithReport(
	contextValue context.Context,
	request ProduceBlockRequest,
) (BlockProductionResult, error) {
	request.ConsensusProtocol = producer.ConsensusProtocol
	if request.TimestampUnixMilli == 0 {
		request.TimestampUnixMilli = time.Now().UnixMilli()
	}
	if err := request.validate(); err != nil {
		return BlockProductionResult{}, err
	}
	if producer.Executor == nil {
		return BlockProductionResult{}, fmt.Errorf("consensus: nil transaction executor")
	}
	transactions, _, _, err := selectBlockTransactionPrefix(request.Transactions, MaxProposalTransactions, proposalProgramBudget(producer.ConsensusProtocol, request.ParentState, request.Transactions))
	if err != nil {
		return BlockProductionResult{}, err
	}

	executionOutput, err := executeTransactionsParallel(contextValue, parallelExecutionInput{
		StrictValidatorRegistration: producer.ConsensusProtocol == HotStuff2Protocol,
		BlockHashes:                 request.BlockHashes,
		ChainID:                     producer.ChainID,
		BlockTimestampUnix:          request.TimestampUnixMilli / 1000,
		MinimumUnbondSeconds:        minimumUnbondSeconds(producer.ConsensusProtocol, request.RewardConfig),
		BlockHeight:                 request.Height,
		Slot:                        request.Slot,
		Epoch:                       request.EpochSnapshot.EpochID,
		Transactions:                transactions,
		State:                       request.ParentState,
		BlockhashQueue:              request.BlockhashQueue,
		ProcessedTxIDs:              cloneProcessedTransactionIDs(request.ProcessedTxIDs),
		Executor:                    producer.Executor,
		MaxIncludedCount:            MaxProposalTransactions,
		WorkerCount:                 producer.ParallelExecutionWorkers,
		RejectFailed:                false,
		MarkIncluded:                true,
		FailureLabel:                "produce",
		ExecutionMode:               runtime.ExecutionModeFixedInstruction,
	})
	if err != nil {
		return BlockProductionResult{}, err
	}
	nextState := executionOutput.State
	includedTransactions := executionOutput.Transactions
	receipts := executionOutput.Receipts
	feeDetails := executionOutput.FeeDetails
	leaderID, err := request.Schedule.LeaderForSlot(request.Slot)
	if err != nil {
		return BlockProductionResult{}, err
	}
	leader, exists := request.EpochSnapshot.ValidatorByID(leaderID)
	if !exists {
		return BlockProductionResult{}, fmt.Errorf("consensus: block leader not in epoch snapshot")
	}
	nextState, rewards, err := ApplyBlockRewards(nextState, BlockRewardInput{
		ChainID:                   producer.ChainID,
		ProofVerifier:             producer.ProofVerifier,
		ConsensusProtocol:         producer.ConsensusProtocol,
		TimestampUnixMilli:        request.TimestampUnixMilli,
		GenesisTimestampUnixMilli: request.GenesisTimestampUnixMilli,
		HotStuff2Rewards:          request.HotStuff2Rewards,
		Slot:                      request.Slot,
		ParentSlot:                request.ParentSlot,
		Height:                    request.Height,
		EpochID:                   request.EpochSnapshot.EpochID,
		EpochSnapshot:             request.EpochSnapshot,
		Schedule:                  request.Schedule,
		Leader:                    leader,
		FeeDetails:                feeDetails,
		RewardQCs:                 request.RewardQCs,
		Evidence:                  request.Evidence,
		ProofSnapshots:            request.ProofSnapshots,
		Config:                    request.RewardConfig,
	})
	if err != nil {
		return BlockProductionResult{}, err
	}

	header, err := buildProposalHeader(producer.ChainID, request, includedTransactions, receipts, rewards, nextState)
	if err != nil {
		return BlockProductionResult{}, err
	}
	signData, err := header.SignBytes()
	if err != nil {
		return BlockProductionResult{}, err
	}
	signature, err := request.LeaderKeyPair.Sign(signData)
	if err != nil {
		return BlockProductionResult{}, fmt.Errorf("consensus: sign proposal: %w", err)
	}
	proposal := BlockProposal{
		HotStuff2Rewards: append([]HotStuff2CommitProof(nil), request.HotStuff2Rewards...),
		Header:           header,
		Transactions:     includedTransactions,
		RewardQCs:        append([]QuorumCertificate(nil), request.RewardQCs...),
		Evidence:         append([]SlashingEvidence(nil), request.Evidence...),
		Rewards:          append([]BlockReward(nil), rewards...),
		LeaderSignature:  signature,
	}
	if request.TimeoutQC != nil {
		timeoutQC := *request.TimeoutQC
		proposal.TimeoutQC = &timeoutQC
	}
	return BlockProductionResult{
		Proposal:             proposal,
		State:                nextState,
		RejectedTransactions: executionOutput.RejectedTransactions,
		TransactionOutcomes:  executionOutput.Outcomes,
	}, nil
}

// VerifyProposal 验证提案 + 复算执行结果后返回提案落地后的状态。
type BlockVerificationResult struct {
	State               ChainState
	TransactionOutcomes []structure.TransactionOutcome
}

func (verifier ProposalVerifier) VerifyProposal(contextValue context.Context, request VerifyProposalRequest) (ChainState, error) {
	report, err := verifier.VerifyProposalWithReport(contextValue, request)
	return report.State, err
}

func (verifier ProposalVerifier) VerifyProposalWithReport(
	contextValue context.Context,
	request VerifyProposalRequest,
) (BlockVerificationResult, error) {
	if request.Proposal.Header.ConsensusProtocol != verifier.ConsensusProtocol {
		return BlockVerificationResult{}, fmt.Errorf("consensus: block protocol does not match verifier")
	}
	if err := request.validate(); err != nil {
		return BlockVerificationResult{}, err
	}
	if verifier.Executor == nil {
		return BlockVerificationResult{}, fmt.Errorf("consensus: nil transaction executor")
	}
	if request.Proposal.Header.ChainID != verifier.ChainID {
		return BlockVerificationResult{}, fmt.Errorf("consensus: invalid chain id")
	}
	if err := request.Proposal.VerifyLeaderSignature(request.Leader.ConsensusPublicKey); err != nil {
		return BlockVerificationResult{}, err
	}
	leaderID, err := request.Schedule.LeaderForSlot(request.Proposal.Header.Slot)
	if err != nil {
		return BlockVerificationResult{}, err
	}
	if leaderID != request.Proposal.Header.LeaderID || leaderID != request.Leader.ValidatorID {
		return BlockVerificationResult{}, fmt.Errorf("consensus: proposal leader mismatch")
	}
	if err := validateBlockTransactionResources(request.Proposal.Transactions, proposalProgramBudget(verifier.ConsensusProtocol, request.ParentState, request.Proposal.Transactions)); err != nil {
		return BlockVerificationResult{}, err
	}

	executionOutput, err := executeTransactionsParallel(contextValue, parallelExecutionInput{
		StrictValidatorRegistration: verifier.ConsensusProtocol == HotStuff2Protocol,
		BlockHashes:                 request.BlockHashes,
		ChainID:                     verifier.ChainID,
		BlockTimestampUnix:          request.Proposal.Header.TimestampUnixMilli / 1000,
		MinimumUnbondSeconds:        minimumUnbondSeconds(verifier.ConsensusProtocol, request.RewardConfig),
		BlockHeight:                 request.Proposal.Header.Height,
		Slot:                        request.Proposal.Header.Slot,
		Epoch:                       request.EpochSnapshot.EpochID,
		Transactions:                request.Proposal.Transactions,
		State:                       request.ParentState,
		BlockhashQueue:              request.BlockhashQueue,
		ProcessedTxIDs:              cloneProcessedTransactionIDs(request.ProcessedTxIDs),
		Executor:                    verifier.Executor,
		MaxIncludedCount:            len(request.Proposal.Transactions),
		WorkerCount:                 verifier.ParallelExecutionWorkers,
		RejectFailed:                true,
		MarkIncluded:                false,
		FailureLabel:                "proposal",
		ExecutionMode:               runtime.ExecutionModeFixedInstruction,
	})
	if err != nil {
		return BlockVerificationResult{}, err
	}
	nextState := executionOutput.State
	receipts := executionOutput.Receipts
	feeDetails := executionOutput.FeeDetails
	nextState, rewards, err := ApplyBlockRewards(nextState, BlockRewardInput{
		ChainID:                   verifier.ChainID,
		ProofVerifier:             verifier.ProofVerifier,
		ConsensusProtocol:         verifier.ConsensusProtocol,
		TimestampUnixMilli:        request.Proposal.Header.TimestampUnixMilli,
		GenesisTimestampUnixMilli: request.GenesisTimestampUnixMilli,
		HotStuff2Rewards:          request.Proposal.HotStuff2Rewards,
		Slot:                      request.Proposal.Header.Slot,
		ParentSlot:                request.ParentSlot,
		Height:                    request.Proposal.Header.Height,
		EpochID:                   request.EpochSnapshot.EpochID,
		EpochSnapshot:             request.EpochSnapshot,
		Schedule:                  request.Schedule,
		Leader:                    request.Leader,
		FeeDetails:                feeDetails,
		RewardQCs:                 request.Proposal.RewardQCs,
		Evidence:                  request.Proposal.Evidence,
		ProofSnapshots:            request.ProofSnapshots,
		Config:                    request.RewardConfig,
	})
	if err != nil {
		return BlockVerificationResult{}, err
	}
	if err := verifyProposalRoots(request.Proposal, receipts, rewards, nextState); err != nil {
		return BlockVerificationResult{}, err
	}
	return BlockVerificationResult{State: nextState, TransactionOutcomes: executionOutput.Outcomes}, nil
}

// Hash 计算提案哈希 + 使用区块头签名字节作为唯一输入。
func (proposal BlockProposal) Hash() (structure.Hash, error) {
	signBytes, err := proposal.Header.SignBytes()
	if err != nil {
		return structure.Hash{}, err
	}
	return structure.NewHash(utils.SHA256(signBytes))
}

// VerifyLeaderSignature 校验 leader 签名 + 防止非 leader 伪造区块。
func (proposal BlockProposal) VerifyLeaderSignature(publicKey structure.PublicKey) error {
	signBytes, err := proposal.Header.SignBytes()
	if err != nil {
		return err
	}
	if !structure.VerifyMessageSignature(publicKey, signBytes, proposal.LeaderSignature) {
		return fmt.Errorf("consensus: invalid leader signature")
	}
	return nil
}

// SignBytes 构造区块头签名数据 + 固定字段顺序保证跨节点一致。
func (header BlockHeader) SignBytes() ([]byte, error) {
	if stringsTrimmedEmpty(header.ChainID) {
		return nil, fmt.Errorf("consensus: chain id is empty")
	}
	encoded := make([]byte, 0, 256)
	encoded = append(encoded, []byte(header.ChainID)...)
	encoded = appendUint64ForHash(encoded, header.Slot)
	encoded = appendUint64ForHash(encoded, header.Height)
	encoded = append(encoded, header.ParentHash[:]...)
	encoded = append(encoded, header.PreviousQCHash[:]...)
	encoded = append(encoded, header.TimeoutQCHash[:]...)
	encoded = append(encoded, []byte(header.LeaderID)...)
	encoded = appendUint64ForHash(encoded, header.EpochID)
	encoded = append(encoded, header.EpochSnapshotRoot[:]...)
	encoded = append(encoded, header.TxRoot[:]...)
	encoded = append(encoded, header.ReceiptRoot[:]...)
	encoded = append(encoded, header.RewardQCRoot[:]...)
	encoded = append(encoded, header.EvidenceRoot[:]...)
	encoded = append(encoded, header.RewardRoot[:]...)
	encoded = append(encoded, header.StateRoot[:]...)
	encoded = append(encoded, header.AccountRoot[:]...)
	encoded = appendUint64ForHash(encoded, uint64(header.TimestampUnixMilli))
	if header.ConsensusProtocol != "" {
		if header.ConsensusProtocol != HotStuff2Protocol {
			return nil, fmt.Errorf("consensus: unsupported block protocol")
		}
		encoded = append(encoded, []byte("\x00superfast.consensus.protocol\x00"+header.ConsensusProtocol)...)
	}
	return encoded, nil
}

type ProduceBlockRequest struct {
	ProcessedTxIDs            map[string]struct{}
	ParentTimestampUnixMilli  int64
	GenesisTimestampUnixMilli int64
	BlockHashes               map[uint64]structure.Hash
	HotStuff2Rewards          []HotStuff2CommitProof
	ConsensusProtocol         string
	TimestampUnixMilli        int64
	Slot                      uint64
	ParentSlot                uint64
	Height                    uint64
	EpochSnapshot             EpochSnapshot
	Schedule                  LeaderSchedule
	ParentHash                structure.Hash
	PreviousQCHash            structure.Hash
	TimeoutQC                 *QuorumCertificate
	ParentState               ChainState
	Transactions              []structure.Transaction
	BlockhashQueue            structure.BlockhashQueue
	LeaderKeyPair             structure.SuperfastKeyPair
	RewardQCs                 []QuorumCertificate
	Evidence                  []SlashingEvidence
	ProofSnapshots            []EpochSnapshot
	RewardConfig              RewardConfig
}

type VerifyProposalRequest struct {
	ProcessedTxIDs            map[string]struct{}
	ParentTimestampUnixMilli  int64
	GenesisTimestampUnixMilli int64
	BlockHashes               map[uint64]structure.Hash
	Proposal                  BlockProposal
	ParentSlot                uint64
	EpochSnapshot             EpochSnapshot
	Schedule                  LeaderSchedule
	ParentHash                structure.Hash
	ParentState               ChainState
	BlockhashQueue            structure.BlockhashQueue
	Leader                    ValidatorState
	ProofSnapshots            []EpochSnapshot
	RewardConfig              RewardConfig
}

func (request ProduceBlockRequest) validate() error {
	if request.ConsensusProtocol == HotStuff2Protocol {
		if err := ValidateHotStuff2Timestamp(request.TimestampUnixMilli, request.ParentTimestampUnixMilli, request.GenesisTimestampUnixMilli); err != nil {
			return err
		}
	}
	if err := request.EpochSnapshot.Validate(); err != nil {
		return err
	}
	if request.LeaderKeyPair.PublicKey.IsZero() {
		return fmt.Errorf("consensus: leader key is empty")
	}
	if request.ParentSlot != 0 && request.ParentSlot >= request.Slot {
		return fmt.Errorf("consensus: parent slot must be lower than proposal slot")
	}
	if request.ConsensusProtocol == HotStuff2Protocol && request.TimeoutQC != nil {
		return fmt.Errorf("consensus: HotStuff-2 cannot carry a legacy timeout QC")
	}
	if request.ConsensusProtocol == HotStuff2Protocol && len(request.Evidence) != 0 {
		return fmt.Errorf("consensus: legacy slashing evidence is unavailable in HotStuff-2")
	}
	if err := validateProtocolTimeoutQC(request.ConsensusProtocol, request.Slot, request.ParentSlot, request.Height, request.ParentHash, request.TimeoutQC); err != nil {
		return err
	}
	if err := verifyTimeoutQCProof(request.TimeoutQC, request.EpochSnapshot, request.ProofSnapshots); err != nil {
		return err
	}
	leaderID, err := request.Schedule.LeaderForSlot(request.Slot)
	if err != nil {
		return err
	}
	leader, exists := request.EpochSnapshot.ValidatorByID(leaderID)
	if !exists || leader.ConsensusPublicKey != request.LeaderKeyPair.PublicKey {
		return fmt.Errorf("consensus: local key is not slot leader")
	}
	return nil
}

func (request VerifyProposalRequest) validate() error {
	if request.Proposal.Header.ConsensusProtocol == HotStuff2Protocol {
		if err := ValidateHotStuff2Timestamp(request.Proposal.Header.TimestampUnixMilli, request.ParentTimestampUnixMilli, request.GenesisTimestampUnixMilli); err != nil {
			return err
		}
	}
	if err := request.EpochSnapshot.Validate(); err != nil {
		return err
	}
	if request.Proposal.Header.ParentHash != request.ParentHash {
		return fmt.Errorf("consensus: parent hash mismatch")
	}
	if request.ParentSlot != 0 && request.ParentSlot >= request.Proposal.Header.Slot {
		return fmt.Errorf("consensus: parent slot must be lower than proposal slot")
	}
	if request.Proposal.Header.ConsensusProtocol == HotStuff2Protocol && request.Proposal.TimeoutQC != nil {
		return fmt.Errorf("consensus: HotStuff-2 cannot carry a legacy timeout QC")
	}
	if request.Proposal.Header.ConsensusProtocol == HotStuff2Protocol && len(request.Proposal.Evidence) != 0 {
		return fmt.Errorf("consensus: legacy slashing evidence is unavailable in HotStuff-2")
	}
	if err := validateProtocolTimeoutQC(request.Proposal.Header.ConsensusProtocol, request.Proposal.Header.Slot, request.ParentSlot, request.Proposal.Header.Height, request.ParentHash, request.Proposal.TimeoutQC); err != nil {
		return err
	}
	if err := verifyTimeoutQCProof(request.Proposal.TimeoutQC, request.EpochSnapshot, request.ProofSnapshots); err != nil {
		return err
	}
	timeoutQCHash, err := HashQuorumCertificate(request.Proposal.TimeoutQC)
	if err != nil {
		return err
	}
	if request.Proposal.Header.TimeoutQCHash != timeoutQCHash {
		return fmt.Errorf("consensus: timeout qc hash mismatch")
	}
	if request.Proposal.Header.EpochID != request.EpochSnapshot.EpochID {
		return fmt.Errorf("consensus: epoch mismatch")
	}
	if request.Proposal.Header.EpochSnapshotRoot != request.EpochSnapshot.SnapshotStateRoot {
		return fmt.Errorf("consensus: epoch snapshot root mismatch")
	}
	if len(request.Proposal.Transactions) > MaxProposalTransactions {
		return fmt.Errorf("consensus: proposal transaction count exceeds limit")
	}
	return nil
}

func (producer BlockProducer) executeTransaction(
	contextValue context.Context,
	request ProduceBlockRequest,
	transaction structure.Transaction,
	state ChainState,
	processedTransactionIDs map[string]struct{},
) (runtime.TransactionResult, error) {
	return producer.Executor.ExecuteTransaction(contextValue, runtime.TransactionRequest{
		ChainID: producer.ChainID,
		Slot:    request.Slot,
		Epoch:   request.EpochSnapshot.EpochID,
		Mode:    runtime.ExecutionModeFixedInstruction,
		Simulation: runtime.TransactionSimulationInput{
			StrictValidatorRegistration: producer.ConsensusProtocol == HotStuff2Protocol,
			Transaction:                 transaction,
			BlockHashes:                 request.BlockHashes,
			BlockHeight:                 request.Height,
			BlockTimestampUnix:          request.TimestampUnixMilli / 1000,
			MinimumUnbondSeconds:        minimumUnbondSeconds(producer.ConsensusProtocol, request.RewardConfig),
			Accounts:                    state.Accounts,
			BlockhashQueue:              request.BlockhashQueue,
			CurrentSlot:                 request.Slot,
			CurrentEpoch:                request.EpochSnapshot.EpochID,
			ProcessedTxIDs:              processedTransactionIDs,
		},
	})
}

func (verifier ProposalVerifier) executeVerifyTransaction(
	contextValue context.Context,
	request VerifyProposalRequest,
	transaction structure.Transaction,
	state ChainState,
	processedTransactionIDs map[string]struct{},
) (runtime.TransactionResult, error) {
	return verifier.Executor.ExecuteTransaction(contextValue, runtime.TransactionRequest{
		ChainID: verifier.ChainID,
		Slot:    request.Proposal.Header.Slot,
		Epoch:   request.EpochSnapshot.EpochID,
		Mode:    runtime.ExecutionModeFixedInstruction,
		Simulation: runtime.TransactionSimulationInput{
			StrictValidatorRegistration: verifier.ConsensusProtocol == HotStuff2Protocol,
			Transaction:                 transaction,
			BlockHashes:                 request.BlockHashes,
			BlockHeight:                 request.Proposal.Header.Height,
			BlockTimestampUnix:          request.Proposal.Header.TimestampUnixMilli / 1000,
			MinimumUnbondSeconds:        minimumUnbondSeconds(verifier.ConsensusProtocol, request.RewardConfig),
			Accounts:                    state.Accounts,
			BlockhashQueue:              request.BlockhashQueue,
			CurrentSlot:                 request.Proposal.Header.Slot,
			CurrentEpoch:                request.EpochSnapshot.EpochID,
			ProcessedTxIDs:              processedTransactionIDs,
		},
	})
}

func buildProposalHeader(
	chainID string,
	request ProduceBlockRequest,
	transactions []structure.Transaction,
	receipts []structure.Hash,
	rewards []BlockReward,
	state ChainState,
) (BlockHeader, error) {
	leaderID, err := request.Schedule.LeaderForSlot(request.Slot)
	if err != nil {
		return BlockHeader{}, err
	}
	txRoot, err := hashTransactions(transactions)
	if err != nil {
		return BlockHeader{}, err
	}
	receiptRoot, err := hashHashList(receipts)
	if request.ConsensusProtocol == HotStuff2Protocol {
		receiptRoot = structure.ReceiptCommitment(receipts)
	}
	if err != nil {
		return BlockHeader{}, err
	}
	rewardRoot, err := HashBlockRewards(rewards)
	if err != nil {
		return BlockHeader{}, err
	}
	rewardQCRoot, err := hashProtocolRewardQCs(request.ConsensusProtocol, request.RewardQCs, request.HotStuff2Rewards)
	if err != nil {
		return BlockHeader{}, err
	}
	evidenceRoot, err := HashSlashingEvidenceList(request.Evidence)
	if err != nil {
		return BlockHeader{}, err
	}
	stateRoot, err := state.RootHash()
	if err != nil {
		return BlockHeader{}, err
	}
	timeoutQCHash, err := HashQuorumCertificate(request.TimeoutQC)
	if err != nil {
		return BlockHeader{}, err
	}
	return BlockHeader{
		ConsensusProtocol:  request.ConsensusProtocol,
		ChainID:            chainID,
		Slot:               request.Slot,
		Height:             request.Height,
		ParentHash:         request.ParentHash,
		PreviousQCHash:     request.PreviousQCHash,
		TimeoutQCHash:      timeoutQCHash,
		LeaderID:           leaderID,
		EpochID:            request.EpochSnapshot.EpochID,
		EpochSnapshotRoot:  request.EpochSnapshot.SnapshotStateRoot,
		TxRoot:             txRoot,
		ReceiptRoot:        receiptRoot,
		RewardQCRoot:       rewardQCRoot,
		EvidenceRoot:       evidenceRoot,
		RewardRoot:         rewardRoot,
		StateRoot:          stateRoot,
		AccountRoot:        stateRoot,
		TimestampUnixMilli: request.TimestampUnixMilli,
	}, nil
}

// HashQuorumCertificate 计算提案所携超时证书的完整哈希；nil 证书对应零哈希。
func HashQuorumCertificate(certificate *QuorumCertificate) (structure.Hash, error) {
	if certificate == nil {
		return structure.Hash{}, nil
	}
	data, err := certificate.MarshalBinary()
	if err != nil {
		return structure.Hash{}, fmt.Errorf("consensus: marshal quorum certificate: %w", err)
	}
	return structure.NewHash(utils.SHA256(data))
}

func validateProtocolTimeoutQC(protocol string, slot uint64, parentSlot uint64, height uint64, parentHash structure.Hash, certificate *QuorumCertificate) error {
	if protocol == HotStuff2Protocol {
		return nil
	}
	if protocol != "" {
		return fmt.Errorf("consensus: unsupported proposal protocol")
	}
	return validateTimeoutQC(slot, parentSlot, height, parentHash, certificate)
}

func validateTimeoutQC(slot uint64, parentSlot uint64, height uint64, parentHash structure.Hash, certificate *QuorumCertificate) error {
	if certificate == nil {
		if slot > 0 && parentSlot < slot-1 {
			return fmt.Errorf("consensus: skipped round requires timeout qc")
		}
		return nil
	}
	if slot > 0 && parentSlot == slot-1 {
		return fmt.Errorf("consensus: consecutive proposal must not carry timeout qc")
	}
	if err := certificate.Validate(); err != nil {
		return err
	}
	if slot == 0 || certificate.Type != VoteTypeSkip || certificate.Slot != slot-1 {
		return fmt.Errorf("consensus: timeout qc slot mismatch")
	}
	if certificate.BlockHeight != height || certificate.BlockHash != parentHash {
		return fmt.Errorf("consensus: timeout qc parent mismatch")
	}
	return nil
}

func verifyTimeoutQCProof(certificate *QuorumCertificate, current EpochSnapshot, snapshots []EpochSnapshot) error {
	if certificate == nil {
		return nil
	}
	snapshot, err := proofSnapshotForSlot(certificate.Slot, current, snapshots)
	if err != nil {
		return fmt.Errorf("consensus: timeout qc snapshot: %w", err)
	}
	if err := VerifyQuorumCertificateForSnapshot(
		*certificate,
		snapshot,
		Quorum{Numerator: 2, Denominator: 3, Strict: true},
	); err != nil {
		return fmt.Errorf("consensus: verify timeout qc: %w", err)
	}
	return nil
}

func verifyProposalRoots(proposal BlockProposal, receipts []structure.Hash, rewards []BlockReward, state ChainState) error {
	txRoot, err := hashTransactions(proposal.Transactions)
	if err != nil {
		return err
	}
	receiptRoot, err := hashHashList(receipts)
	if proposal.Header.ConsensusProtocol == HotStuff2Protocol {
		receiptRoot = structure.ReceiptCommitment(receipts)
	}
	if err != nil {
		return err
	}
	rewardRoot, err := HashBlockRewards(rewards)
	if err != nil {
		return err
	}
	rewardQCRoot, err := hashProtocolRewardQCs(proposal.Header.ConsensusProtocol, proposal.RewardQCs, proposal.HotStuff2Rewards)
	if err != nil {
		return err
	}
	evidenceRoot, err := HashSlashingEvidenceList(proposal.Evidence)
	if err != nil {
		return err
	}
	stateRoot, err := state.RootHash()
	if err != nil {
		return err
	}
	if proposal.Header.TxRoot != txRoot || proposal.Header.ReceiptRoot != receiptRoot {
		return fmt.Errorf("consensus: proposal transaction roots mismatch")
	}
	if proposal.Header.RewardQCRoot != rewardQCRoot || proposal.Header.EvidenceRoot != evidenceRoot {
		return fmt.Errorf("consensus: proposal proof roots mismatch")
	}
	if proposal.Header.RewardRoot != rewardRoot || !EqualBlockRewards(proposal.Rewards, rewards) {
		return fmt.Errorf("consensus: proposal reward root mismatch")
	}
	if proposal.Header.StateRoot != stateRoot || proposal.Header.AccountRoot != stateRoot {
		return fmt.Errorf("consensus: proposal state root mismatch")
	}
	return nil
}

func (state ChainState) clone() ChainState {
	accounts := make([]structure.AddressedAccount, len(state.Accounts))
	for index, account := range state.Accounts {
		accounts[index] = structure.AddressedAccount{Address: account.Address, Account: account.Account.Clone()}
	}
	return ChainState{Accounts: accounts}
}

func (state ChainState) applyWrites(writes []structure.AddressedAccount) ChainState {
	nextState := state.clone()
	accountIndexByAddress := make(map[structure.PublicKey]int, len(nextState.Accounts))
	for index, account := range nextState.Accounts {
		accountIndexByAddress[account.Address] = index
	}
	for _, write := range writes {
		index, exists := accountIndexByAddress[write.Address]
		if !exists && isBuiltinProgramPlaceholder(write) {
			continue
		}
		if exists {
			nextState.Accounts[index] = structure.AddressedAccount{Address: write.Address, Account: write.Account.Clone()}
			continue
		}
		accountIndexByAddress[write.Address] = len(nextState.Accounts)
		nextState.Accounts = append(nextState.Accounts, structure.AddressedAccount{Address: write.Address, Account: write.Account.Clone()})
	}
	return nextState
}

func isBuiltinProgramPlaceholder(account structure.AddressedAccount) bool {
	return structure.DefaultBuiltinProgramIDs.IsBuiltinProgram(account.Address) &&
		account.Account.Lamports == 0 &&
		len(account.Account.Data) == 0 &&
		!account.Account.Executable &&
		account.Account.Owner == structure.DefaultBuiltinProgramIDs.NativeLoader
}

// RootHash 计算账户状态根 + 地址排序保证跨节点可复算。
func (state ChainState) RootHash() (structure.Hash, error) {
	accounts := state.clone().Accounts
	sort.Slice(accounts, func(leftIndex int, rightIndex int) bool {
		return bytes.Compare(accounts[leftIndex].Address[:], accounts[rightIndex].Address[:]) < 0
	})

	encoded := make([]byte, 0, len(accounts)*80)
	for _, account := range accounts {
		accountBytes, err := account.Account.MarshalBinary()
		if err != nil {
			return structure.Hash{}, fmt.Errorf("consensus: marshal account for state root: %w", err)
		}
		encoded = append(encoded, account.Address[:]...)
		encoded = append(encoded, utils.SHA256(accountBytes)...)
	}
	return structure.NewHash(utils.SHA256(encoded))
}

func hashTransactions(transactions []structure.Transaction) (structure.Hash, error) {
	hashes := make([]structure.Hash, len(transactions))
	for index, transaction := range transactions {
		hash, err := transaction.Hash()
		if err != nil {
			return structure.Hash{}, fmt.Errorf("consensus: hash transaction %d: %w", index, err)
		}
		hashes[index] = hash
	}
	return hashHashList(hashes)
}

func hashHashList(hashes []structure.Hash) (structure.Hash, error) {
	if len(hashes) == 0 {
		return structure.NewHash(make([]byte, structure.HashSize))
	}
	encoded := make([]byte, 0, len(hashes)*structure.HashSize)
	for _, hash := range hashes {
		encoded = append(encoded, hash[:]...)
	}
	return structure.NewHash(utils.SHA256(encoded))
}

func hashReceipt(result structure.TransactionExecutionResult) (structure.Hash, error) {
	encoded := make([]byte, 0, 64)
	encoded = appendUint64ForHash(encoded, uint64(result.Status))
	encoded = appendUint64ForHash(encoded, result.FeeDetails.TotalFee)
	for _, balance := range result.PostBalances {
		encoded = appendUint64ForHash(encoded, balance)
	}
	return structure.NewHash(utils.SHA256(encoded))
}

func markTransactionConfirmed(transaction structure.Transaction, feeLamports uint64) structure.Transaction {
	nextTransaction := transaction.Clone()
	nextTransaction.Status = structure.TransactionStatusConfirmed
	nextTransaction.Fee = feeLamports
	return nextTransaction
}

func stringsTrimmedEmpty(value string) bool {
	for _, char := range value {
		if char != ' ' && char != '\t' && char != '\n' && char != '\r' {
			return false
		}
	}
	return true
}
