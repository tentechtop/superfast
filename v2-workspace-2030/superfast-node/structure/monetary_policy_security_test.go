package structure

import (
	"math"
	"math/big"
	"testing"
)

// Keep this historical fixture explicit: changing future defaults must not
// erase evidence of the old epoch arithmetic or rewrite historical ledgers.
func securityLegacyMonetaryPolicy() MonetaryPolicy {
	return MonetaryPolicy{
		GenesisSupplyLamports:    10_000_000_000_000_000_000,
		InitialInflationBps:      500,
		TerminalInflationBps:     150,
		InflationDecayBpsPerYear: 1500,
		SlotsPerYear:             78_840_000,
		SlotsPerEpoch:            432_000,
	}
}

func securityFloorRatio(base, rate, elapsed, duration uint64) *big.Int {
	numerator := new(big.Int).SetUint64(base)
	numerator.Mul(numerator, new(big.Int).SetUint64(rate))
	numerator.Mul(numerator, new(big.Int).SetUint64(elapsed))
	denominator := new(big.Int).Mul(big.NewInt(10_000), new(big.Int).SetUint64(duration))
	return numerator.Quo(numerator, denominator)
}

func TestMonetaryPolicySecurityLegacyEpochRoundingAndUint64Boundaries(t *testing.T) {
	policy := securityLegacyMonetaryPolicy()
	for _, supply := range []uint64{0, 1, 19, 20, 10_000_000_000_000_000_000, math.MaxUint64} {
		for _, slots := range []uint64{0, 1, 8, 432_000, 78_840_000, math.MaxUint64} {
			want := securityFloorRatio(supply, 500, slots, policy.SlotsPerYear)
			got, err := policy.InflationLamportsForEpoch(supply, 0, slots)
			if !want.IsUint64() {
				if err == nil {
					t.Fatalf("supply=%d slots=%d: an overflowing reward was accepted: %d", supply, slots, got)
				}
				continue
			}
			if err != nil || got != want.Uint64() {
				t.Fatalf("supply=%d slots=%d: got %d, %v; exact floor=%s", supply, slots, got, err, want)
			}
			// Verify a floor inequality, not a rounded floating-point estimate.
			numerator := new(big.Int).Mul(new(big.Int).SetUint64(supply), big.NewInt(500))
			numerator.Mul(numerator, new(big.Int).SetUint64(slots))
			denominator := new(big.Int).Mul(big.NewInt(10_000), new(big.Int).SetUint64(policy.SlotsPerYear))
			lower := new(big.Int).Mul(new(big.Int).SetUint64(got), denominator)
			upper := new(big.Int).Mul(new(big.Int).Add(new(big.Int).SetUint64(got), big.NewInt(1)), denominator)
			if lower.Cmp(numerator) > 0 || upper.Cmp(numerator) <= 0 {
				t.Fatal("reward violated exact downward rounding")
			}
		}
	}
	if _, err := policy.InflationBpsForEpoch(math.MaxUint64); err == nil {
		t.Fatal("epoch-to-slot multiplication overflow was accepted")
	}
}

func TestMonetaryPolicySecurityLegacyNominalRatesCanExceedFivePercent(t *testing.T) {
	for _, rate := range []uint16{500, 499} {
		policy := securityLegacyMonetaryPolicy()
		policy.InitialInflationBps = rate
		initial := policy.GenesisSupplyLamports
		supply := initial
		remaining := policy.SlotsPerYear
		for epoch := uint64(0); remaining > 0; epoch++ {
			slots := policy.SlotsPerEpoch
			if slots > remaining {
				slots = remaining
			}
			reward, err := policy.InflationLamportsForEpoch(supply, epoch, slots)
			if err != nil || reward > math.MaxUint64-supply {
				t.Fatalf("historical yearly simulation failed at epoch %d: reward=%d err=%v", epoch, reward, err)
			}
			supply += reward
			remaining -= slots
		}
		minted := supply - initial
		if minted <= initial/20 {
			t.Fatalf("the legacy %d-bps counterexample no longer exceeds 5%%: minted=%d", rate, minted)
		}
		percent := new(big.Rat).SetFrac(new(big.Int).SetUint64(minted), new(big.Int).SetUint64(initial))
		percent.Mul(percent, big.NewRat(100, 1))
		t.Logf("legacy %d bps, 182 full epochs and one half epoch: minted=%d; effective year=%s%%", rate, minted, percent.FloatString(12))
	}
}

func TestMonetaryPolicySecurityEpochUnitsAndWallTimeAreDifferent(t *testing.T) {
	policy := securityLegacyMonetaryPolicy()
	// H2 currently counts committee epochs in eight finalized blocks. The old
	// monetary-policy field still describes 432,000 slots per economic epoch.
	const hotStuff2EpochBlocks = uint64(8)
	firstDecayEpoch := (policy.SlotsPerYear + policy.SlotsPerEpoch - 1) / policy.SlotsPerEpoch
	rate, err := policy.InflationBpsForEpoch(firstDecayEpoch)
	if err != nil || firstDecayEpoch != 183 || rate != 425 {
		t.Fatalf("unexpected historical decay boundary: epoch=%d rate=%d err=%v", firstDecayEpoch, rate, err)
	}
	terminalEpoch := uint64(1460)
	terminal, err := policy.InflationBpsForEpoch(terminalEpoch)
	if err != nil || terminal != 150 {
		t.Fatalf("terminal boundary: rate=%d err=%v", terminal, err)
	}
	t.Logf("legacy epoch-unit mismatch: first decay after %d H2 blocks, terminal rate by %d blocks", firstDecayEpoch*hotStuff2EpochBlocks, terminalEpoch*hotStuff2EpochBlocks)
	// No wall-clock duration is an input to the legacy function. Equal elapsed
	// time with faster finalized blocks therefore permits more epoch payouts.
	slow, fast := policy.GenesisSupplyLamports, policy.GenesisSupplyLamports
	for epoch := uint64(1); epoch <= 16; epoch++ {
		reward, err := policy.InflationLamportsForEpoch(fast, epoch, hotStuff2EpochBlocks)
		if err != nil {
			t.Fatal(err)
		}
		fast += reward
		if epoch <= 4 {
			reward, err := policy.InflationLamportsForEpoch(slow, epoch, hotStuff2EpochBlocks)
			if err != nil {
				t.Fatal(err)
			}
			slow += reward
		}
	}
	if fast <= slow {
		t.Fatal("legacy block-count timing counterexample was not reproduced")
	}
	t.Logf("same modeled elapsed time, 4 vs 16 eight-block epochs: minted %d vs %d", slow-policy.GenesisSupplyLamports, fast-policy.GenesisSupplyLamports)
}

func TestMonetaryPolicySecurityFixedYearBudgetModel(t *testing.T) {
	// Independent integer oracle for the time-based production rule being
	// designed. This model is not evidence that a node already enforces it.
	const yearMillis = uint64(365 * 24 * 60 * 60 * 1000)
	const capBps = uint64(499) // Strictly below 5%, with no intra-year rebasing.
	for _, base := range []uint64{0, 1, 19, 20, 10_000_000_000_000_000_000, math.MaxUint64} {
		full := securityFloorRatio(base, capBps, yearMillis, yearMillis)
		fivePercent := new(big.Int).Quo(new(big.Int).SetUint64(base), big.NewInt(20))
		if full.Cmp(fivePercent) > 0 {
			t.Fatal("499-bps annual budget exceeded the five-percent floor")
		}
		for _, elapsed := range []uint64{0, 1, yearMillis / 3, yearMillis / 2, yearMillis - 1, yearMillis} {
			budget := securityFloorRatio(base, capBps, elapsed, yearMillis)
			if budget.Cmp(full) > 0 || !budget.IsUint64() {
				t.Fatal("partial-year budget exceeded its annual budget or uint64")
			}
			// Saturate by remaining supply space; never wrap a uint64 supply.
			headroom := math.MaxUint64 - base
			mint := budget.Uint64()
			if mint > headroom {
				mint = headroom
			}
			if base+mint < base || base == math.MaxUint64 && mint != 0 {
				t.Fatal("supply-headroom clipping failed")
			}
		}
	}
	// Partitioning a fixed cumulative time budget must telescope to the same
	// total, even with repeated timestamps. Comparing a single payout with a
	// fragmented schedule also exercises rounding dust, rather than assuming
	// equal per-block rewards or repeatedly rebasing on an enlarged supply.
	base := uint64(10_000_000_000_000_000_019)
	end := yearMillis / 3
	want := securityFloorRatio(base, capBps, end, yearMillis)
	for _, times := range [][]uint64{{end}, {0, end, end, end}, {1, end / 7, end / 2, end / 2, end - 1, end}} {
		minted := new(big.Int)
		for _, elapsed := range times {
			cumulative := securityFloorRatio(base, capBps, elapsed, yearMillis)
			available := new(big.Int).Sub(cumulative, minted)
			if available.Sign() < 0 {
				t.Fatal("nondecreasing timestamps produced a negative mint budget")
			}
			minted.Add(minted, available)
		}
		if minted.Cmp(want) != 0 {
			t.Fatal("time-budget rounding changed with payout fragmentation or repeated timestamps")
		}
	}
}
