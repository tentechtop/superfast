package vmprogram

import (
	"fmt"

	"superfast-node/codec/borsh"
	stakeprogram "superfast-node/programs/stake"
	"superfast-node/structure"
)

const (
	stakePoolStateVersion        = uint16(1)
	stakePoolReceiptVersion      = uint16(1)
	maxStakePoolInstructionBytes = 512
	maxStakePoolStateBytes       = 256
)

// StakePoolInstructionType 定义池化质押指令 + VM 只封装池账户业务不承载 DPoS 共识核心。
type StakePoolInstructionType uint32

const (
	StakePoolInstructionInitialize StakePoolInstructionType = iota
	StakePoolInstructionDeposit
	StakePoolInstructionRegisterValidator
	StakePoolInstructionDelegate
	StakePoolInstructionDistributeRewards
	StakePoolInstructionClaimRewards
	StakePoolInstructionRequestUnstake
	StakePoolInstructionCompleteUnstake
	StakePoolInstructionWithdrawUnstaked
)

// StakePoolInstruction 描述 VM 池化质押指令 + 使用固定二进制格式保证确定性执行。
type StakePoolInstruction struct {
	Type               StakePoolInstructionType
	Amount             uint64
	UnlockEpoch        uint64
	ValidatorAccount   structure.PublicKey
	ConsensusPublicKey structure.PublicKey
	P2PPeerID          string
	CommissionBps      uint16
	BLSPublicKey       []byte
}

// StakePoolState 保存池级状态 + 份额和收益会计留在 VM 合约边界内。
type StakePoolState struct {
	Version                   uint16
	Authority                 structure.PublicKey
	ValidatorAccount          structure.PublicKey
	TotalShares               uint64
	TotalDepositedLamports    uint64
	DelegatedLamports         uint64
	RewardLamports            uint64
	AccumulatedRewardPerShare uint64
	PendingUnstakeLamports    uint64
	WithdrawableLamports      uint64
	UnlockEpoch               uint64
}

// StakePoolReceiptState 保存用户份额状态 + 避免池账户扫描所有委托人。
type StakePoolReceiptState struct {
	Version                 uint16
	PoolAccount             structure.PublicKey
	Owner                   structure.PublicKey
	Shares                  uint64
	RewardDebt              uint64
	ClaimedRewards          uint64
	PendingWithdrawLamports uint64
}

func (instruction StakePoolInstruction) Validate() error {
	if len(instruction.P2PPeerID) > stakeprogram.MaxPeerIDLength {
		return fmt.Errorf("stake pool: p2p peer id too long")
	}
	if len(instruction.BLSPublicKey) > stakeprogram.MaxBLSPublicKeyBytes {
		return fmt.Errorf("stake pool: bls public key too long")
	}
	if instruction.CommissionBps > 10000 {
		return fmt.Errorf("stake pool: commission exceeds 10000 bps")
	}
	switch instruction.Type {
	case StakePoolInstructionInitialize:
		if instruction.ValidatorAccount.IsZero() {
			return fmt.Errorf("stake pool: validator account is empty")
		}
		return nil
	case StakePoolInstructionDeposit, StakePoolInstructionDelegate, StakePoolInstructionDistributeRewards:
		if instruction.Amount == 0 {
			return fmt.Errorf("stake pool: amount is zero")
		}
		return nil
	case StakePoolInstructionRegisterValidator:
		if instruction.Amount < stakeprogram.MinimumStakeLamports {
			return fmt.Errorf("stake pool: amount below minimum stake")
		}
		if instruction.ConsensusPublicKey.IsZero() {
			return fmt.Errorf("stake pool: consensus public key is empty")
		}
		if instruction.P2PPeerID == "" {
			return fmt.Errorf("stake pool: p2p peer id is empty")
		}
		return nil
	case StakePoolInstructionClaimRewards:
		return nil
	case StakePoolInstructionRequestUnstake:
		if instruction.Amount < stakeprogram.MinimumStakeLamports {
			return fmt.Errorf("stake pool: unstake amount below minimum stake")
		}
		if instruction.UnlockEpoch == 0 {
			return fmt.Errorf("stake pool: unlock epoch is zero")
		}
		return nil
	case StakePoolInstructionCompleteUnstake:
		if instruction.UnlockEpoch == 0 {
			return fmt.Errorf("stake pool: current epoch is zero")
		}
		return nil
	case StakePoolInstructionWithdrawUnstaked:
		return nil
	default:
		return fmt.Errorf("stake pool: unsupported instruction type %d", instruction.Type)
	}
}

// MarshalBinary 序列化池化指令 + 供交易和 VM 程序账户复算同一字节。
func (instruction StakePoolInstruction) MarshalBinary() ([]byte, error) {
	if err := instruction.Validate(); err != nil {
		return nil, err
	}
	writer := borsh.NewWriter(maxStakePoolInstructionBytes)
	writer.WriteUint32(uint32(instruction.Type))
	writer.WriteUint64(instruction.Amount)
	writer.WriteUint64(instruction.UnlockEpoch)
	writer.WriteFixedBytes(instruction.ValidatorAccount[:])
	writer.WriteFixedBytes(instruction.ConsensusPublicKey[:])
	if err := writer.WriteString(instruction.P2PPeerID); err != nil {
		return nil, fmt.Errorf("stake pool: encode p2p peer id: %w", err)
	}
	writer.WriteUint16(instruction.CommissionBps)
	if err := writer.WriteBytes(instruction.BLSPublicKey); err != nil {
		return nil, fmt.Errorf("stake pool: encode bls public key: %w", err)
	}
	return writer.Bytes(), nil
}

// UnmarshalStakePoolInstructionBinary 反序列化池化指令 + 解码后继续执行边界校验。
func UnmarshalStakePoolInstructionBinary(data []byte) (StakePoolInstruction, error) {
	reader := borsh.NewReader(data, maxStakePoolInstructionBytes)
	instructionType, err := reader.ReadUint32()
	if err != nil {
		return StakePoolInstruction{}, fmt.Errorf("stake pool: decode instruction type: %w", err)
	}
	amount, err := reader.ReadUint64()
	if err != nil {
		return StakePoolInstruction{}, fmt.Errorf("stake pool: decode amount: %w", err)
	}
	unlockEpoch, err := reader.ReadUint64()
	if err != nil {
		return StakePoolInstruction{}, fmt.Errorf("stake pool: decode unlock epoch: %w", err)
	}
	validatorAccount, err := readStakePoolPublicKey(reader, "validator account")
	if err != nil {
		return StakePoolInstruction{}, err
	}
	consensusPublicKey, err := readStakePoolPublicKey(reader, "consensus public key")
	if err != nil {
		return StakePoolInstruction{}, err
	}
	p2pPeerID, err := reader.ReadString()
	if err != nil {
		return StakePoolInstruction{}, fmt.Errorf("stake pool: decode p2p peer id: %w", err)
	}
	commissionBps, err := reader.ReadUint16()
	if err != nil {
		return StakePoolInstruction{}, fmt.Errorf("stake pool: decode commission: %w", err)
	}
	blsPublicKey, err := reader.ReadBytes()
	if err != nil {
		return StakePoolInstruction{}, fmt.Errorf("stake pool: decode bls public key: %w", err)
	}
	if err := reader.EnsureEOF(); err != nil {
		return StakePoolInstruction{}, fmt.Errorf("stake pool: decode instruction eof: %w", err)
	}
	instruction := StakePoolInstruction{
		Type:               StakePoolInstructionType(instructionType),
		Amount:             amount,
		UnlockEpoch:        unlockEpoch,
		ValidatorAccount:   validatorAccount,
		ConsensusPublicKey: consensusPublicKey,
		P2PPeerID:          p2pPeerID,
		CommissionBps:      commissionBps,
		BLSPublicKey:       blsPublicKey,
	}
	return instruction, instruction.Validate()
}

// MarshalBinary 序列化池状态 + 固定字段顺序避免跨版本歧义。
func (state StakePoolState) MarshalBinary() ([]byte, error) {
	if err := state.Validate(); err != nil {
		return nil, err
	}
	writer := borsh.NewWriter(maxStakePoolStateBytes)
	writer.WriteUint16(state.Version)
	writer.WriteFixedBytes(state.Authority[:])
	writer.WriteFixedBytes(state.ValidatorAccount[:])
	writer.WriteUint64(state.TotalShares)
	writer.WriteUint64(state.TotalDepositedLamports)
	writer.WriteUint64(state.DelegatedLamports)
	writer.WriteUint64(state.RewardLamports)
	writer.WriteUint64(state.AccumulatedRewardPerShare)
	writer.WriteUint64(state.PendingUnstakeLamports)
	writer.WriteUint64(state.WithdrawableLamports)
	writer.WriteUint64(state.UnlockEpoch)
	return writer.Bytes(), nil
}

// Validate 校验池状态 + 防止份额和收益会计写入不一致数据。
func (state StakePoolState) Validate() error {
	if state.Version != stakePoolStateVersion {
		return fmt.Errorf("stake pool: unsupported state version %d", state.Version)
	}
	if state.Authority.IsZero() {
		return fmt.Errorf("stake pool: authority is empty")
	}
	if state.ValidatorAccount.IsZero() {
		return fmt.Errorf("stake pool: validator account is empty")
	}
	if state.PendingUnstakeLamports > state.DelegatedLamports {
		return fmt.Errorf("stake pool: pending unstake exceeds delegated lamports")
	}
	if state.PendingUnstakeLamports > 0 && state.UnlockEpoch == 0 {
		return fmt.Errorf("stake pool: pending unstake requires unlock epoch")
	}
	if state.PendingUnstakeLamports == 0 && state.UnlockEpoch != 0 {
		return fmt.Errorf("stake pool: unlock epoch without pending unstake")
	}
	if state.TotalShares == 0 && state.TotalDepositedLamports != 0 {
		return fmt.Errorf("stake pool: empty pool has active principal")
	}
	return nil
}

// UnmarshalStakePoolStateBinary 反序列化池状态 + 供测试和后续 RPC 查询复用。
func UnmarshalStakePoolStateBinary(data []byte) (StakePoolState, error) {
	reader := borsh.NewReader(data, maxStakePoolStateBytes)
	version, err := reader.ReadUint16()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode state version: %w", err)
	}
	authority, err := readStakePoolPublicKey(reader, "authority")
	if err != nil {
		return StakePoolState{}, err
	}
	validatorAccount, err := readStakePoolPublicKey(reader, "validator account")
	if err != nil {
		return StakePoolState{}, err
	}
	totalShares, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode total shares: %w", err)
	}
	totalDepositedLamports, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode total deposited: %w", err)
	}
	delegatedLamports, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode delegated lamports: %w", err)
	}
	rewardLamports, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode reward lamports: %w", err)
	}
	accumulatedRewardPerShare, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode accumulated reward: %w", err)
	}
	pendingUnstakeLamports, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode pending unstake: %w", err)
	}
	withdrawableLamports, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode withdrawable lamports: %w", err)
	}
	unlockEpoch, err := reader.ReadUint64()
	if err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode unlock epoch: %w", err)
	}
	if err := reader.EnsureEOF(); err != nil {
		return StakePoolState{}, fmt.Errorf("stake pool: decode state eof: %w", err)
	}
	state := StakePoolState{
		Version:                   version,
		Authority:                 authority,
		ValidatorAccount:          validatorAccount,
		TotalShares:               totalShares,
		TotalDepositedLamports:    totalDepositedLamports,
		DelegatedLamports:         delegatedLamports,
		RewardLamports:            rewardLamports,
		AccumulatedRewardPerShare: accumulatedRewardPerShare,
		PendingUnstakeLamports:    pendingUnstakeLamports,
		WithdrawableLamports:      withdrawableLamports,
		UnlockEpoch:               unlockEpoch,
	}
	return state, state.Validate()
}

// MarshalBinary 序列化用户份额状态 + 记录 reward debt 防止历史收益被新份额领取。
func (state StakePoolReceiptState) MarshalBinary() ([]byte, error) {
	if err := state.Validate(); err != nil {
		return nil, err
	}
	writer := borsh.NewWriter(maxStakePoolStateBytes)
	writer.WriteUint16(state.Version)
	writer.WriteFixedBytes(state.PoolAccount[:])
	writer.WriteFixedBytes(state.Owner[:])
	writer.WriteUint64(state.Shares)
	writer.WriteUint64(state.RewardDebt)
	writer.WriteUint64(state.ClaimedRewards)
	writer.WriteUint64(state.PendingWithdrawLamports)
	return writer.Bytes(), nil
}

// Validate 校验用户份额状态 + 防止跨池或跨 owner 的 receipt 混用。
func (state StakePoolReceiptState) Validate() error {
	if state.Version != stakePoolReceiptVersion {
		return fmt.Errorf("stake pool: unsupported receipt version %d", state.Version)
	}
	if state.PoolAccount.IsZero() {
		return fmt.Errorf("stake pool: receipt pool account is empty")
	}
	if state.Owner.IsZero() {
		return fmt.Errorf("stake pool: receipt owner is empty")
	}
	return nil
}

// UnmarshalStakePoolReceiptStateBinary 反序列化用户份额状态 + 解码后校验 owner 绑定。
func UnmarshalStakePoolReceiptStateBinary(data []byte) (StakePoolReceiptState, error) {
	reader := borsh.NewReader(data, maxStakePoolStateBytes)
	version, err := reader.ReadUint16()
	if err != nil {
		return StakePoolReceiptState{}, fmt.Errorf("stake pool: decode receipt version: %w", err)
	}
	poolAccount, err := readStakePoolPublicKey(reader, "receipt pool account")
	if err != nil {
		return StakePoolReceiptState{}, err
	}
	owner, err := readStakePoolPublicKey(reader, "receipt owner")
	if err != nil {
		return StakePoolReceiptState{}, err
	}
	shares, err := reader.ReadUint64()
	if err != nil {
		return StakePoolReceiptState{}, fmt.Errorf("stake pool: decode receipt shares: %w", err)
	}
	rewardDebt, err := reader.ReadUint64()
	if err != nil {
		return StakePoolReceiptState{}, fmt.Errorf("stake pool: decode receipt reward debt: %w", err)
	}
	claimedRewards, err := reader.ReadUint64()
	if err != nil {
		return StakePoolReceiptState{}, fmt.Errorf("stake pool: decode receipt claimed rewards: %w", err)
	}
	pendingWithdrawLamports, err := reader.ReadUint64()
	if err != nil {
		return StakePoolReceiptState{}, fmt.Errorf("stake pool: decode receipt pending withdraw: %w", err)
	}
	if err := reader.EnsureEOF(); err != nil {
		return StakePoolReceiptState{}, fmt.Errorf("stake pool: decode receipt eof: %w", err)
	}
	state := StakePoolReceiptState{
		Version:                 version,
		PoolAccount:             poolAccount,
		Owner:                   owner,
		Shares:                  shares,
		RewardDebt:              rewardDebt,
		ClaimedRewards:          claimedRewards,
		PendingWithdrawLamports: pendingWithdrawLamports,
	}
	return state, state.Validate()
}

func readStakePoolPublicKey(reader *borsh.Reader, field string) (structure.PublicKey, error) {
	value, err := reader.ReadFixedBytes(structure.PublicKeySize)
	if err != nil {
		return structure.PublicKey{}, fmt.Errorf("stake pool: decode %s: %w", field, err)
	}
	publicKey, err := structure.NewPublicKey(value)
	if err != nil {
		return structure.PublicKey{}, fmt.Errorf("stake pool: decode %s: %w", field, err)
	}
	return publicKey, nil
}
