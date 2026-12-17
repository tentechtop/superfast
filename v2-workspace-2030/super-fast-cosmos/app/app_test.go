package app

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"cosmossdk.io/depinject"
	"cosmossdk.io/log"
	dbm "github.com/cosmos/cosmos-db"
	"github.com/cosmos/cosmos-sdk/client"
	"github.com/cosmos/cosmos-sdk/codec"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"github.com/cosmos/cosmos-sdk/types/module"
	stakingtypes "github.com/cosmos/cosmos-sdk/x/staking/types"
	evmtypes "github.com/cosmos/evm/x/vm/types"
)

type testOptions map[string]any

func (o testOptions) Get(key string) any { return o[key] }

func TestApplicationWiring(t *testing.T) {
	a := New(log.NewNopLogger(), dbm.NewMemDB(), nil, true, testOptions{"home": t.TempDir()})
	t.Cleanup(func() {
		if err := a.Close(); err != nil {
			t.Error(err)
		}
	})
	for _, name := range []string{"auth", "bank", "staking", "distribution", "slashing", "evidence", "consensus", "genutil", "evm", "feemarket"} {
		if _, ok := a.ModuleManager.Modules[name]; !ok {
			t.Errorf("missing module %s", name)
		}
	}
	for _, name := range []string{"mint", "gov", "erc20", "ibc"} {
		if _, ok := a.ModuleManager.Modules[name]; ok {
			t.Errorf("unexpected module %s", name)
		}
	}
	// Even simulation must not route an Ethereum message through the Cosmos ante.
	builder := a.TxConfig.NewTxBuilder()
	if err := builder.SetMsgs(&evmtypes.MsgEthereumTx{}); err != nil {
		t.Fatal(err)
	}
	for _, simulate := range []bool{false, true} {
		if _, err := a.anteHandler(sdk.Context{}, builder.GetTx(), simulate); err == nil || !strings.Contains(err.Error(), "require the Ethereum extension") {
			t.Fatalf("Ethereum envelope bypass: %v", err)
		}
	}
}

func TestGenesisPolicy(t *testing.T) {
	var cdc codec.Codec
	var basics module.BasicManager
	var txConfig client.TxConfig
	if err := depinject.Inject(depinject.Configs(AppConfig(), depinject.Supply(log.NewNopLogger())), &cdc, &basics, &txConfig); err != nil {
		t.Fatal(err)
	}
	AddEVMBasics(basics)
	ConfigureGenesisDefaults(basics)
	state := basics.DefaultGenesis(cdc)
	data, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateGenesis(cdc, data); err != nil {
		t.Fatal(err)
	}
	if err := basics.ValidateGenesis(cdc, txConfig, state); err != nil {
		t.Fatal(err)
	}
	var staking stakingtypes.GenesisState
	cdc.MustUnmarshalJSON(state["staking"], &staking)
	staking.Params.UnbondingTime = time.Hour
	state["staking"] = cdc.MustMarshalJSON(&staking)
	data, _ = json.Marshal(state)
	if err := ValidateGenesis(cdc, data); err == nil {
		t.Fatal("accepted short unbonding")
	}
	state = basics.DefaultGenesis(cdc)
	state["mint"] = json.RawMessage(`{}`)
	data, _ = json.Marshal(state)
	if err := ValidateGenesis(cdc, data); err == nil {
		t.Fatal("accepted mint genesis")
	}
}

func TestNativeFees(t *testing.T) {
	var txConfig client.TxConfig
	if err := depinject.Inject(depinject.Configs(AppConfig(), depinject.Supply(log.NewNopLogger())), &txConfig); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name  string
		coins sdk.Coins
		valid bool
	}{
		{"native", sdk.NewCoins(sdk.NewInt64Coin(BaseDenom, 1)), true},
		{"empty", nil, false},
		{"wrong-denom", sdk.NewCoins(sdk.NewInt64Coin("stake", 1000)), false},
		{"mixed", sdk.NewCoins(sdk.NewInt64Coin(BaseDenom, 1), sdk.NewInt64Coin("stake", 1)), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			builder := txConfig.NewTxBuilder()
			builder.SetFeeAmount(tc.coins)
			if got := ValidateNativeFee(builder.GetTx()) == nil; got != tc.valid {
				t.Fatalf("valid=%v, want %v", got, tc.valid)
			}
		})
	}
}

func TestLocalChainIDs(t *testing.T) {
	for _, id := range []string{"superfast-0", "cosmoshub-4", LocalChainPrefix, LocalChainPrefix + "../data", LocalChainPrefix + "UPPER", "superfast-testnet-01", "superfast-1000000000000000"} {
		if ValidateLocalChainID(id) == nil {
			t.Errorf("accepted %q", id)
		}
	}
	for _, id := range []string{LocalChainPrefix + "202610260001", "superfast-testnet-12345", "superfast-12345"} {
		if n, err := EVMChainID(id); err != nil || n == 0 {
			t.Fatalf("%s: %d %v", id, n, err)
		}
	}
}

func TestStrictJSON(t *testing.T) {
	for _, data := range []string{`{"bank":{},"bank":{}}`, `{"items":[{"x":1,"x":2}]}`, `{} {}`, `{`} {
		if ValidateJSON([]byte(data)) == nil {
			t.Errorf("accepted %s", data)
		}
	}
	if err := ValidateJSON([]byte(`{"amount":"10000000000000000000","items":[1,2]}`)); err != nil {
		t.Fatal(err)
	}
}
