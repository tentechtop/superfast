package types

import (
	"encoding/json"
	"strings"
	"testing"

	"cosmossdk.io/math"
	sdk "github.com/cosmos/cosmos-sdk/types"
)

func TestCustomInitialSupplyIsExplicitAndConservesEightBudgets(t *testing.T) {
	legacy := NewFixedState(1700000000000)
	before, _ := json.Marshal(legacy)
	if strings.Contains(string(before), "policy_version") || strings.Contains(string(before), "initial_supply") {
		t.Fatal("legacy serialization must not change")
	}
	legacy.Funds[0].Allocation = MustAmount(legacy.Funds[0].Allocation).Sub(Units(1)).String()
	legacy.Funds[6].Allocation = MustAmount(legacy.Funds[6].Allocation).Add(Units(1)).String()
	if legacy.Validate() == nil {
		t.Fatal("legacy fixed budgets cannot be changed")
	}
	custom := NewFixedState(1700000000000)
	custom.PolicyVersion = 1
	custom.InitialAmount = InitialSupply().Add(Units(1)).String()
	custom.Funds[0].Allocation = MustAmount(custom.Funds[0].Allocation).Add(Units(1)).String()
	custom.Clock.YearBase = custom.InitialAmount
	if err := custom.Validate(); err != nil {
		t.Fatal(err)
	}
	bad := custom
	bad.InitialAmount = "1"
	if bad.Validate() == nil {
		t.Fatal("initial supply must equal budgets")
	}
	bad.InitialAmount = strings.Repeat("9", 60)
	if bad.Validate() == nil {
		t.Fatal("supply unsafe for intermediate arithmetic accepted")
	}
	bad.InitialAmount = custom.InitialAmount
	bad.PolicyVersion = 2
	if bad.Validate() == nil {
		t.Fatal("unknown policy version accepted")
	}
	bad = custom
	bad.Authority = "replacement"
	if bad.Validate() == nil {
		t.Fatal("custom allocations cannot replace original authority")
	}
}

func TestFixedBudgetAndVesting(t *testing.T) {
	if IsNonzeroWalletAddress(sdk.AccAddress(make([]byte, 20))) {
		t.Fatal("zero address accepted as wallet")
	}
	s := NewFixedState(1700000000000)
	if err := s.Validate(); err != nil {
		t.Fatal(err)
	}
	total := math.ZeroInt()
	for _, f := range s.Funds {
		total = total.Add(MustAmount(f.Allocation))
	}
	if !total.Equal(InitialSupply()) || len(AuthorityKey().Key) != 32 {
		t.Fatal("fixed allocation/public authority changed")
	}
	team := s.Funds[4]
	for _, tc := range []struct {
		elapsed int64
		want    math.Int
	}{{YearMillis - 1, math.ZeroInt()}, {YearMillis, math.ZeroInt()}, {YearMillis + 3*YearMillis/2, MustAmount(team.Allocation).QuoRaw(2)}, {4 * YearMillis, MustAmount(team.Allocation)}, {5 * YearMillis, MustAmount(team.Allocation)}} {
		if got := Vested(s, team, s.GenesisMillis+tc.elapsed); !got.Equal(tc.want) {
			t.Fatalf("vesting %d: %s want %s", tc.elapsed, got, tc.want)
		}
	}
	s.Authority = "replacement"
	if s.Validate() == nil {
		t.Fatal("authority replacement accepted")
	}
}

func TestAnnualAndRollingIssuanceLimits(t *testing.T) {
	for year, expected := range []int64{490, 416, 353, 300, 255, 216, 183, 155, 150, 150} {
		if AnnualBPS(int64(year)) != expected {
			t.Fatalf("rate year %d", year)
		}
	}
	s := NewFixedState(1700000000000)
	supply := InitialSupply()
	for day := int64(1); day <= 1000; day++ {
		before := supply
		mint, err := Advance(&s, s.GenesisMillis+day*DayMillis, day, supply)
		if err != nil {
			t.Fatal(err)
		}
		history := math.ZeroInt()
		for _, b := range s.Clock.Buckets {
			history = history.Add(MustAmount(b.Minted))
		}
		// Integer equivalent of M+m <= 4.9% * (C-M), independent of annual changes.
		if mint.MulRaw(10000).GT(before.MulRaw(490).Sub(history.MulRaw(10490))) {
			t.Fatal("rolling cap exceeded")
		}
		RecordMint(&s, mint)
		supply = supply.Add(mint)
		if err := s.Validate(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestExpiredEntitlementAndClockValidation(t *testing.T) {
	s := NewFixedState(1700000000000)
	first, err := Advance(&s, s.GenesisMillis+DayMillis, 1, InitialSupply())
	if err != nil {
		t.Fatal(err)
	}
	// No eligible signer: advance the clock without minting, then only the next day's credit remains.
	next, err := Advance(&s, s.GenesisMillis+2*DayMillis, 2, InitialSupply())
	if err != nil {
		t.Fatal(err)
	}
	if next.GT(first.AddRaw(1)) {
		t.Fatal("unused credit carried forward")
	}
	if _, err := Advance(&s, s.GenesisMillis+DayMillis, 3, InitialSupply()); err == nil {
		t.Fatal("time reversal accepted")
	}
	if _, err := Advance(&s, s.GenesisMillis+3*DayMillis, 4, InitialSupply()); err == nil {
		t.Fatal("height gap accepted")
	}
	long := NewFixedState(1700000000000)
	mint, err := Advance(&long, long.GenesisMillis+3*YearMillis+DayMillis, 1, InitialSupply())
	if err != nil {
		t.Fatal(err)
	}
	maximum := InitialSupply().MulRaw(AnnualBPS(3)).MulRaw(DayMillis).QuoRaw(10000).QuoRaw(YearMillis)
	if !mint.Equal(maximum) {
		t.Fatal("past years credited after downtime")
	}
}

func TestBurnCannotReopenRollingBudget(t *testing.T) {
	s := NewFixedState(1700000000000)
	mint, err := Advance(&s, s.GenesisMillis+364*DayMillis, 1, InitialSupply())
	if err != nil {
		t.Fatal(err)
	}
	RecordMint(&s, mint)
	more, err := Advance(&s, s.GenesisMillis+364*DayMillis+1, 2, InitialSupply().QuoRaw(2))
	if err != nil {
		t.Fatal(err)
	}
	if !more.IsZero() {
		t.Fatal("burn reopened annual issuance budget")
	}
}
