package consensus

import (
	"math"
	"math/big"
	"testing"

	"superfast-node/structure"
)

type issuancePropertyFixture struct {
	state ChainState
	input BlockRewardInput
	last  BlockRewardInput
	mint  uint64
}

func newIssuancePropertyFixture(t *testing.T, supply uint64) *issuancePropertyFixture {
	t.Helper()
	rent, err := structure.DefaultRentConfig.MinimumBalance(structure.HotStuff2IssuanceAccountDataSize)
	if err != nil || supply < rent {
		t.Fatalf("invalid property fixture supply: rent=%d err=%v", rent, err)
	}
	f := &issuancePropertyFixture{
		state: ChainState{Accounts: []structure.AddressedAccount{
			{Address: structure.HotStuff2IssuanceAccountID, Account: structure.Account{Lamports: rent,
				Owner: structure.HotStuff2IssuanceOwnerID, Data: make([]byte, structure.HotStuff2IssuanceAccountDataSize)}},
			{Address: structure.PublicKey{81}, Account: structure.Account{Lamports: supply - rent,
				Owner: structure.DefaultBuiltinProgramIDs.System}},
		}},
		input: BlockRewardInput{ChainID: "hotstuff2-issuance-property-offline", ConsensusProtocol: HotStuff2Protocol,
			Height: 1, GenesisTimestampUnixMilli: 20_000 * hotStuff2DayMillis,
			Config: DefaultRewardConfig(), RentConfig: structure.DefaultRentConfig},
	}
	f.settle(t, 0, 0, false)
	return f
}

func (f *issuancePropertyFixture) settle(t *testing.T, elapsed int64, epoch uint64, useFullPool bool) *hotStuff2IssuanceBudget {
	t.Helper()
	input := f.input
	input.TimestampUnixMilli = input.GenesisTimestampUnixMilli + elapsed
	input.EpochID = epoch
	budget, err := beginHotStuff2Issuance(f.state, input)
	if err != nil {
		t.Fatalf("begin issuance height=%d epoch=%d elapsed=%d: %v", input.Height, epoch, elapsed, err)
	}
	actual := uint64(0)
	if useFullPool {
		actual = budget.PoolLamports
		if actual > math.MaxUint64-f.state.Accounts[1].Account.Lamports {
			t.Fatal("recipient overflow before reward application")
		}
		f.state.Accounts[1].Account.Lamports += actual
	}
	minted, err := finishHotStuff2Issuance(&f.state, input, budget)
	if err != nil || minted != actual {
		t.Fatalf("finish issuance: minted=%d want=%d err=%v", minted, actual, err)
	}
	f.last, f.mint = input, minted
	f.input.Height++
	return budget
}

func (f *issuancePropertyFixture) clock(t *testing.T) hotStuff2IssuanceState {
	t.Helper()
	clock, err := unmarshalHotStuff2Issuance(f.state.Accounts[0].Account.Data)
	if err != nil {
		t.Fatal(err)
	}
	return clock
}

func (f *issuancePropertyFixture) supply(t *testing.T) uint64 {
	t.Helper()
	value := new(big.Int)
	for _, entry := range f.state.Accounts {
		value.Add(value, new(big.Int).SetUint64(entry.Account.Lamports))
	}
	if !value.IsUint64() {
		t.Fatalf("total supply overflowed uint64: %s", value)
	}
	return value.Uint64()
}

func issuancePropertyAnnualFloor(base uint64, elapsed int64, rate uint64) uint64 {
	n := new(big.Int).Mul(new(big.Int).SetUint64(base), new(big.Int).SetUint64(rate))
	n.Mul(n, big.NewInt(elapsed))
	n.Quo(n, new(big.Int).Mul(big.NewInt(10_000), big.NewInt(hotStuff2YearMillis)))
	return n.Uint64()
}

func TestHotStuff2IssuancePropertyExactFloorAndFixedYearBase(t *testing.T) {
	const initial = uint64(10_000_000_000_000_000_019)
	f := newIssuancePropertyFixture(t, initial)
	for epoch, elapsed := range []int64{1, 2, hotStuff2DayMillis / 3, hotStuff2YearMillis / 3} {
		f.settle(t, elapsed, uint64(epoch+1), true)
		want := issuancePropertyAnnualFloor(initial, elapsed, 490)
		clock := f.clock(t)
		if got := f.supply(t) - initial; got != want || clock.YearReleased != want || clock.YearBase != initial {
			t.Fatalf("elapsed=%d: minted=%d released=%d base=%d, want floor=%d base=%d", elapsed, got, clock.YearReleased, clock.YearBase, want, initial)
		}
	}
}

func TestHotStuff2IssuancePropertySameTimestampEpochAndReplay(t *testing.T) {
	f := newIssuancePropertyFixture(t, 10_000_000_000_000_000_000)
	f.settle(t, hotStuff2YearMillis/2, 1, true)
	supply := f.supply(t)
	for epoch := uint64(2); epoch <= 257; epoch++ {
		if pool := f.settle(t, hotStuff2YearMillis/2, epoch, true).PoolLamports; pool != 0 {
			t.Fatalf("same timestamp epoch=%d released %d additional lamports", epoch, pool)
		}
	}
	if f.supply(t) != supply {
		t.Fatal("same timestamp additional blocks changed supply")
	}
	if pool := f.settle(t, hotStuff2YearMillis/2+hotStuff2DayMillis, 257, true).PoolLamports; pool != 0 {
		t.Fatal("the same epoch settled twice")
	}
	if _, err := beginHotStuff2Issuance(f.state, f.last); err == nil {
		t.Fatal("the same finalized height replayed its issuance state transition")
	}
}

func TestHotStuff2IssuancePropertyYearBoundaryRetainsRollingCap(t *testing.T) {
	const initial = uint64(10_000_000_000_000_000_000)
	f := newIssuancePropertyFixture(t, initial)
	f.settle(t, hotStuff2YearMillis-1, 1, true)
	oldMint := f.mint
	before := f.supply(t)
	if pool := f.settle(t, hotStuff2YearMillis, 2, true).PoolLamports; pool != 0 {
		t.Fatal("an annual boundary granted a second full annual allowance")
	}
	pool := f.settle(t, hotStuff2YearMillis+hotStuff2DayMillis, 3, true).PoolLamports
	windowMint := new(big.Int).Add(new(big.Int).SetUint64(oldMint), new(big.Int).SetUint64(pool))
	limit := new(big.Int).Mul(new(big.Int).SetUint64(initial), big.NewInt(490))
	if new(big.Int).Mul(windowMint, big.NewInt(10_000)).Cmp(limit) > 0 {
		t.Fatal("cross-year gross mint exceeded 4.90% of its pre-window supply")
	}
	clock := f.clock(t)
	if clock.Year != 1 || clock.YearBase != before {
		t.Fatalf("annual basis did not reset exactly once: year=%d base=%d want=%d", clock.Year, clock.YearBase, before)
	}
}

func TestHotStuff2IssuancePropertyDailyBucketsExpireConservatively(t *testing.T) {
	f := newIssuancePropertyFixture(t, 10_000_000_000_000_000_000)
	f.settle(t, hotStuff2DayMillis, 1, true)
	minted := f.mint
	if minted == 0 {
		t.Fatal("fixture needs a nonzero first-day mint")
	}
	for epoch, day := range []int64{365, 366} {
		f.settle(t, day*hotStuff2DayMillis, uint64(epoch+2), false)
		if bucket := f.clock(t).Buckets[1]; bucket.Day != 1 || bucket.Amount != minted {
			t.Fatalf("day=%d prematurely cleared day-1 mint: %+v", day, bucket)
		}
	}
	f.settle(t, 367*hotStuff2DayMillis, 4, false)
	if bucket := f.clock(t).Buckets[1]; bucket.Amount != 0 || bucket.Day != 0 {
		t.Fatalf("expired day-1 mint was retained at day 367: %+v", bucket)
	}
}

func TestHotStuff2IssuancePropertyNoMultiYearOrUnallocatedCatchup(t *testing.T) {
	const initial = uint64(10_000_000_000_000_000_000)
	f := newIssuancePropertyFixture(t, initial)
	f.settle(t, hotStuff2YearMillis/3, 1, false) // No eligible weight: entitlement is forfeited.
	if pool := f.settle(t, hotStuff2YearMillis/3, 2, true).PoolLamports; pool != 0 {
		t.Fatal("unallocated annual budget was paid by a later block at the same time")
	}
	pool := f.settle(t, 4*hotStuff2YearMillis+hotStuff2YearMillis/2, 3, true).PoolLamports
	if pool > issuancePropertyAnnualFloor(initial, hotStuff2YearMillis/2, 490) {
		t.Fatal("a multi-year outage caught up missed annual allocations")
	}
	clock := f.clock(t)
	if clock.Year != 4 || clock.YearBase != initial {
		t.Fatalf("outage reset to wrong year or supply: year=%d base=%d", clock.Year, clock.YearBase)
	}
}

func TestHotStuff2IssuancePropertyBurnCannotIncreaseRollingMint(t *testing.T) {
	f := newIssuancePropertyFixture(t, 10_000_000_000_000_000_000)
	f.settle(t, hotStuff2YearMillis/2, 1, true)
	priorMint := f.mint
	f.state.Accounts[1].Account.Lamports = priorMint / 10 // Sharp burn before the next reward transition.
	if f.supply(t) >= priorMint {
		t.Fatal("fixture did not reduce current supply below its retained gross mint")
	}
	if pool := f.settle(t, hotStuff2YearMillis/2+hotStuff2DayMillis, 2, true).PoolLamports; pool != 0 {
		t.Fatal("negative rolling numerator wrapped or burn increased minting allowance")
	}
}

func TestHotStuff2IssuancePropertyUint64HeadroomAndUnauthorizedMint(t *testing.T) {
	for _, headroom := range []uint64{0, 7} {
		f := newIssuancePropertyFixture(t, math.MaxUint64-headroom)
		pool := f.settle(t, hotStuff2YearMillis/2, 1, true).PoolLamports
		if pool != headroom || f.supply(t) != math.MaxUint64 {
			t.Fatalf("headroom=%d: pool=%d supply=%d", headroom, pool, f.supply(t))
		}
		if pool := f.settle(t, hotStuff2YearMillis/2+1, 2, true).PoolLamports; pool != 0 {
			t.Fatal("maximal supply wrapped while processing another issuance block")
		}
	}
	f := newIssuancePropertyFixture(t, 10_000_000_000_000_000_000)
	input := f.input
	input.TimestampUnixMilli = input.GenesisTimestampUnixMilli + hotStuff2YearMillis/2
	input.EpochID = 1
	budget, err := beginHotStuff2Issuance(f.state, input)
	if err != nil {
		t.Fatal(err)
	}
	f.state.Accounts[1].Account.Lamports += budget.PoolLamports + 1
	if _, err := finishHotStuff2Issuance(&f.state, input, budget); err == nil {
		t.Fatal("an extra lamport beyond the authorized annual/rolling pool was accepted")
	}
}

func TestHotStuff2IssuancePropertyRollingWindowAcrossIrregularBlocksAndBurns(t *testing.T) {
	type change struct {
		time       int64
		mint, burn uint64
	}
	f := newIssuancePropertyFixture(t, 10_000_000_000_000_000_000)
	var events []change
	var elapsed int64
	var epoch uint64
	for index := 1; index <= 800; index++ {
		elapsed += int64(6+(index*17)%43)*60*60*1000 + int64(index%137)
		if index%3 != 0 {
			epoch++
		}
		burn := uint64(0)
		if index%47 == 0 {
			burn = f.state.Accounts[1].Account.Lamports / 20
			f.state.Accounts[1].Account.Lamports -= burn
		}
		f.settle(t, elapsed, epoch, index%5 != 0)
		events = append(events, change{time: elapsed, mint: f.mint, burn: burn})
		gross, burned := new(big.Int), new(big.Int)
		for _, event := range events {
			if event.time >= elapsed-hotStuff2YearMillis {
				gross.Add(gross, new(big.Int).SetUint64(event.mint))
				burned.Add(burned, new(big.Int).SetUint64(event.burn))
			}
		}
		startSupply := new(big.Int).Sub(new(big.Int).SetUint64(f.supply(t)), gross)
		startSupply.Add(startSupply, burned)
		lhs := new(big.Int).Mul(new(big.Int).Set(gross), big.NewInt(10_000))
		rhs := new(big.Int).Mul(startSupply, big.NewInt(490))
		if startSupply.Sign() <= 0 || lhs.Cmp(rhs) > 0 {
			t.Fatalf("block=%d elapsed=%d violated independent rolling gross-mint inequality", index, elapsed)
		}
	}
}
