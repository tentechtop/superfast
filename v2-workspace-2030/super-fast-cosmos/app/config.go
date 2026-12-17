package app

import (
	"cosmossdk.io/core/address"
	evmaddress "github.com/cosmos/evm/encoding/address"
	evmtypes "github.com/cosmos/evm/x/vm/types"
	"sync"

	runtimev1 "cosmossdk.io/api/cosmos/app/runtime/v1alpha1"
	appv1 "cosmossdk.io/api/cosmos/app/v1alpha1"
	authv1 "cosmossdk.io/api/cosmos/auth/module/v1"
	bankv1 "cosmossdk.io/api/cosmos/bank/module/v1"
	consensusv1 "cosmossdk.io/api/cosmos/consensus/module/v1"
	distrv1 "cosmossdk.io/api/cosmos/distribution/module/v1"
	evidencev1 "cosmossdk.io/api/cosmos/evidence/module/v1"
	genutilv1 "cosmossdk.io/api/cosmos/genutil/module/v1"
	slashingv1 "cosmossdk.io/api/cosmos/slashing/module/v1"
	stakingv1 "cosmossdk.io/api/cosmos/staking/module/v1"
	txv1 "cosmossdk.io/api/cosmos/tx/config/v1"
	"cosmossdk.io/core/appconfig"
	"cosmossdk.io/depinject"
	"cosmossdk.io/math"
	_ "cosmossdk.io/x/evidence"
	"cosmossdk.io/x/tx/signing"

	"github.com/cosmos/cosmos-sdk/runtime"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"github.com/cosmos/cosmos-sdk/types/module"
	_ "github.com/cosmos/cosmos-sdk/x/auth"
	_ "github.com/cosmos/cosmos-sdk/x/auth/tx/config"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
	_ "github.com/cosmos/cosmos-sdk/x/bank"
	_ "github.com/cosmos/cosmos-sdk/x/consensus"
	_ "github.com/cosmos/cosmos-sdk/x/distribution"
	"github.com/cosmos/cosmos-sdk/x/genutil"
	genutiltypes "github.com/cosmos/cosmos-sdk/x/genutil/types"
	_ "github.com/cosmos/cosmos-sdk/x/slashing"
	_ "github.com/cosmos/cosmos-sdk/x/staking"
	stakingtypes "github.com/cosmos/cosmos-sdk/x/staking/types"
	et "superfast.local/cosmos/x/economy/types"
)

const (
	Name             = "superfast"
	Version          = "0.3.0-dev"
	AddressPrefix    = "superfast"
	BaseDenom        = "asfast"
	DisplayDenom     = "sfast"
	DenomExponent    = 18
	LocalChainPrefix = "superfast-local-"
	DefaultNodeHome  = "data"
)

var configureOnce sync.Once

func ConfigureSDK() {
	configureOnce.Do(func() {
		cfg := sdk.GetConfig()
		cfg.SetBech32PrefixForAccount(AddressPrefix, AddressPrefix+"pub")
		cfg.SetBech32PrefixForValidator(AddressPrefix+"valoper", AddressPrefix+"valoperpub")
		cfg.SetBech32PrefixForConsensusNode(AddressPrefix+"valcons", AddressPrefix+"valconspub")
		cfg.SetCoinType(60)
		cfg.SetPurpose(44)
		cfg.Seal()
		sdk.DefaultBondDenom = BaseDenom
		// One whole SFAST corresponds to one unit of consensus voting power.
		sdk.DefaultPowerReduction = math.NewInt(1_000_000_000_000_000_000)
	})
}

// EVM uses mint/burn only for internal state accounting; no inflation module is installed.
func AppConfig() depinject.Config {
	ConfigureSDK()
	return depinject.Configs(appconfig.Compose(&appv1.Config{Modules: []*appv1.ModuleConfig{
		{Name: runtime.ModuleName, Config: appconfig.WrapAny(&runtimev1.Module{
			AppName:           Name,
			PreBlockers:       []string{"auth", "evm"},
			BeginBlockers:     []string{"feemarket", "evm", "distribution", "slashing", "evidence", "economy", "staking"},
			EndBlockers:       []string{"staking", "evm", "feemarket"},
			InitGenesis:       []string{"auth", "bank", "distribution", "staking", "slashing", "evidence", "evm", "feemarket", "economy", "genutil"},
			OverrideStoreKeys: []*runtimev1.StoreKeyConfig{{ModuleName: "auth", KvStoreKey: "acc"}},
			SkipStoreKeys:     []string{"tx"},
		})},
		{Name: "auth", Config: appconfig.WrapAny(&authv1.Module{
			Bech32Prefix: AddressPrefix,
			ModuleAccountPermissions: economicPermissions([]*authv1.ModuleAccountPermission{
				{Account: authtypes.FeeCollectorName},
				{Account: "distribution"},
				{Account: "evm", Permissions: []string{authtypes.Minter, authtypes.Burner}},
				{Account: stakingtypes.BondedPoolName, Permissions: []string{authtypes.Burner, authtypes.Staking}},
				{Account: stakingtypes.NotBondedPoolName, Permissions: []string{authtypes.Burner, authtypes.Staking}},
			}),
		})},
		{Name: "bank", Config: appconfig.WrapAny(&bankv1.Module{})},
		{Name: "staking", Config: appconfig.WrapAny(&stakingv1.Module{
			Bech32PrefixValidator: AddressPrefix + "valoper", Bech32PrefixConsensus: AddressPrefix + "valcons",
		})},
		{Name: "distribution", Config: appconfig.WrapAny(&distrv1.Module{})},
		{Name: "slashing", Config: appconfig.WrapAny(&slashingv1.Module{})},
		{Name: "evidence", Config: appconfig.WrapAny(&evidencev1.Module{})},
		{Name: "consensus", Config: appconfig.WrapAny(&consensusv1.Module{})},
		{Name: "genutil", Config: appconfig.WrapAny(&genutilv1.Module{})},
		{Name: "tx", Config: appconfig.WrapAny(&txv1.Config{SkipAnteHandler: true})},
	}}), depinject.Supply(map[string]module.AppModuleBasic{
		genutiltypes.ModuleName: genutil.NewAppModuleBasic(genutiltypes.DefaultMessageValidator),
	},
		func() address.Codec { return evmaddress.NewEvmCodec(AddressPrefix) },
		func() runtime.ValidatorAddressCodec { return evmaddress.NewEvmCodec(AddressPrefix + "valoper") },
		func() runtime.ConsensusAddressCodec { return evmaddress.NewEvmCodec(AddressPrefix + "valcons") },
	), depinject.Provide(ProvideEthereumSigner))
}

func ProvideEthereumSigner() signing.CustomGetSigner { return evmtypes.MsgEthereumTxCustomGetSigner }

func economicPermissions(existing []*authv1.ModuleAccountPermission) []*authv1.ModuleAccountPermission {
	existing = append(existing, &authv1.ModuleAccountPermission{Account: et.ModuleName, Permissions: []string{authtypes.Minter}})
	for _, name := range et.FundNames {
		existing = append(existing, &authv1.ModuleAccountPermission{Account: et.FundModule(name)})
	}
	return existing
}
