package posnode

import (
	"testing"

	"superfast-node/consensus"
	"superfast-node/structure"
)

func economicNodeConfigForTest(t *testing.T) nodeConfig {
	t.Helper()
	c := minimalNodeConfigForValidation()
	c.ConsensusProtocol = consensus.HotStuff2Protocol
	c.Genesis.TreasuryAddress = structure.StageGenesisTreasuryPublicKeyBase58
	c.Genesis.InitialSupplyLamports = structure.StageGenesisSupplyLamports
	c.GenesisStartMs = 1_800_000_000_123
	c.DataPath = t.TempDir()
	return c
}

func TestHotStuff2EconomicPolicyChangesNetworkAndGenesisIdentity(t *testing.T) {
	base := economicNodeConfigForTest(t)
	first, err := normalizeNodeConfig(base)
	if err != nil {
		t.Fatal(err)
	}
	changed := base
	changed.EconomicPolicy = structure.DefaultStageEconomicPolicy()
	changed.EconomicPolicy.MinimumUnbondSeconds *= 2
	second, err := normalizeNodeConfig(changed)
	if err != nil {
		t.Fatal(err)
	}
	if first.P2PNetworkID == second.P2PNetworkID || first.GenesisHash == second.GenesisHash || first.DataPath == second.DataPath {
		t.Fatal("economic policy drift reused the original network, genesis or ledger")
	}
	if first.rewardConfig().EconomicPolicy.MinimumUnbondSeconds != 604800 || second.rewardConfig().EconomicPolicy.MinimumUnbondSeconds != 1209600 {
		t.Fatal("reward policy differs from network identity")
	}
}

func TestHotStuff2BootstrapRetainsExplicitEconomicPolicy(t *testing.T) {
	base := economicNodeConfigForTest(t)
	base.EconomicPolicy = structure.DefaultStageEconomicPolicy()
	base.EconomicPolicy.MinimumUnbondSeconds *= 2
	base.EconomicPolicy.InitialInflationBps = 300
	source, err := normalizeNodeConfig(base)
	if err != nil {
		t.Fatal(err)
	}
	manifest, err := bootstrapManifestFromConfig(source, true, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	if manifest.NetworkParameters.EconomicPolicy == nil || *manifest.NetworkParameters.EconomicPolicy != base.EconomicPolicy {
		t.Fatal("bootstrap omitted the monetary policy")
	}
	joining := minimalNodeConfigForValidation()
	joining.DataPath = t.TempDir()
	joined, err := applyBootstrapManifest(joining, manifest)
	if err != nil {
		t.Fatal(err)
	}
	if joined.EconomicPolicy != source.EconomicPolicy || joined.ChainIdentityHash != source.ChainIdentityHash || joined.rewardConfig().MonetaryPolicy.InitialInflationBps != 300 {
		t.Fatal("joined node silently changed economics")
	}
	manifest.NetworkParameters.EconomicPolicy = nil
	if _, err := applyBootstrapManifest(joining, manifest); err == nil {
		t.Fatal("HotStuff-2 accepted a manifest without economic policy")
	}
}
