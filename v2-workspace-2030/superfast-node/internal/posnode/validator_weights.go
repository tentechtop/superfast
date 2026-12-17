package posnode

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/programs/stake"
	"superfast-node/structure"
)

func (node *posNode) localValidatorEffectiveStake(epochID uint64) (uint64, bool, error) {
	if node.ledger == nil {
		return 0, false, nil
	}
	validatorID := consensus.NewValidatorID(node.consensusKeyPair.PublicKey)
	if !node.validatorKeyPair.PublicKey.IsZero() {
		account, found, err := node.ledger.Account(node.validatorKeyPair.PublicKey)
		if err != nil {
			return 0, false, fmt.Errorf("posnode: load local validator account: %w", err)
		}
		if found {
			if account.Owner != structure.DefaultBuiltinProgramIDs.Stake || len(account.Data) == 0 {
				return 0, false, nil
			}
			stakeState, err := stake.UnmarshalValidatorStateBinary(account.Data)
			if err != nil {
				return 0, false, fmt.Errorf("posnode: decode local validator stake: %w", err)
			}
			return validatorEffectiveStakeForEpoch(stakeState, validatorID, epochID)
		}
	}
	state := node.ledger.State()
	for _, account := range state.Accounts {
		if account.Account.Owner != structure.DefaultBuiltinProgramIDs.Stake || len(account.Account.Data) == 0 {
			continue
		}
		stakeState, err := stake.UnmarshalValidatorStateBinary(account.Account.Data)
		if err != nil {
			continue
		}
		if consensus.NewValidatorID(stakeState.ConsensusPublicKey) != validatorID {
			continue
		}
		return validatorEffectiveStakeForEpoch(stakeState, validatorID, epochID)
	}
	return 0, false, nil
}

// localValidatorEffectiveStakeFromSnapshot 读取本地 epoch 权重 + 共识签名必须绑定已确定的 epoch 快照而不是 speculative head。
func (node *posNode) localValidatorEffectiveStakeFromSnapshot(snapshot consensus.EpochSnapshot) (uint64, bool) {
	validatorID := consensus.NewValidatorID(node.consensusKeyPair.PublicKey)
	validator, exists := snapshot.ValidatorByID(validatorID)
	if !exists || validator.StakeLamports == 0 {
		return 0, false
	}
	return validator.StakeLamports, true
}

func validatorEffectiveStakeForEpoch(stakeState stake.ValidatorState, validatorID consensus.ValidatorID, epochID uint64) (uint64, bool, error) {
	if consensus.NewValidatorID(stakeState.ConsensusPublicKey) != validatorID {
		return 0, false, nil
	}
	if stakeState.Status == stake.ValidatorStatusJailed {
		return 0, false, nil
	}
	effectiveStake, err := stake.EffectiveStakeAtEpoch(stakeState, epochID)
	if err != nil {
		return 0, false, fmt.Errorf("posnode: calculate local validator effective stake: %w", err)
	}
	if effectiveStake == 0 {
		return 0, false, nil
	}
	if stakeState.Status == stake.ValidatorStatusExiting && stakeState.DeactivationEpoch <= epochID {
		return 0, false, nil
	}
	return effectiveStake, true, nil
}
