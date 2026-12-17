package cmd

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"github.com/cosmos/cosmos-sdk/client"
	"github.com/cosmos/cosmos-sdk/client/flags"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	"github.com/cosmos/cosmos-sdk/server"
	sdk "github.com/cosmos/cosmos-sdk/types"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
	banktypes "github.com/cosmos/cosmos-sdk/x/bank/types"
	genutiltypes "github.com/cosmos/cosmos-sdk/x/genutil/types"
	"github.com/spf13/cobra"
	"superfast.local/cosmos/app"
	et "superfast.local/cosmos/x/economy/types"
)

func fundValidatorCommand() *cobra.Command {
	cmd := &cobra.Command{Use: "fund-validator [account] [stake-asfast]", Short: "Deduct initial validator stake plus 0.01 SFAST gas from the fixed network budget", Args: cobra.ExactArgs(2), RunE: func(cmd *cobra.Command, args []string) error {
		cfg := server.GetServerContextFromCmd(cmd).Config
		if _, err := os.Stat(filepath.Join(cfg.RootDir, "data", "application.db")); err == nil {
			return fmt.Errorf("cannot change genesis after a database exists")
		} else if !os.IsNotExist(err) {
			return err
		}
		cc := client.GetClientContextFromCmd(cmd)
		address, err := sdk.AccAddressFromBech32(args[0])
		if err != nil || !et.IsNonzeroWalletAddress(address) {
			return fmt.Errorf("invalid validator funding address")
		}
		if sdk.AccAddress(address).Equals(et.Authority()) {
			return fmt.Errorf("cannot treat original authority as a replacement validator wallet")
		}
		stake, err := et.Amount(args[1])
		if err != nil || stake.LT(et.Units(1)) {
			return fmt.Errorf("stake must be at least 1000000000000000000 asfast for positive consensus power")
		}
		genesis, err := genutiltypes.AppGenesisFromFile(cfg.GenesisFile())
		if err != nil {
			return err
		}
		var state map[string]json.RawMessage
		if err := json.Unmarshal(genesis.AppState, &state); err != nil {
			return err
		}
		policy, err := et.Decode(state[et.ModuleName])
		if err != nil || !policy.Enabled || policy.Clock.LastHeight != 0 {
			return fmt.Errorf("requires a new fixed-policy genesis")
		}
		for _, name := range et.FundNames {
			if sdk.AccAddress(address).Equals(et.FundAddress(name)) {
				return fmt.Errorf("cannot fund a budget as validator")
			}
		}
		amount := stake.Add(et.Units(1).QuoRaw(100))
		fund := &policy.Funds[3]
		spent := et.MustAmount(fund.Spent).Add(amount)
		if spent.GT(et.MustAmount(fund.Allocation)) {
			return fmt.Errorf("network budget exhausted")
		}
		var bank banktypes.GenesisState
		if err := cc.Codec.UnmarshalJSON(state["bank"], &bank); err != nil {
			return err
		}
		for _, balance := range bank.Balances {
			if balance.Address == args[0] {
				return fmt.Errorf("funding address already allocated; use explicit independent validator accounts")
			}
		}
		coins := sdk.NewCoins(sdk.NewCoin(app.BaseDenom, amount))
		found := false
		for i := range bank.Balances {
			if bank.Balances[i].Address == et.FundAddress("network").String() {
				bank.Balances[i].Coins = bank.Balances[i].Coins.Sub(coins...)
				found = true
			}
		}
		if !found {
			return fmt.Errorf("missing network escrow")
		}
		bank.Balances = append(bank.Balances, banktypes.Balance{Address: args[0], Coins: coins})
		fund.Spent = spent.String()
		policy.Bootstrap = append(policy.Bootstrap, et.BootstrapAccount{Account: args[0], Stake: stake.String()})
		var auth authtypes.GenesisState
		if err := cc.Codec.UnmarshalJSON(state["auth"], &auth); err != nil {
			return err
		}
		account, err := codectypes.NewAnyWithValue(authtypes.NewBaseAccountWithAddress(address))
		if err != nil {
			return err
		}
		auth.Accounts = append(auth.Accounts, account)
		state["auth"] = cc.Codec.MustMarshalJSON(&auth)
		state["bank"] = cc.Codec.MustMarshalJSON(&bank)
		state[et.ModuleName], err = json.Marshal(policy)
		if err != nil {
			return err
		}
		genesis.AppState, err = json.Marshal(state)
		if err != nil {
			return err
		}
		if err := app.ValidateGenesis(cc.Codec, genesis.AppState); err != nil {
			return err
		}
		return genesis.SaveAs(cfg.GenesisFile())
	}}
	cmd.Flags().String(flags.FlagHome, app.DefaultNodeHome, "Explicit absolute new node directory")
	return cmd
}
