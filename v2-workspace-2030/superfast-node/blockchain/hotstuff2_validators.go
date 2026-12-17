package blockchain

import (
	"bytes"
	"sort"

	"superfast-node/consensus"
	"superfast-node/programs/stake"
	"superfast-node/structure"
	"superfast-node/utils"
)

// HotStuff2ValidatorSetFromStateAtEpoch cannot let one malformed registration
// prevent an entire epoch transition. Its previous snapshot must be locally
// authenticated by the finalized epoch anchor, never supplied by an untrusted peer.
func HotStuff2ValidatorSetFromStateAtEpoch(state consensus.ChainState, epochID uint64, previous consensus.EpochSnapshot) (consensus.ValidatorSet, error) {
	protected := make(map[structure.PublicKey]structure.PublicKey, len(previous.Validators))
	if len(previous.Validators) > 0 {
		if err := previous.Validate(); err != nil {
			return consensus.ValidatorSet{}, err
		}
		for _, validator := range previous.Validators {
			protected[validator.ConsensusPublicKey] = validator.AccountAddress
		}
	}
	type candidate struct {
		validator  consensus.ValidatorState
		activation uint64
		incumbent  bool
	}
	candidates := make([]candidate, 0)
	for _, entry := range state.Accounts {
		if entry.Account.Owner != structure.DefaultBuiltinProgramIDs.Stake || len(entry.Account.Data) == 0 {
			continue
		}
		value, err := stake.UnmarshalValidatorStateBinary(entry.Account.Data)
		if err != nil || utils.ValidateBLSConsensusPublicKey(value.BLSPublicKey) != nil {
			continue
		}
		if address, registered := protected[value.ConsensusPublicKey]; registered && address != entry.Address {
			continue // A copied public identity cannot replace a certified member.
		}
		if value.Status == stake.ValidatorStatusJailed && (value.JailUntilEpoch == 0 || value.JailUntilEpoch > epochID) {
			continue
		}
		if value.Status == stake.ValidatorStatusExiting && value.DeactivationEpoch <= epochID {
			continue
		}
		amount, err := stake.EffectiveStakeAtEpoch(value, epochID)
		if err != nil || amount == 0 {
			continue
		}
		validator := consensus.ValidatorState{AccountAddress: entry.Address, ConsensusPublicKey: value.ConsensusPublicKey, BLSPublicKey: append([]byte(nil), value.BLSPublicKey...), P2PPeerID: value.P2PPeerID, StakeLamports: amount, Status: consensus.ValidatorStatusActive, CommissionBps: value.CommissionBps, LastVotedSlot: value.LastVoteSlot, MissedProposalCount: value.MissedProposalCount, MissedVoteCount: value.MissedVoteCount, JailUntilEpoch: value.JailUntilEpoch}
		if _, err := consensus.NewValidatorSet([]consensus.ValidatorState{validator}); err != nil {
			continue
		}
		_, incumbent := protected[value.ConsensusPublicKey]
		candidates = append(candidates, candidate{validator: validator, activation: value.ActivationEpoch, incumbent: incumbent})
	}
	// Preserve eligible certified identities first. New candidates wait behind
	// them and are selected by stake, activation epoch, then account bytes. The
	// limit is the actual H2 wire/engine capacity, not the larger legacy limit.
	sort.Slice(candidates, func(i, j int) bool {
		left, right := candidates[i], candidates[j]
		if left.incumbent != right.incumbent {
			return left.incumbent
		}
		if left.validator.StakeLamports != right.validator.StakeLamports {
			return left.validator.StakeLamports > right.validator.StakeLamports
		}
		if left.activation != right.activation {
			return left.activation < right.activation
		}
		return bytes.Compare(left.validator.AccountAddress[:], right.validator.AccountAddress[:]) < 0
	})
	seen := make(map[structure.PublicKey]bool)
	validators := make([]consensus.ValidatorState, 0, min(len(candidates), 2048))
	for _, item := range candidates {
		if seen[item.validator.ConsensusPublicKey] {
			continue
		}
		seen[item.validator.ConsensusPublicKey] = true
		validators = append(validators, item.validator)
		if len(validators) == 2048 {
			break
		}
	}
	return consensus.NewValidatorSet(validators)
}
