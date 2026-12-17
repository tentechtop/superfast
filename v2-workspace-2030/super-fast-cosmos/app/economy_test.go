package app

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"cosmossdk.io/log"
	"cosmossdk.io/math"
	abci "github.com/cometbft/cometbft/abci/types"
	cmtproto "github.com/cometbft/cometbft/proto/tendermint/types"
	cmttypes "github.com/cometbft/cometbft/types"
	dbm "github.com/cosmos/cosmos-db"
	"github.com/cosmos/cosmos-sdk/baseapp"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	"github.com/cosmos/cosmos-sdk/crypto/keys/ed25519"
	"github.com/cosmos/cosmos-sdk/crypto/keys/secp256k1"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"github.com/cosmos/cosmos-sdk/types/tx/signing"
	authsigning "github.com/cosmos/cosmos-sdk/x/auth/signing"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
	banktypes "github.com/cosmos/cosmos-sdk/x/bank/types"
	genutiltypes "github.com/cosmos/cosmos-sdk/x/genutil/types"
	stakingtypes "github.com/cosmos/cosmos-sdk/x/staking/types"
	et "superfast.local/cosmos/x/economy/types"
)

func TestCustomGenesisSupplyMatchesEscrowAndClock(t *testing.T) {
	a := New(log.NewNopLogger(), dbm.NewMemDB(), nil, true, testOptions{"home": t.TempDir()}, baseapp.SetChainID("superfast-testnet-12345"))
	defer a.Close()
	ConfigureGenesisDefaults(a.Basics)
	state := a.Basics.DefaultGenesis(a.Codec)
	when := time.Unix(1700000000, 0).UTC()
	if err := InstallFixedEconomyGenesis(a.Codec, state, when.UnixMilli()); err != nil {
		t.Fatal(err)
	}
	policy, err := et.Decode(state["economy"])
	if err != nil {
		t.Fatal(err)
	}
	policy.PolicyVersion = 1
	policy.InitialAmount = et.InitialSupply().Add(et.Units(1)).String()
	policy.Clock.YearBase = policy.InitialAmount
	policy.Funds[0].Allocation = et.MustAmount(policy.Funds[0].Allocation).Add(et.Units(1)).String()
	state["economy"], _ = json.Marshal(policy)
	var bank banktypes.GenesisState
	a.Codec.MustUnmarshalJSON(state["bank"], &bank)
	for i := range bank.Balances {
		if bank.Balances[i].Address == et.FundAddress("community").String() {
			bank.Balances[i].Coins = bank.Balances[i].Coins.Add(sdk.NewCoin(BaseDenom, et.Units(1)))
		}
	}
	bank.Supply = sdk.NewCoins(sdk.NewCoin(BaseDenom, et.MustAmount(policy.InitialAmount)))
	state["bank"] = a.Codec.MustMarshalJSON(&bank)
	data, _ := json.Marshal(state)
	if err := ValidateGenesis(a.Codec, data); err != nil {
		t.Fatal(err)
	}
	recipient := sdk.AccAddress(secp256k1.GenPrivKey().PubKey().Address()).String()
	grant := et.Units(1)
	policy.GenesisGrants = []et.GenesisGrant{{Fund: "community", Account: recipient, Amount: grant.String()}}
	policy.Funds[0].Spent = grant.String()
	state["economy"], _ = json.Marshal(policy)
	for i := range bank.Balances {
		if bank.Balances[i].Address == et.FundAddress("community").String() {
			bank.Balances[i].Coins = bank.Balances[i].Coins.Sub(sdk.NewCoin(BaseDenom, grant))
		}
	}
	bank.Balances = append(bank.Balances, banktypes.Balance{Address: recipient, Coins: sdk.NewCoins(sdk.NewCoin(BaseDenom, grant))})
	state["bank"] = a.Codec.MustMarshalJSON(&bank)
	data, _ = json.Marshal(state)
	if err := ValidateGenesis(a.Codec, data); err != nil {
		t.Fatal(err)
	}
	policy.GenesisGrants[0].Fund = "team"
	state["economy"], _ = json.Marshal(policy)
	data, _ = json.Marshal(state)
	if ValidateGenesis(a.Codec, data) == nil {
		t.Fatal("team vesting bypassed by an initial grant")
	}
	policy.GenesisGrants[0].Fund = "community"
	policy.GenesisGrants[0].Account = et.FundAddress("network").String()
	state["economy"], _ = json.Marshal(policy)
	data, _ = json.Marshal(state)
	if ValidateGenesis(a.Codec, data) == nil {
		t.Fatal("genesis grant to a module account accepted")
	}
	policy.GenesisGrants[0].Account = recipient
	policy.Funds[0].Spent = et.Units(2).String()
	state["economy"], _ = json.Marshal(policy)
	data, _ = json.Marshal(state)
	if ValidateGenesis(a.Codec, data) == nil {
		t.Fatal("unexplained genesis spending accepted")
	}
	policy.Funds[0].Spent = grant.String()
	policy.Clock.YearBase = et.InitialSupply().String()
	state["economy"], _ = json.Marshal(policy)
	data, _ = json.Marshal(state)
	if ValidateGenesis(a.Codec, data) == nil {
		t.Fatal("incorrect custom issuance clock accepted")
	}
	policy.Clock.YearBase = policy.InitialAmount
	policy.Governors = []string{sdk.AccAddress(secp256k1.GenPrivKey().PubKey().Address()).String(), sdk.AccAddress(secp256k1.GenPrivKey().PubKey().Address()).String()}
	policy.Threshold = 2
	state["economy"], _ = json.Marshal(policy)
	data, _ = json.Marshal(state)
	if ValidateGenesis(a.Codec, data) == nil {
		t.Fatal("custom genesis cannot bypass original authority governance initialization")
	}
}

func TestFixedGenesisAndGovernanceStateMachine(t *testing.T) {
	a := New(log.NewNopLogger(), dbm.NewMemDB(), nil, true, testOptions{"home": t.TempDir()}, baseapp.SetChainID("superfast-12345"))
	defer a.Close()
	ConfigureGenesisDefaults(a.Basics)
	state := a.Basics.DefaultGenesis(a.Codec)
	when := time.Unix(1700000000, 0).UTC()
	if err := InstallFixedEconomyGenesis(a.Codec, state, when.UnixMilli()); err != nil {
		t.Fatal(err)
	}
	// A disposable validator is funded from the network budget, without replacing
	// the original authority or increasing the fixed total supply.
	ownerKey := secp256k1.GenPrivKey()
	owner := sdk.AccAddress(ownerKey.PubKey().Address())
	consensus := ed25519.GenPrivKey().PubKey()
	operator := sdk.ValAddress(owner).String()
	stake := et.Units(1000)
	gas := et.Units(1).QuoRaw(100)
	policy, _ := et.Decode(state["economy"])
	policy.Funds[3].Spent = stake.Add(gas).String()
	policy.Bootstrap = []et.BootstrapAccount{{Account: owner.String(), Stake: stake.String()}}
	state["economy"], _ = json.Marshal(policy)
	var bank banktypes.GenesisState
	a.Codec.MustUnmarshalJSON(state["bank"], &bank)
	for i := range bank.Balances {
		if bank.Balances[i].Address == et.FundAddress("network").String() {
			bank.Balances[i].Coins = bank.Balances[i].Coins.Sub(sdk.NewCoin(BaseDenom, stake.Add(gas)))
		}
	}
	bank.Balances = append(bank.Balances, banktypes.Balance{Address: owner.String(), Coins: sdk.NewCoins(sdk.NewCoin(BaseDenom, stake.Add(gas)))})
	state["bank"] = a.Codec.MustMarshalJSON(&bank)
	var auth authtypes.GenesisState
	a.Codec.MustUnmarshalJSON(state["auth"], &auth)
	packed, _ := codectypes.NewAnyWithValue(authtypes.NewBaseAccount(owner, ownerKey.PubKey(), 0, 0))
	auth.Accounts = append(auth.Accounts, packed)
	state["auth"] = a.Codec.MustMarshalJSON(&auth)
	create, _ := stakingtypes.NewMsgCreateValidator(operator, consensus, sdk.NewCoin(BaseDenom, stake), stakingtypes.Description{Moniker: "temporary-economic-unit-test"}, stakingtypes.NewCommissionRates(math.LegacyNewDecWithPrec(1, 1), math.LegacyNewDecWithPrec(2, 1), math.LegacyNewDecWithPrec(1, 2)), math.OneInt())
	builder := a.TxConfig.NewTxBuilder()
	if err := builder.SetMsgs(create); err != nil {
		t.Fatal(err)
	}
	builder.SetGasLimit(500000)
	sig := signing.SignatureV2{PubKey: ownerKey.PubKey(), Data: &signing.SingleSignatureData{SignMode: signing.SignMode_SIGN_MODE_DIRECT}, Sequence: 0}
	if err := builder.SetSignatures(sig); err != nil {
		t.Fatal(err)
	}
	signBytes, err := authsigning.GetSignBytesAdapter(context.Background(), a.TxConfig.SignModeHandler(), signing.SignMode_SIGN_MODE_DIRECT, authsigning.SignerData{ChainID: "superfast-12345", AccountNumber: 0, Sequence: 0, PubKey: ownerKey.PubKey()}, builder.GetTx())
	if err != nil {
		t.Fatal(err)
	}
	signature, err := ownerKey.Sign(signBytes)
	if err != nil {
		t.Fatal(err)
	}
	sig.Data.(*signing.SingleSignatureData).Signature = signature
	if err := builder.SetSignatures(sig); err != nil {
		t.Fatal(err)
	}
	gentx, err := a.TxConfig.TxJSONEncoder()(builder.GetTx())
	if err != nil {
		t.Fatal(err)
	}
	state["genutil"] = a.Codec.MustMarshalJSON(&genutiltypes.GenesisState{GenTxs: []json.RawMessage{gentx}})
	data, err := json.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	if err := ValidateGenesis(a.Codec, data); err != nil {
		t.Fatal(err)
	}
	if err := ValidateEconomicNetwork("superfast-12345", data, when, 1); err != nil {
		t.Fatal(err)
	}
	if ValidateEconomicNetwork("superfast-12345", data, when.Add(time.Second), 1) == nil || ValidateEconomicNetwork("superfast-12345", data, when, 2) == nil {
		t.Fatal("altered consensus genesis time or initial height accepted")
	}
	params := cmttypes.DefaultConsensusParams().ToProto()
	params.Block.MaxGas = 30000000
	_, err = a.InitChain(&abci.RequestInitChain{ChainId: "superfast-12345", Time: when, InitialHeight: 1, ConsensusParams: &params, AppStateBytes: data})
	if err != nil {
		t.Fatal(err)
	}
	ctx := a.NewContextLegacy(false, cmtproto.Header{Height: 1, Time: when, ChainID: "superfast-12345"})
	if !a.BankKeeper.GetSupply(ctx, BaseDenom).Amount.Equal(et.InitialSupply()) {
		t.Fatal("genesis supply not conserved")
	}
	governorKeys := map[string]*secp256k1.PrivKey{}
	newAddress := func() string {
		key := secp256k1.GenPrivKey()
		address := sdk.AccAddress(key.PubKey().Address()).String()
		governorKeys[address] = key
		return address
	}
	g1, g2, recipient := newAddress(), newAddress(), newAddress()
	call := func(msg *et.MsgExecute, want bool) {
		t.Helper()
		cache, write := ctx.CacheContext()
		_, err := a.EconomyKeeper.Execute(cache, msg)
		if (err == nil) != want {
			t.Fatalf("action %s success=%v err=%v", msg.Action, want, err)
		}
		if err == nil {
			write()
		}
	}
	call(&et.MsgExecute{Action: "configure-governance", Signers: []string{g1}, Governors: []string{g1, g2}, Threshold: 2}, false)
	// Direct keeper invocation tests authorization rules; it does not pretend to hold the original private key.
	call(&et.MsgExecute{Action: "configure-governance", Signers: []string{et.Authority().String()}, Governors: []string{g1, g2}, Threshold: 2}, true)
	call(&et.MsgExecute{Action: "configure-governance", Signers: []string{et.Authority().String()}, Governors: []string{g1, g2}, Threshold: 2}, false)
	msg := &et.MsgExecute{Action: "release-budget", Fund: "community", Recipient: recipient, Amount: et.Units(100).String(), Signers: []string{g1}}
	call(msg, false)
	msg.Signers = []string{g1, g1}
	call(msg, false)
	msg.Signers = []string{g1, g2}
	call(msg, true)
	call(msg, false)
	if !a.BankKeeper.GetBalance(ctx, sdk.MustAccAddressFromBech32(recipient), BaseDenom).Amount.Equal(et.Units(100)) {
		t.Fatal("real bank budget transfer missing")
	}
	msg.Fund = "team"
	call(msg, false)
	call(&et.MsgExecute{Action: "assign-beneficiary", Fund: "team", Recipient: recipient, Signers: []string{g1, g2}}, true)
	claim := &et.MsgExecute{Action: "claim-vested", Fund: "team", Nonce: 1, Recipient: recipient, Amount: et.Units(1).String(), Signers: []string{recipient}}
	call(claim, false)
	ctx = ctx.WithBlockTime(when.Add(366 * 24 * time.Hour))
	call(claim, true)
	call(claim, false)
	// SDK signer extraction must require both named governors on the signed envelope.
	b := a.TxConfig.NewTxBuilder()
	msg.Fund = "community"
	msg.Nonce = 1
	if err := b.SetMsgs(msg); err != nil {
		t.Fatal(err)
	}
	signers, _, err := a.Codec.GetMsgV1Signers(msg)
	if err != nil {
		t.Fatal(err)
	}
	if len(signers) != 2 {
		t.Fatalf("expected two authenticated signers, got %d", len(signers))
	}
	response, err := a.EconomyKeeper.State(context.Context(ctx), &et.QueryStateRequest{})
	if err != nil || response.StateJson == "" {
		t.Fatal("public policy query failed")
	}
	// Fund two disposable governors through the same budget state machine.
	// The production authority is never signed for or substituted.
	for i, governor := range []string{g1, g2} {
		call(&et.MsgExecute{Action: "release-budget", Fund: "community", Recipient: governor, Amount: et.Units(1).String(), Nonce: uint64(i + 1), Signers: []string{g1, g2}}, true)
	}
	msg = &et.MsgExecute{Action: "release-budget", Fund: "community", Recipient: recipient, Amount: et.Units(1).String(), Nonce: 3, Signers: []string{g1, g2}}
	if err := b.SetMsgs(msg); err != nil {
		t.Fatal(err)
	}
	b.SetGasLimit(300000)
	b.SetFeeAmount(sdk.NewCoins(sdk.NewInt64Coin(BaseDenom, 600000000000000)))
	sigs := make([]signing.SignatureV2, 2)
	for i, address := range msg.Signers {
		account := a.AccountKeeper.GetAccount(ctx, sdk.MustAccAddressFromBech32(address))
		sigs[i] = signing.SignatureV2{PubKey: governorKeys[address].PubKey(), Sequence: account.GetSequence(), Data: &signing.SingleSignatureData{SignMode: signing.SignMode_SIGN_MODE_DIRECT}}
	}
	if err := b.SetSignatures(sigs...); err != nil {
		t.Fatal(err)
	}
	for i, address := range msg.Signers {
		account := a.AccountKeeper.GetAccount(ctx, sdk.MustAccAddressFromBech32(address))
		data, err := authsigning.GetSignBytesAdapter(context.Background(), a.TxConfig.SignModeHandler(), signing.SignMode_SIGN_MODE_DIRECT, authsigning.SignerData{ChainID: ctx.ChainID(), AccountNumber: account.GetAccountNumber(), Sequence: account.GetSequence(), PubKey: governorKeys[address].PubKey()}, b.GetTx())
		if err != nil {
			t.Fatal(err)
		}
		signature, err := governorKeys[address].Sign(data)
		if err != nil {
			t.Fatal(err)
		}
		sigs[i].Data.(*signing.SingleSignatureData).Signature = signature
	}
	check := func(signatures []signing.SignatureV2, want bool) {
		t.Helper()
		if err := b.SetSignatures(signatures...); err != nil {
			t.Fatal(err)
		}
		cache, _ := ctx.CacheContext()
		authenticated, err := a.nativeAnte(cache, b.GetTx(), false)
		if (err == nil) != want {
			t.Fatalf("multi-account signature verification success=%v: %v", want, err)
		}
		if err == nil {
			if _, err := a.EconomyKeeper.Execute(authenticated, msg); err != nil {
				t.Fatal(err)
			}
		}
	}
	check(sigs[:1], false)
	correct := sigs[1].Data
	sigs[1].Data = &signing.SingleSignatureData{SignMode: signing.SignMode_SIGN_MODE_DIRECT, Signature: make([]byte, 64)}
	check(sigs, false)
	sigs[1].Data = correct
	check(sigs, true)
	testHeightGovernance(t, a, ctx, g1, g2, recipient)
}
