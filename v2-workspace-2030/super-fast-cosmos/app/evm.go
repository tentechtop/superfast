package app

import (
	"cosmossdk.io/math"
	"fmt"
	"math/big"

	storetypes "cosmossdk.io/store/types"
	"github.com/cosmos/cosmos-sdk/codec"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	servertypes "github.com/cosmos/cosmos-sdk/server/types"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"github.com/cosmos/cosmos-sdk/types/module"
	"github.com/cosmos/cosmos-sdk/types/tx/signing"
	"github.com/cosmos/cosmos-sdk/x/auth/ante"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
	ethante "github.com/cosmos/evm/ante/evm"
	cryptocodec "github.com/cosmos/evm/crypto/codec"
	"github.com/cosmos/evm/crypto/ethsecp256k1"
	"github.com/cosmos/evm/x/feemarket"
	fmkeeper "github.com/cosmos/evm/x/feemarket/keeper"
	fmtypes "github.com/cosmos/evm/x/feemarket/types"
	"github.com/cosmos/evm/x/vm"
	evmkeeper "github.com/cosmos/evm/x/vm/keeper"
	evmtypes "github.com/cosmos/evm/x/vm/types"
	gethvm "github.com/ethereum/go-ethereum/core/vm"
	"github.com/spf13/cast"
	"superfast.local/cosmos/x/economy"
)

// RegisterEVMEncoding is shared by CLI and node; the Ethereum signer is supplied
// to runtime's signing context before the interface registry is constructed.
func RegisterEVMEncoding(registry codectypes.InterfaceRegistry, amino *codec.LegacyAmino) {
	economy.AppModuleBasic{}.RegisterInterfaces(registry)
	cryptocodec.RegisterInterfaces(registry)
	amino.RegisterConcrete(&ethsecp256k1.PubKey{}, ethsecp256k1.PubKeyName, nil)
	amino.RegisterConcrete(&ethsecp256k1.PrivKey{}, ethsecp256k1.PrivKeyName, nil)
	evmtypes.RegisterInterfaces(registry)
	fmtypes.RegisterInterfaces(registry)
}

func AddEVMBasics(basics module.BasicManager) {
	basics["economy"] = economy.AppModuleBasic{}
	basics[evmtypes.ModuleName] = vm.AppModuleBasic{}
	basics[fmtypes.ModuleName] = feemarket.AppModuleBasic{}
}

func (a *App) installEVM(opts servertypes.AppOptions) {
	keys := storetypes.NewKVStoreKeys(evmtypes.StoreKey, fmtypes.StoreKey)
	transient := storetypes.NewTransientStoreKeys(evmtypes.TransientKey, fmtypes.TransientKey)
	if err := a.RegisterStores(keys[evmtypes.StoreKey], keys[fmtypes.StoreKey], transient[evmtypes.TransientKey], transient[fmtypes.TransientKey]); err != nil {
		panic(err)
	}
	// No governance or external update-params route grants this module authority.
	authority := authtypes.NewModuleAddress("superfast-authority")
	a.FeeMarketKeeper = fmkeeper.NewKeeper(a.Codec, authority, keys[fmtypes.StoreKey], transient[fmtypes.TransientKey])
	chainID := cast.ToUint64(opts.Get("evm.evm-chain-id"))
	if chainID == 0 {
		chainID = evmtypes.DefaultEVMChainID
	} // in-memory construction; start validates the configured ID
	a.EVMKeeper = evmkeeper.NewKeeper(a.Codec, keys[evmtypes.StoreKey], transient[evmtypes.TransientKey], keys,
		authority, a.AccountKeeper, a.BankKeeper, a.StakingKeeper, a.FeeMarketKeeper, &a.ConsensusKeeper, nil, chainID, "").
		WithDefaultEvmCoinInfo(evmtypes.EvmCoinInfo{Denom: BaseDenom, ExtendedDenom: BaseDenom, DisplayDenom: DisplayDenom, Decimals: DenomExponent}).
		WithStaticPrecompiles(gethvm.PrecompiledContractsPrague)
	if err := a.RegisterModules(vm.NewAppModule(a.EVMKeeper, a.AccountKeeper, a.BankKeeper, a.AccountKeeper.AddressCodec()), feemarket.NewAppModule(a.FeeMarketKeeper)); err != nil {
		panic(err)
	}
}

func (a *App) anteHandler(ctx sdk.Context, tx sdk.Tx, simulate bool) (sdk.Context, error) {
	if ext, ok := tx.(ante.HasExtensionOptionsTx); ok && len(ext.GetExtensionOptions()) > 0 {
		if len(ext.GetExtensionOptions()) != 1 || ext.GetExtensionOptions()[0].GetTypeUrl() != "/cosmos.evm.vm.v1.ExtensionOptionsEthereumTx" {
			return ctx, fmt.Errorf("unsupported transaction extension")
		}
		ep, fp := a.EVMKeeper.GetParams(ctx), a.FeeMarketKeeper.GetParams(ctx)
		checked, err := sdk.ChainAnteDecorators(ethante.NewEVMMonoDecorator(a.AccountKeeper, a.FeeMarketKeeper, a.EVMKeeper, 0, &ep, &fp))(ctx, tx, simulate)
		if listener := a.pendingTxListener.Load(); err == nil && ctx.IsCheckTx() && !ctx.IsReCheckTx() && !simulate && listener != nil {
			for _, msg := range tx.GetMsgs() {
				if eth, ok := msg.(*evmtypes.MsgEthereumTx); ok {
					(*listener)(eth.Hash())
				}
			}
		}
		return checked, err
	}
	// Ethereum messages must never bypass Ethereum signature/nonce checks via a Cosmos envelope.
	for _, msg := range tx.GetMsgs() {
		if _, ok := msg.(*evmtypes.MsgEthereumTx); ok {
			return ctx, fmt.Errorf("Ethereum messages require the Ethereum extension")
		}
	}
	if ctx.BlockHeight() > 0 && !simulate {
		if err := ValidateNativeFee(tx); err != nil {
			return ctx, err
		}
	}
	fp := a.FeeMarketKeeper.GetParams(ctx)
	if ctx.BlockHeight() == 0 {
		return a.nativeAnte(ctx, tx, simulate)
	}
	if !simulate {
		feeTx, ok := tx.(sdk.FeeTx)
		if !ok {
			return ctx, fmt.Errorf("native fee transaction required")
		}
		gas := math.LegacyNewDecFromBigInt(new(big.Int).SetUint64(feeTx.GetGas()))
		required := fp.MinGasPrice.Mul(gas).Ceil().RoundInt()
		if feeTx.GetFee().AmountOf(BaseDenom).LT(required) {
			return ctx, fmt.Errorf("native fee below global minimum %s%s", required, BaseDenom)
		}
	}
	checked, err := a.nativeAnte(ctx, tx, simulate)
	if err != nil {
		return checked, err
	}
	return sdk.ChainAnteDecorators(ethante.NewGasWantedDecorator(a.EVMKeeper, a.FeeMarketKeeper, &fp))(checked, tx, simulate)
}

// Keep Cosmos SDK signature verification and charge the upstream EVM cost for
// Ethereum keys. EIP-712 Cosmos extensions are not enabled (upstream's legacy
// EIP-712 decorator imports CGO-only secp256k1 functions).
func nativeSigGasConsumer(meter storetypes.GasMeter, sig signing.SignatureV2, params authtypes.Params) error {
	if _, ok := sig.PubKey.(*ethsecp256k1.PubKey); ok {
		meter.ConsumeGas(21000, "ante verify: eth_secp256k1")
		return nil
	}
	return ante.DefaultSigVerificationGasConsumer(meter, sig, params)
}
