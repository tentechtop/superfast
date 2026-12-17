package blockchain

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/programs/stake"
	"superfast-node/structure"
)

// ValidatorSetFromState 从 stake account 生成验证者集合 + leader 选举只依赖链上状态。
func (ledger *Ledger) ValidatorSetFromState() (consensus.ValidatorSet, error) {
	return ledger.ValidatorSetFromStateAtEpoch(ledger.Head().EpochID)
}

// ValidatorSetFromStateAtEpoch 从 stake account 生成目标 epoch 集合 + stake 激活和 jail 过滤必须按同一 epoch 计算。
func (ledger *Ledger) ValidatorSetFromStateAtEpoch(epochID uint64) (consensus.ValidatorSet, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	return ValidatorSetFromStateAtEpoch(ledger.state, epochID)
}

// ValidatorSetFromFinalizedStateAtEpoch 从 finalized 状态生成验证者集合 + epoch leader schedule 不能依赖未最终确认分叉。
func (ledger *Ledger) ValidatorSetFromFinalizedStateAtEpoch(epochID uint64) (consensus.ValidatorSet, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return consensus.ValidatorSet{}, ErrLedgerClosed
	}
	state := ledger.state
	finalizedHash := ledger.head.FinalizedHash
	if ledger.db != nil && !finalizedHash.IsZero() && finalizedHash != ledger.head.BlockHash {
		readTx, err := ledger.db.BeginReadTransaction()
		if err != nil {
			return consensus.ValidatorSet{}, fmt.Errorf("blockchain: begin finalized validator snapshot: %w", err)
		}
		defer readTx.Close()
		finalizedState, err := loadStateSnapshot(readTx, finalizedHash)
		if err != nil {
			return consensus.ValidatorSet{}, err
		}
		if len(finalizedState.Accounts) == 0 {
			return consensus.ValidatorSet{}, fmt.Errorf("%w: finalized state snapshot not found", ErrInvalidCommit)
		}
		state = finalizedState
	}
	return ValidatorSetFromStateAtEpoch(state, epochID)
}

// ValidatorSetFromState 从状态扫描 active validator + 新节点必须注册质押后才能进入集合。
func ValidatorSetFromState(state consensus.ChainState) (consensus.ValidatorSet, error) {
	return ValidatorSetFromStateAtEpoch(state, 0)
}

// ValidatorSetFromStateAtEpoch 从状态扫描有效验证者 + 按目标 epoch 计算 effective stake。
func ValidatorSetFromStateAtEpoch(state consensus.ChainState, epochID uint64) (consensus.ValidatorSet, error) {
	validators := make([]consensus.ValidatorState, 0)
	for _, account := range state.Accounts {
		if account.Account.Owner != structure.DefaultBuiltinProgramIDs.Stake || len(account.Account.Data) == 0 {
			continue
		}
		stakeState, err := stake.UnmarshalValidatorStateBinary(account.Account.Data)
		if err != nil {
			continue
		}
		// Project eligibility at the target epoch before its first block matures
		// account state. A jail with no expiry remains explicitly disabled.
		if stakeState.Status == stake.ValidatorStatusJailed && (stakeState.JailUntilEpoch == 0 || stakeState.JailUntilEpoch > epochID) {
			continue
		}
		effectiveStake, err := stake.EffectiveStakeAtEpoch(stakeState, epochID)
		if err != nil || effectiveStake == 0 {
			continue
		}
		status := consensus.ValidatorStatusActive
		if stakeState.Status == stake.ValidatorStatusJailed && stakeState.JailUntilEpoch > epochID {
			status = consensus.ValidatorStatusJailed
		}
		if stakeState.Status == stake.ValidatorStatusExiting && stakeState.DeactivationEpoch <= epochID {
			status = consensus.ValidatorStatusExiting
		}
		if status != consensus.ValidatorStatusActive {
			continue
		}
		validators = append(validators, consensus.ValidatorState{
			AccountAddress:      account.Address,
			ConsensusPublicKey:  stakeState.ConsensusPublicKey,
			BLSPublicKey:        append([]byte(nil), stakeState.BLSPublicKey...),
			P2PPeerID:           stakeState.P2PPeerID,
			StakeLamports:       effectiveStake,
			Status:              status,
			CommissionBps:       stakeState.CommissionBps,
			LastVotedSlot:       stakeState.LastVoteSlot,
			MissedProposalCount: stakeState.MissedProposalCount,
			MissedVoteCount:     stakeState.MissedVoteCount,
			JailUntilEpoch:      stakeState.JailUntilEpoch,
		})
	}
	return consensus.NewValidatorSet(validators)
}
