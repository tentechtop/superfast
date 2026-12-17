package vm

import (
	"bytes"
	"math/big"
	"math/rand"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"superfast-node/structure"
)

// Independent integer reference for the fixture's 0.3% constant-product pools.
func ammOutput(amount, in, out *big.Int) *big.Int {
	withFee := new(big.Int).Mul(amount, big.NewInt(997))
	numerator := new(big.Int).Mul(withFee, out)
	denominator := new(big.Int).Add(new(big.Int).Mul(in, big.NewInt(1000)), withFee)
	return numerator.Div(numerator, denominator)
}

func TestEVMMultiPoolDEXLiquidityRoutingFlashAndRollback(t *testing.T) {
	r := newIntegrationRealm(t)
	a, b := testAddress(183), testAddress(184)
	owner, trader := EVMCallerAddress(a), EVMCallerAddress(b)
	x, y, z := r.deployFixture("FixtureToken", "X"), r.deployFixture("FixtureToken", "Y"), r.deployFixture("FixtureToken", "Z")
	xy, yz := r.deployFixture("AMMPair", x, y), r.deployFixture("AMMPair", y, z)
	router := r.deployFixture("AMMRouter")
	borrower := r.deployFixture("FlashBorrower", xy)
	max := new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), 256), big.NewInt(1))
	for _, token := range []common.Address{x, y, z} {
		r.must(a, "FixtureToken", token, "mint", 0, owner, big.NewInt(10_000_000))
		r.must(a, "FixtureToken", token, "mint", 0, trader, big.NewInt(100_000))
		for _, target := range []common.Address{xy, yz, router} {
			r.must(a, "FixtureToken", token, "approve", 0, target, max)
		}
	}
	r.must(a, "AMMPair", xy, "add", 0, big.NewInt(1_000_000), big.NewInt(2_000_000), big.NewInt(1))
	r.must(a, "AMMPair", yz, "add", 0, big.NewInt(2_000_000), big.NewInt(3_000_000), big.NewInt(1))
	r.subtest("liquidity_shares_and_failed_mint", func(t *testing.T) {
		shares := new(big.Int).Sqrt(big.NewInt(2_000_000_000_000))
		if r.number("AMMPair", xy, "totalSupply").Cmp(shares) != 0 {
			t.Fatal("initial LP sqrt")
		}
		r.rejectFixture(a, "AMMPair", xy, "add", big.NewInt(1000), big.NewInt(2000), big.NewInt(999999))
		result := r.must(a, "AMMPair", xy, "add", 0, big.NewInt(1000), big.NewInt(2000), big.NewInt(1))[0].(*big.Int)
		want := new(big.Int).Div(shares, big.NewInt(1000))
		if result.Cmp(want) != 0 {
			t.Fatal("proportional LP mint")
		}
		r.rejectFixture(b, "AMMPair", xy, "remove", big.NewInt(1), big.NewInt(0), big.NewInt(0))
		r.rejectFixture(a, "AMMPair", xy, "remove", result, big.NewInt(999999), big.NewInt(0))
		before := r.number("FixtureToken", x, "balanceOf", owner)
		amounts := r.must(a, "AMMPair", xy, "remove", 0, result, big.NewInt(0), big.NewInt(0))
		if new(big.Int).Sub(r.number("FixtureToken", x, "balanceOf", owner), before).Cmp(amounts[0].(*big.Int)) != 0 {
			t.Fatal("LP redemption")
		}
	})
	r.subtest("two_hop_quote_execution_and_replay", func(t *testing.T) {
		r.must(b, "FixtureToken", x, "approve", 0, router, big.NewInt(10000))
		amount := big.NewInt(1000)
		first := ammOutput(amount, r.number("AMMPair", xy, "reserve0"), r.number("AMMPair", xy, "reserve1"))
		want := ammOutput(first, r.number("AMMPair", yz, "reserve0"), r.number("AMMPair", yz, "reserve1"))
		beforeX, beforeZ := r.number("FixtureToken", x, "balanceOf", trader), r.number("FixtureToken", z, "balanceOf", trader)
		deadline := big.NewInt(r.inv.Sysvars.Clock.UnixTimestamp + 100)
		args := []any{xy, yz, x, y, amount, want, deadline}
		// Execute independently from the exact persisted native account bytes.
		replay := r.inv
		replay.Accounts = cloneAccounts(r.inv.Accounts)
		replay.Accounts[1] = r.actors[b]
		output := r.must(b, "AMMRouter", router, "route", 0, args...)[0].(*big.Int)
		if output.Cmp(want) != 0 {
			t.Fatal("two-hop independent quote")
		}
		result := mustEVMInstruction(t, &replay, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(router), Data: r.pack("AMMRouter", "route", args...)})
		if !bytes.Equal(result.Accounts[0].Data, r.inv.Accounts[0].Data) {
			t.Fatal("two-hop replay diverged")
		}
		if new(big.Int).Sub(beforeX, r.number("FixtureToken", x, "balanceOf", trader)).Cmp(amount) != 0 || new(big.Int).Sub(r.number("FixtureToken", z, "balanceOf", trader), beforeZ).Cmp(want) != 0 {
			t.Fatal("route balances")
		}
		for _, token := range []common.Address{x, y, z} {
			requireNumber(t, r.number("FixtureToken", token, "balanceOf", router), 0)
		}
	})
	r.subtest("second_hop_slippage_rolls_back_first_pool_and_transfers", func(t *testing.T) {
		deadline := big.NewInt(r.inv.Sysvars.Clock.UnixTimestamp + 100)
		r.rejectFixture(b, "AMMRouter", router, "route", xy, yz, x, y, big.NewInt(1000), big.NewInt(999999), deadline)
		r.rejectFixture(b, "AMMRouter", router, "route", xy, yz, x, y, big.NewInt(1000), big.NewInt(0), big.NewInt(1))
		r.must(b, "FixtureToken", x, "approve", 0, router, big.NewInt(0))
		r.rejectFixture(b, "AMMRouter", router, "route", xy, yz, x, y, big.NewInt(1000), big.NewInt(0), deadline)
	})
	r.subtest("flash_repayment_fee_reentry_and_failed_callback", func(t *testing.T) {
		r.must(a, "FixtureToken", x, "mint", 0, borrower, big.NewInt(1000))
		before := r.number("AMMPair", xy, "reserve0")
		r.rejectFixture(a, "FlashBorrower", borrower, "borrow", big.NewInt(10000), uint8(1))
		r.must(a, "FlashBorrower", borrower, "borrow", 0, big.NewInt(10000), uint8(2))
		if r.must(a, "FlashBorrower", borrower, "reentered", 0)[0].(bool) {
			t.Fatal("pair lock bypassed")
		}
		if new(big.Int).Sub(r.number("AMMPair", xy, "reserve0"), before).Int64() != 30 {
			t.Fatal("flash fee")
		}
		r.rejectFixture(a, "FlashBorrower", borrower, "flashCallback", big.NewInt(1), big.NewInt(0), make([]byte, 32))
	})
	r.subtest("seeded_bidirectional_swaps_conserve_tokens_and_constant_product", func(t *testing.T) {
		rng := rand.New(rand.NewSource(20261017))
		for i := 0; i < 64; i++ {
			input := x
			if i%2 != 0 {
				input = y
			}
			r0, r1 := r.number("AMMPair", xy, "reserve0"), r.number("AMMPair", xy, "reserve1")
			in, out := r0, r1
			if input == y {
				in, out = r1, r0
			}
			amount := big.NewInt(int64(10 + rng.Intn(999)))
			want := ammOutput(amount, in, out)
			actual := r.must(a, "AMMPair", xy, "swap", 0, input, amount, want, owner)[0].(*big.Int)
			if actual.Cmp(want) != 0 {
				t.Fatalf("swap %d quote", i)
			}
			n0, n1 := r.number("AMMPair", xy, "reserve0"), r.number("AMMPair", xy, "reserve1")
			if new(big.Int).Mul(n0, n1).Cmp(new(big.Int).Mul(r0, r1)) < 0 {
				t.Fatalf("swap %d invariant decreased", i)
			}
			if r.number("FixtureToken", x, "balanceOf", xy).Cmp(n0) != 0 || r.number("FixtureToken", y, "balanceOf", xy).Cmp(n1) != 0 {
				t.Fatal("reserves not persisted")
			}
		}
		for _, token := range []common.Address{x, y, z} {
			total := new(big.Int)
			for _, address := range []common.Address{owner, trader, xy, yz, router, borrower} {
				total.Add(total, r.number("FixtureToken", token, "balanceOf", address))
			}
			if total.Cmp(r.number("FixtureToken", token, "totalSupply")) != 0 {
				t.Fatal("DEX token supply changed")
			}
		}
	})
}

func TestEVMLendingInterestLiquidationRepaymentAndRollback(t *testing.T) {
	r := newIntegrationRealm(t)
	a, b, c := testAddress(183), testAddress(184), testAddress(185)
	lender, borrower, liquidator := EVMCallerAddress(a), EVMCallerAddress(b), EVMCallerAddress(c)
	collateral, asset := r.deployFixture("FixtureToken", "COL"), r.deployFixture("FixtureToken", "USD")
	price := new(big.Int).Mul(big.NewInt(2), big.NewInt(1_000_000_000_000_000_000))
	oracle := r.deployFixture("PriceOracle", price)
	market := r.deployFixture("LendingMarket", collateral, asset, oracle)
	r.must(a, "FixtureToken", asset, "mint", 0, lender, big.NewInt(1_000_000))
	r.must(a, "FixtureToken", asset, "mint", 0, liquidator, big.NewInt(10000))
	r.must(a, "FixtureToken", collateral, "mint", 0, borrower, big.NewInt(1000))
	max := new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), 256), big.NewInt(1))
	for _, actor := range []Address{a, b, c} {
		for _, token := range []common.Address{asset, collateral} {
			r.must(actor, "FixtureToken", token, "approve", 0, market, max)
		}
	}
	r.must(a, "LendingMarket", market, "supply", 0, big.NewInt(1_000_000))
	r.must(b, "LendingMarket", market, "depositCollateral", 0, big.NewInt(1000))
	r.subtest("borrow_limits_and_health_checks", func(t *testing.T) {
		r.must(b, "LendingMarket", market, "borrow", 0, big.NewInt(1000))
		requireNumber(t, r.number("LendingMarket", market, "debt", borrower), 1000)
		requireNumber(t, r.number("FixtureToken", asset, "balanceOf", borrower), 1000)
		r.rejectFixture(b, "LendingMarket", market, "borrow", big.NewInt(501))
		r.rejectFixture(b, "LendingMarket", market, "withdrawCollateral", big.NewInt(400))
		r.rejectFixture(c, "LendingMarket", market, "liquidate", borrower, big.NewInt(100))
		r.rejectFixture(a, "LendingMarket", market, "withdraw", big.NewInt(1_000_000))
		r.rejectFixture(b, "PriceOracle", oracle, "set", big.NewInt(1))
	})
	r.subtest("timestamp_interest_and_stale_oracle", func(t *testing.T) {
		r.inv.Sysvars.Clock.UnixTimestamp += 1000
		r.must(a, "LendingMarket", market, "accrue", 0)
		requireNumber(t, r.number("LendingMarket", market, "debt", borrower), 1010)
		r.inv.Sysvars.Clock.UnixTimestamp += 3601
		r.rejectFixture(b, "LendingMarket", market, "borrow", big.NewInt(1))
		r.rejectFixture(c, "LendingMarket", market, "liquidate", borrower, big.NewInt(10))
		// Failed calls must not persist the accrued index either.
		requireNumber(t, r.number("LendingMarket", market, "index"), 1_010_000_000_000_000_000)
		r.must(a, "PriceOracle", oracle, "set", 0, big.NewInt(1_000_000_000_000_000_000))
	})
	r.subtest("liquidation_close_factor_and_insufficient_allowance", func(t *testing.T) {
		r.rejectFixture(c, "LendingMarket", market, "liquidate", borrower, big.NewInt(900))
		r.must(c, "FixtureToken", asset, "approve", 0, market, big.NewInt(0))
		r.rejectFixture(c, "LendingMarket", market, "liquidate", borrower, big.NewInt(500))
		r.must(c, "FixtureToken", asset, "approve", 0, market, max)
		before := r.number("FixtureToken", collateral, "balanceOf", liquidator)
		seized := r.must(c, "LendingMarket", market, "liquidate", 0, borrower, big.NewInt(500))[0].(*big.Int)
		// Floor shares then ceil repayment, independently recomputed in Go.
		index := big.NewInt(1_046_370_100_000_000_000)
		shares := new(big.Int).Div(new(big.Int).Mul(big.NewInt(500), big.NewInt(1_000_000_000_000_000_000)), index)
		paid := new(big.Int).Div(new(big.Int).Add(new(big.Int).Mul(shares, index), big.NewInt(999_999_999_999_999_999)), big.NewInt(1_000_000_000_000_000_000))
		want := new(big.Int).Div(new(big.Int).Mul(paid, big.NewInt(105)), big.NewInt(100))
		if seized.Cmp(want) != 0 || new(big.Int).Sub(r.number("FixtureToken", collateral, "balanceOf", liquidator), before).Cmp(want) != 0 {
			t.Fatal("liquidation payment/collateral")
		}
		if r.number("LendingMarket", market, "index").Cmp(index) != 0 {
			t.Fatal("interest index")
		}
	})
	r.subtest("partial_full_repayment_and_deposit_redemption", func(t *testing.T) {
		r.must(a, "FixtureToken", asset, "mint", 0, borrower, big.NewInt(10000))
		before := r.number("LendingMarket", market, "debt", borrower)
		paid := r.must(b, "LendingMarket", market, "repay", 0, borrower, big.NewInt(100))[0].(*big.Int)
		if paid.Sign() <= 0 || paid.Int64() > 100 || r.number("LendingMarket", market, "debt", borrower).Cmp(before) >= 0 {
			t.Fatal("partial repay")
		}
		r.must(b, "LendingMarket", market, "repay", 0, borrower, max)
		requireNumber(t, r.number("LendingMarket", market, "debt", borrower), 0)
		requireNumber(t, r.number("LendingMarket", market, "totalDebtShares"), 0)
		remaining := r.number("LendingMarket", market, "collateral", borrower)
		r.must(b, "LendingMarket", market, "withdrawCollateral", 0, remaining)
		requireNumber(t, r.number("LendingMarket", market, "collateral", borrower), 0)
		r.must(a, "LendingMarket", market, "withdraw", 0, big.NewInt(1_000_000))
		requireNumber(t, r.number("LendingMarket", market, "totalDeposits"), 0)
		for _, token := range []common.Address{collateral, asset} {
			total := new(big.Int)
			for _, address := range []common.Address{lender, borrower, liquidator, market} {
				total.Add(total, r.number("FixtureToken", token, "balanceOf", address))
			}
			if total.Cmp(r.number("FixtureToken", token, "totalSupply")) != 0 {
				t.Fatal("lending supply conservation")
			}
		}
	})
}

func TestEVMLendingAdversarialTokenCannotLeakWritesOrReenter(t *testing.T) {
	r := newIntegrationRealm(t)
	a := testAddress(183)
	owner := EVMCallerAddress(a)
	asset := r.deployFixture("AdversarialToken")
	collateral := r.deployFixture("FixtureToken", "COL")
	oracle := r.deployFixture("PriceOracle", big.NewInt(1_000_000_000_000_000_000))
	market := r.deployFixture("LendingMarket", collateral, asset, oracle)
	r.must(a, "FixtureToken", asset, "mint", 0, owner, big.NewInt(10000))
	r.must(a, "FixtureToken", asset, "mint", 0, asset, big.NewInt(100))
	r.must(a, "FixtureToken", asset, "approve", 0, market, big.NewInt(10000))
	r.must(a, "AdversarialToken", asset, "invoke", 0, asset, r.pack("FixtureToken", "approve", market, big.NewInt(100)))
	r.must(a, "AdversarialToken", asset, "invoke", 0, market, r.pack("LendingMarket", "supply", big.NewInt(100)))
	for _, mode := range []uint8{1, 3} {
		r.must(a, "AdversarialToken", asset, "configure", 0, mode, market, []byte{})
		r.rejectFixture(a, "LendingMarket", market, "supply", big.NewInt(500))
		requireNumber(t, r.number("LendingMarket", market, "deposits", owner), 0)
		requireNumber(t, r.number("FixtureToken", asset, "balanceOf", owner), 10000)
	}
	r.must(a, "AdversarialToken", asset, "configure", 0, uint8(2), market, r.pack("LendingMarket", "withdraw", big.NewInt(100)))
	r.must(a, "LendingMarket", market, "supply", 0, big.NewInt(500))
	if !r.must(a, "AdversarialToken", asset, "attempted", 0)[0].(bool) || r.must(a, "AdversarialToken", asset, "reentered", 0)[0].(bool) {
		t.Fatal("lending callback reentry guard")
	}
	// The callback account really has a redeemable deposit: the same withdrawal
	// succeeds outside the locked call. A permission failure cannot mask this test.
	r.must(a, "AdversarialToken", asset, "configure", 0, uint8(0), common.Address{}, []byte{})
	r.must(a, "AdversarialToken", asset, "invoke", 0, market, r.pack("LendingMarket", "withdraw", big.NewInt(100)))
	requireNumber(t, r.number("LendingMarket", market, "deposits", asset), 0)
	r.must(a, "AdversarialToken", asset, "configure", 0, uint8(1), common.Address{}, []byte{})
	r.rejectFixture(a, "LendingMarket", market, "withdraw", big.NewInt(500))
	requireNumber(t, r.number("LendingMarket", market, "deposits", owner), 500)
}
