package posnode

import (
	"testing"

	"superfast-node/programs/stake"
	"superfast-node/rpc"
)

func TestRewardWithdrawalUnderfundingDoesNotHideValidatorList(t *testing.T) {
	node, _, _ := newRPCIntegrationTestNode(t)
	for _, name := range []string{"first", "second"} {
		validator := mustStructureKeyPair("withdrawal-rpc-validator-" + name)
		owner := mustStructureKeyPair("withdrawal-rpc-owner-" + name)
		consensus := mustStructureKeyPair("withdrawal-rpc-consensus-" + name)
		// This legacy fixture has stake backing but no rent reserve.
		addValidatorStakeAccountToLedger(t, node.ledger, validator.PublicKey, stake.ValidatorState{
			ConsensusPublicKey: consensus.PublicKey, StakerAccount: owner.PublicKey,
			P2PPeerID: "withdrawal-rpc-" + name, Status: stake.ValidatorStatusActive,
			ActiveStake: stake.MinimumStakeLamports,
		})
	}
	server := rpc.NewServer(rpc.ServerConfig{Logger: node.logger}, rpc.NewPublicRouter(node))
	response := postPosNodeJSONRPC(t, server, 1, rpc.MethodGetValidatorSet, []any{})
	result := decodePosNodeRPCResult[rpc.ValidatorSetResult](t, response)
	if len(result.Validators) != 2 {
		t.Fatalf("underfunded validator obscured the list: %+v", result)
	}
	for _, validator := range result.Validators {
		if validator.WithdrawableRewardLamports != 0 || validator.RewardWithdrawalError == "" || validator.StakerAddress == "" {
			t.Fatalf("unsafe or unobservable withdrawal status: %+v", validator)
		}
	}
}
