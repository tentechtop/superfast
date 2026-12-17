package app

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"cosmossdk.io/math"
	storetypes "cosmossdk.io/store/types"
	"github.com/cosmos/cosmos-sdk/codec"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	sdk "github.com/cosmos/cosmos-sdk/types"
	sdktx "github.com/cosmos/cosmos-sdk/types/tx"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
	banktypes "github.com/cosmos/cosmos-sdk/x/bank/types"
	genutiltypes "github.com/cosmos/cosmos-sdk/x/genutil/types"
	stakingtypes "github.com/cosmos/cosmos-sdk/x/staking/types"
	"github.com/ethereum/go-ethereum/common"
	gethtypes "github.com/ethereum/go-ethereum/core/types"
	"superfast.local/cosmos/x/economy"
	et "superfast.local/cosmos/x/economy/types"
)

func (a *App) installEconomy() {
	key := storetypes.NewKVStoreKey(et.ModuleName)
	if err := a.RegisterStores(key); err != nil {
		panic(err)
	}
	a.EconomyKeeper = economy.Keeper{Key: key, Bank: a.BankKeeper, Distribution: a.DistributionKeeper, Staking: a.StakingKeeper, IsWallet: func(ctx sdk.Context, address sdk.AccAddress) bool {
		if !et.IsNonzeroWalletAddress(address) || a.BankKeeper.BlockedAddr(address) {
			return false
		}
		if _, ok := a.AccountKeeper.GetAccount(ctx, address).(sdk.ModuleAccountI); ok {
			return false
		}
		hash := a.EVMKeeper.GetCodeHash(ctx, common.BytesToAddress(address))
		return hash == (common.Hash{}) || hash == gethtypes.EmptyCodeHash
	}}
	if err := a.RegisterModules(economy.AppModule{Keeper: a.EconomyKeeper}); err != nil {
		panic(err)
	}
}

// InstallFixedEconomyGenesis allocates the entire 10 billion exactly once.
// Only the original public key is used; no private authority or beneficiary is generated.
func InstallFixedEconomyGenesis(cdc codec.Codec, state map[string]json.RawMessage, genesisMillis int64) error {
	policy := et.NewFixedState(genesisMillis)
	var bank banktypes.GenesisState
	cdc.MustUnmarshalJSON(state["bank"], &bank)
	if len(bank.Balances) != 0 {
		return fmt.Errorf("fixed-policy initialization requires an empty allocation")
	}
	var auth authtypes.GenesisState
	cdc.MustUnmarshalJSON(state["auth"], &auth)
	auth.Params.TxSigLimit = 12
	account := authtypes.NewBaseAccount(et.Authority(), et.AuthorityKey(), 0, 0)
	packed, err := codectypes.NewAnyWithValue(account)
	if err != nil {
		return err
	}
	auth.Accounts = append(auth.Accounts, packed)
	bank.Balances = append(bank.Balances, banktypes.Balance{Address: et.Authority().String(), Coins: sdk.NewCoins(sdk.NewCoin(BaseDenom, et.Units(10)))})
	for _, fund := range policy.Funds {
		module := authtypes.NewEmptyModuleAccount(et.FundModule(fund.Name))
		packed, err := codectypes.NewAnyWithValue(module)
		if err != nil {
			return err
		}
		auth.Accounts = append(auth.Accounts, packed)
		bank.Balances = append(bank.Balances, banktypes.Balance{Address: module.GetAddress().String(), Coins: sdk.NewCoins(sdk.NewCoin(BaseDenom, et.MustAmount(fund.Allocation).Sub(et.MustAmount(fund.Spent))))})
	}
	bank.Supply = sdk.NewCoins(sdk.NewCoin(BaseDenom, et.InitialSupply()))
	state["auth"] = cdc.MustMarshalJSON(&auth)
	state["bank"] = cdc.MustMarshalJSON(&bank)
	state[et.ModuleName], err = json.Marshal(policy)
	return err
}

func ValidateEconomicNetwork(chainID string, stateBytes []byte, genesisTime time.Time, initialHeight int64) error {
	var state map[string]json.RawMessage
	if err := json.Unmarshal(stateBytes, &state); err != nil {
		return err
	}
	policy, err := et.Decode(state[et.ModuleName])
	if err != nil {
		return err
	}
	development := strings.HasPrefix(chainID, "superfast-local-") || strings.HasPrefix(chainID, "superfast-testnet-")
	if !development && !policy.Enabled {
		return fmt.Errorf("public superfast network requires the fixed economic policy; test allocations require local/testnet chain IDs")
	}
	if policy.Enabled {
		if initialHeight == 0 {
			initialHeight = 1
		}
		if policy.Clock.LastHeight != initialHeight-1 {
			return fmt.Errorf("economic clock must immediately precede the genesis initial height")
		}
		if policy.Clock.LastHeight == 0 && policy.GenesisMillis != genesisTime.UnixMilli() {
			return fmt.Errorf("initial economic clock must match consensus genesis time")
		}
		if genesisTime.UnixMilli() < policy.Clock.LastMillis {
			return fmt.Errorf("genesis time cannot precede the exported economic clock")
		}
	}
	if policy.Enabled && policy.Clock.LastHeight == 0 {
		var genutil struct {
			GenTxs []json.RawMessage `json:"gen_txs"`
		}
		if err := json.Unmarshal(state["genutil"], &genutil); err != nil {
			return err
		}
		if len(genutil.GenTxs) != len(policy.Bootstrap) {
			return fmt.Errorf("each bootstrap allocation needs its signed validator registration before starting")
		}
	}
	return nil
}

func validateEconomicGenesis(cdc codec.JSONCodec, state map[string]json.RawMessage) error {
	policy, err := et.Decode(state[et.ModuleName])
	if err != nil {
		return err
	}
	if !policy.Enabled {
		return nil
	}
	if policy.Clock.LastHeight != 0 {
		return nil
	} // exported state is checked by module state invariants, not reset to genesis
	initial, err := policy.InitialAmountOf()
	if err != nil {
		return err
	}
	if policy.Clock.LastMillis != policy.GenesisMillis || policy.Clock.Year != 0 || policy.Clock.YearBase != initial.String() || policy.Clock.Released != "0" || len(policy.Clock.Buckets) != 0 {
		return fmt.Errorf("initial issuance clock must start at genesis without prior credit")
	}
	if len(policy.Governors) != 0 || policy.Threshold != 0 {
		return fmt.Errorf("initial governance must await the original authority's signature")
	}
	var bank banktypes.GenesisState
	if err := cdc.UnmarshalJSON(state["bank"], &bank); err != nil {
		return err
	}
	total := sdk.NewCoins()
	balances := map[string]sdk.Coins{}
	for _, b := range bank.Balances {
		if _, ok := balances[b.Address]; ok {
			return fmt.Errorf("duplicate genesis balance")
		}
		balances[b.Address] = b.Coins
		total = total.Add(b.Coins...)
	}
	if len(total) != 1 || total[0].Denom != BaseDenom || !total[0].Amount.Equal(initial) {
		return fmt.Errorf("economic policy requires bank balances to equal the initial supply")
	}
	expectedBalances := map[string]math.Int{et.Authority().String(): et.Units(10)}
	expectedSpent := map[string]math.Int{"operations": et.Units(10)}
	add := func(target map[string]math.Int, key string, value math.Int) {
		current, ok := target[key]
		if !ok {
			current = math.ZeroInt()
		}
		target[key] = current.Add(value)
	}
	expectedStakes := map[string]string{}
	for _, b := range policy.Bootstrap {
		account, _ := sdk.AccAddressFromBech32(b.Account)
		if policy.PolicyVersion == 1 && !et.IsGenesisWallet(account) {
			return fmt.Errorf("bootstrap account cannot be a module account")
		}
		amount := et.MustAmount(b.Stake).Add(et.Units(1).QuoRaw(100))
		add(expectedSpent, "network", amount)
		add(expectedBalances, b.Account, amount)
		expectedStakes[b.Account] = b.Stake
	}
	for _, grant := range policy.GenesisGrants {
		amount := et.MustAmount(grant.Amount)
		add(expectedSpent, grant.Fund, amount)
		add(expectedBalances, grant.Account, amount)
	}
	for _, f := range policy.Funds {
		if f.Nonce != 0 || f.Beneficiary != "" {
			return fmt.Errorf("initial budgets cannot contain spending permissions")
		}
		spent, ok := expectedSpent[f.Name]
		if !ok {
			spent = math.ZeroInt()
		}
		if !spent.Equal(et.MustAmount(f.Spent)) {
			return fmt.Errorf("budget %s spending must match explicit genesis grants and bootstrap costs", f.Name)
		}
		escrow := et.MustAmount(f.Allocation).Sub(spent)
		expectedBalances[et.FundAddress(f.Name).String()] = escrow
	}
	for address, expected := range expectedBalances {
		if !balances[address].AmountOf(BaseDenom).Equal(expected) {
			return fmt.Errorf("genesis balance for %s does not match explicit allocations", address)
		}
	}
	for address, coins := range balances {
		if _, ok := expectedBalances[address]; !ok && !coins.Empty() {
			return fmt.Errorf("unexpected genesis account balance")
		}
	}
	var genutil genutiltypes.GenesisState
	if err := cdc.UnmarshalJSON(state["genutil"], &genutil); err != nil {
		return err
	}
	seen := map[string]bool{}
	for _, raw := range genutil.GenTxs {
		var tx sdktx.Tx
		if err := cdc.UnmarshalJSON(raw, &tx); err != nil {
			return err
		}
		if len(tx.GetMsgs()) != 1 {
			return fmt.Errorf("one validator registration per genesis transaction is required")
		}
		for _, msg := range tx.GetMsgs() {
			create, ok := msg.(*stakingtypes.MsgCreateValidator)
			if !ok {
				return fmt.Errorf("fixed genesis permits only bootstrap validator registrations")
			}
			val, err := sdk.ValAddressFromBech32(create.ValidatorAddress)
			if err != nil {
				return err
			}
			owner := sdk.AccAddress(val).String()
			if seen[owner] || expectedStakes[owner] != create.Value.Amount.String() || create.Value.Denom != BaseDenom {
				return fmt.Errorf("genesis validator stake must match the explicit network budget allocation")
			}
			seen[owner] = true
		}
	}
	return nil
}
