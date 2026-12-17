package posnode

import (
	"bytes"
	"testing"

	"superfast-node/programs/stake"
	"superfast-node/structure"
)

func TestStakeUnlockRPCMapsRestoredSelfAndDelegationClocksIndependently(t *testing.T) {
	state := stake.ValidatorState{ConsensusPublicKey: structure.PublicKey{231}, StakerAccount: structure.PublicKey{232}, P2PPeerID: "unlock-rpc-offline", Status: stake.ValidatorStatusActive, ActiveStake: 5 * stake.MinimumStakeLamports, UnlockingStake: 3 * stake.MinimumStakeLamports, UnlockEpoch: 11, UnlockUnix: 1_800_604_801, Delegations: []stake.DelegationState{{DelegatorAccount: structure.PublicKey{233}, ActiveStake: stake.MinimumStakeLamports, UnlockingStake: stake.MinimumStakeLamports, UnlockEpoch: 12, UnlockUnix: 1_800_605_801}, {DelegatorAccount: structure.PublicKey{234}, UnlockingStake: stake.MinimumStakeLamports, UnlockEpoch: 13, UnlockUnix: 1_800_606_801}}}
	encoded, err := state.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	state, err = stake.UnmarshalValidatorStateBinary(encoded)
	if err != nil {
		t.Fatal(err)
	}
	info, err := validatorInfoFromStakeState(structure.PublicKey{235}, state, state.ActiveStake)
	if err != nil {
		t.Fatal(err)
	}
	if info.UnlockEpoch != state.UnlockEpoch || info.UnlockUnix != state.UnlockUnix || info.SelfUnlockingStakeLamports != stake.MinimumStakeLamports {
		t.Fatal("self redemption display lost its own persisted clock or principal")
	}
	if len(info.Delegations) != 2 {
		t.Fatal("delegation details missing")
	}
	for i, delegation := range info.Delegations {
		if delegation.UnlockEpoch != state.Delegations[i].UnlockEpoch || delegation.UnlockUnix != state.Delegations[i].UnlockUnix {
			t.Fatal("delegation borrowed a different owner's unlock clock")
		}
	}
	after, err := state.MarshalBinary()
	if err != nil || !bytes.Equal(encoded, after) {
		t.Fatal("read-only RPC mapping changed consensus stake state")
	}
}

func TestStakeUnlockRPCKeepsLegacyZeroClockAndOverflowChecks(t *testing.T) {
	result, err := delegationInfos([]stake.DelegationState{{DelegatorAccount: structure.PublicKey{236}, UnlockingStake: stake.MinimumStakeLamports, UnlockEpoch: 8}})
	if err != nil || len(result) != 1 || result[0].UnlockEpoch != 8 || result[0].UnlockUnix != 0 {
		t.Fatal("legacy zero clock mapping changed")
	}
	if _, err := delegationInfos([]stake.DelegationState{{ActiveStake: ^uint64(0), UnlockingStake: 1}}); err == nil {
		t.Fatal("RPC deadline fields bypassed existing principal overflow checks")
	}
}
