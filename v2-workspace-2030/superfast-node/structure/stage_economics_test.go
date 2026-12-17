package structure

import "testing"

func TestStageEconomicPolicyPinsRatesAllocationAndTimeWindows(t *testing.T) {
	p := DefaultStageEconomicPolicy()
	if err := p.Validate(); err != nil {
		t.Fatal(err)
	}
	if p.InitialInflationBps != 490 || p.MinimumUnbondSeconds != 604800 || p.TeamCliffSeconds != 31536000 || p.TeamLinearSeconds != 94608000 {
		t.Fatal("stage defaults changed")
	}
	if (StageEconomicPolicy{}).Normalize() != p || (StageEconomicPolicy{}).Hash() != p.Hash() {
		t.Fatal("default policy normalization is inconsistent")
	}
	for _, mutate := range []func(*StageEconomicPolicy){func(p *StageEconomicPolicy) { p.Version++ }, func(p *StageEconomicPolicy) { p.InitialInflationBps = 500 }, func(p *StageEconomicPolicy) { p.InitialInflationBps = 149 }, func(p *StageEconomicPolicy) { p.MinimumUnbondSeconds = 604799 }, func(p *StageEconomicPolicy) { p.TeamCliffSeconds-- }, func(p *StageEconomicPolicy) { p.TeamLinearSeconds-- }} {
		bad := p
		mutate(&bad)
		if bad.Validate() == nil {
			t.Fatal("unsafe or unsupported stage policy accepted")
		}
	}
	changed := p
	changed.MinimumUnbondSeconds *= 2
	if changed.Hash() == p.Hash() {
		t.Fatal("unbonding policy is not bound to its fingerprint")
	}
	changed = p
	changed.InitialInflationBps = 300
	if changed.Validate() != nil || changed.Hash() == p.Hash() {
		t.Fatal("explicit lower issuance target has no distinct network policy")
	}
	var total uint64
	for purpose := TreasuryCommunity; purpose <= TreasuryAirdrop; purpose++ {
		total += purpose.BasisPoints()
	}
	if total != 10000 || TreasuryTeam.BasisPoints()+TreasuryFounder.BasisPoints() != 1000 || TreasuryFounder.BasisPoints() != 200 || TreasuryCommunity.BasisPoints()+TreasuryAirdrop.BasisPoints() != 3000 || TreasuryAirdrop.BasisPoints() != 1 {
		t.Fatal("purpose suballocations do not sum to the approved budget")
	}
}
