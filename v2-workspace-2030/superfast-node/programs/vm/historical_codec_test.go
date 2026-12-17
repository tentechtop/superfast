package vmprogram

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

type historicalState interface{ MarshalBinary() ([]byte, error) }

func historicalDecoder[T historicalState](decode func([]byte) (T, error)) func([]byte) (historicalState, error) {
	return func(data []byte) (historicalState, error) { return decode(data) }
}

// These fixed bytes preserve archived account visibility after removing the old
// interpreters. They deliberately exercise decoding, never historical execution.
func TestHistoricalStateFixedVectors(t *testing.T) {
	data, err := os.ReadFile("testdata/historical-state-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixtures struct{ Vectors []struct{ Name, Hex string } }
	if err := json.Unmarshal(data, &fixtures); err != nil {
		t.Fatal(err)
	}
	cases := map[string]struct {
		decode        func([]byte) (historicalState, error)
		want          historicalState
		versionOffset int
	}{
		"asset_mint":      {historicalDecoder(UnmarshalAssetMintStateBinary), AssetMintState{Version: 1, Kind: AssetKindFungible, Decimals: 6, Authority: testPublicKey(1), Supply: 123, MaxSupply: 1000, Name: "Historical Token", Symbol: "HST"}, 1},
		"asset_balance":   {historicalDecoder(UnmarshalAssetBalanceStateBinary), AssetBalanceState{Version: 1, Mint: testPublicKey(2), Owner: testPublicKey(3), Amount: 123}, 1},
		"asset_allowance": {historicalDecoder(UnmarshalAssetAllowanceStateBinary), AssetAllowanceState{Version: 1, Source: testPublicKey(4), Mint: testPublicKey(2), Owner: testPublicKey(3), Delegate: testPublicKey(5), Amount: 17}, 1},
		"stake_pool":      {historicalDecoder(UnmarshalStakePoolStateBinary), StakePoolState{Version: 1, Authority: testPublicKey(1), ValidatorAccount: testPublicKey(2), TotalShares: 100, TotalDepositedLamports: 200, DelegatedLamports: 160, RewardLamports: 3, AccumulatedRewardPerShare: 30, PendingUnstakeLamports: 40, WithdrawableLamports: 20, UnlockEpoch: 9}, 0},
		"stake_receipt":   {historicalDecoder(UnmarshalStakePoolReceiptStateBinary), StakePoolReceiptState{Version: 1, PoolAccount: testPublicKey(2), Owner: testPublicKey(3), Shares: 25, RewardDebt: 4, ClaimedRewards: 8, PendingWithdrawLamports: 10}, 0},
		"stable_mint":     {historicalDecoder(UnmarshalStablecoinMint), StablecoinMint{Decimals: 6, Creator: testPublicKey(1), Authority: testPublicKey(2), Supply: 100, Reserve: 120, PendingRedemption: 20, Limit: 1000, Name: "Historical USD", Symbol: "USDX", Currency: "USD"}, 1},
		"reward_config":   {historicalDecoder(UnmarshalRewardConfig), RewardConfig{Issuer: testPublicKey(1), Oracle: testPublicKey(2), Mint: testPublicKey(3), Cap: 1000, SignInReward: 2, VideoReward: 3, TotalClaimed: 5}, 1},
		"fundraiser":      {historicalDecoder(UnmarshalFundraiserState), FundraiserState{Mode: FundCrowdfunding, Creator: testPublicKey(1), Beneficiary: testPublicKey(2), Target: 1000, DeadlineSlot: 500, Raised: 100, Refunded: 20, Cancelled: true, Name: "Archived fundraiser"}, 1},
		"market_order":    {historicalDecoder(UnmarshalMarketOrder), MarketOrder{Seller: testPublicKey(1), TokenProgram: testPublicKey(2), Mint: testPublicKey(3), Amount: 7, TotalLamports: 100, CreatedSlot: 12, Locked: 7, Status: MarketOpen}, 1},
		"rwa_holding":     {historicalDecoder(UnmarshalRWAHolding), RWAHolding{Mint: testPublicKey(2), Owner: testPublicKey(3), Amount: 12, Approved: true, IdentityHash: "abababababababababababababababababababababababababababababababab"}, 1},
	}
	seen := make(map[string]bool)
	for _, fixture := range fixtures.Vectors {
		t.Run(fixture.Name, func(t *testing.T) {
			test, ok := cases[fixture.Name]
			if !ok || seen[fixture.Name] {
				t.Fatalf("unknown or duplicate vector %q", fixture.Name)
			}
			seen[fixture.Name] = true
			wire, err := hex.DecodeString(fixture.Hex)
			if err != nil {
				t.Fatal(err)
			}
			state, err := test.decode(wire)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(state, test.want) {
				t.Fatalf("historical fields changed: got %+v want %+v", state, test.want)
			}
			roundTrip, err := state.MarshalBinary()
			if err != nil || !bytes.Equal(roundTrip, wire) {
				t.Fatalf("historical bytes changed: %x (%v)", roundTrip, err)
			}
			badVersion := bytes.Clone(wire)
			badVersion[test.versionOffset] = 2
			for name, bad := range map[string][]byte{"truncated": wire[:len(wire)-1], "trailing": append(bytes.Clone(wire), 0), "version": badVersion} {
				if _, err := test.decode(bad); err == nil {
					t.Fatalf("accepted %s historical state", name)
				}
			}
		})
	}
	if len(seen) != len(cases) {
		t.Fatalf("historical vectors incomplete: got %d want %d", len(seen), len(cases))
	}
}
