package posnode

import (
	"testing"

	"superfast-node/consensus"
	"superfast-node/database"
)

func TestRewardConfigHotStuff2UsesTimeBudgetPolicy(t *testing.T) {
	config := nodeConfig{ConsensusProtocol: consensus.HotStuff2Protocol}
	config.Genesis.InitialSupplyLamports = 10_000_000_000_000_000_000
	config.StakeRewardExactRatioEpoch = 32
	if _, err := normalizeNodeConfig(config); err == nil {
		t.Fatal("HotStuff-2 accepted legacy ratio activation")
	}
	if config.rewardConfig().ExactStakePayoutActivationEpoch != 0 {
		t.Fatal("HotStuff-2 enabled legacy ratios")
	}
	policy := config.rewardConfig().MonetaryPolicy
	if policy.InitialInflationBps != 490 || policy.GenesisSupplyLamports != config.Genesis.InitialSupplyLamports {
		t.Fatalf("unexpected HotStuff-2 policy: %+v", policy)
	}
	config.ConsensusProtocol = ""
	if config.rewardConfig().MonetaryPolicy != consensus.DefaultRewardConfig().MonetaryPolicy {
		t.Fatal("HotStuff-2 policy changed legacy reward arithmetic")
	}
}

func TestRewardConfigUsesNetworkActivationEpoch(t *testing.T) {
	for _, epoch := range []uint64{0, 32} {
		config := nodeConfig{StakeRewardExactRatioEpoch: epoch}
		if got := config.rewardConfig().ExactStakePayoutActivationEpoch; got != epoch {
			t.Fatalf("activation epoch = %d, want %d", got, epoch)
		}
	}
}

func TestStakePayoutScheduleCannotChangeOnRestart(t *testing.T) {
	db, err := database.NewDatabase(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	node := newConsensusStatusTestNodeWithDatabase(t, db)
	node.config.StakeRewardExactRatioEpoch = 32
	if err := node.ensureStakePayoutSchedule(); err != nil {
		t.Fatal(err)
	}
	if err := node.ensureStakePayoutSchedule(); err != nil {
		t.Fatal(err)
	}
	node.config.StakeRewardExactRatioEpoch = 0
	if err := node.ensureStakePayoutSchedule(); err == nil {
		t.Fatal("restart accepted a different reward schedule")
	}
}
