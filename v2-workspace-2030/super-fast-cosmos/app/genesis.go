package app

import (
	"cosmossdk.io/math"
	"encoding/json"
	"fmt"
	fmtypes "github.com/cosmos/evm/x/feemarket/types"
	evmtypes "github.com/cosmos/evm/x/vm/types"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/cosmos/cosmos-sdk/codec"
	"github.com/cosmos/cosmos-sdk/types/module"
	banktypes "github.com/cosmos/cosmos-sdk/x/bank/types"
	stakingtypes "github.com/cosmos/cosmos-sdk/x/staking/types"
	"github.com/cosmos/gogoproto/proto"
)

var localChainID = regexp.MustCompile(`^superfast-(local-|testnet-)?[1-9][0-9]{0,14}$`)

// EVMChainID binds the replay domain to the immutable Cosmos genesis chain ID.
func EVMChainID(id string) (uint64, error) {
	if !localChainID.MatchString(id) {
		return 0, fmt.Errorf("chain-id must be superfast-[local-|testnet-]<positive decimal EVM chain ID>")
	}
	n, err := strconv.ParseUint(id[strings.LastIndexByte(id, '-')+1:], 10, 64)
	if err != nil || n == 0 {
		return 0, fmt.Errorf("invalid EVM chain ID")
	}
	return n, nil
}

func ValidateLocalChainID(id string) error {
	_, err := EVMChainID(id)
	return err
}

func NativeMetadata() banktypes.Metadata {
	return banktypes.Metadata{
		Description: "superfast local development asset; 1 SFAST = 1000000000000000000 asfast",
		DenomUnits:  []*banktypes.DenomUnit{{Denom: BaseDenom, Exponent: 0}, {Denom: DisplayDenom, Exponent: DenomExponent}},
		Base:        BaseDenom, Display: DisplayDenom, Name: "superfast", Symbol: "SFAST",
	}
}

type genesisBasic struct {
	module.AppModuleBasic
	module.HasGenesisBasics
}

func (b genesisBasic) DefaultGenesis(cdc codec.JSONCodec) json.RawMessage {
	data := b.HasGenesisBasics.DefaultGenesis(cdc)
	switch b.Name() {
	case "evm":
		var state evmtypes.GenesisState
		cdc.MustUnmarshalJSON(data, &state)
		state.Params.EvmDenom = BaseDenom
		state.Params.ExtendedDenomOptions = nil
		state.Params.ActiveStaticPrecompiles = nil
		state.Preinstalls = nil
		return cdc.MustMarshalJSON(&state)
	case "feemarket":
		var state fmtypes.GenesisState
		cdc.MustUnmarshalJSON(data, &state)
		state.Params.MinGasPrice = math.LegacyNewDec(1_000_000_000)
		return cdc.MustMarshalJSON(&state)
	case "bank":
		var state banktypes.GenesisState
		cdc.MustUnmarshalJSON(data, &state)
		state.DenomMetadata = []banktypes.Metadata{NativeMetadata()}
		return cdc.MustMarshalJSON(&state)
	case "staking":
		var state stakingtypes.GenesisState
		cdc.MustUnmarshalJSON(data, &state)
		state.Params.BondDenom = BaseDenom
		state.Params.UnbondingTime = 7 * 24 * time.Hour
		return cdc.MustMarshalJSON(&state)
	}
	return data
}

func ConfigureGenesisDefaults(manager module.BasicManager) {
	for _, name := range []string{"bank", "staking", "evm", "feemarket"} {
		manager[name] = genesisBasic{manager[name], manager[name].(module.HasGenesisBasics)}
	}
}

func ValidateGenesis(cdc codec.JSONCodec, data []byte) error {
	if err := ValidateJSON(data); err != nil {
		return err
	}
	var state map[string]json.RawMessage
	if err := json.Unmarshal(data, &state); err != nil {
		return err
	}
	allowed := map[string]bool{"auth": true, "bank": true, "staking": true, "distribution": true, "slashing": true, "evidence": true, "economy": true, "genutil": true, "consensus": true, "runtime": true, "evm": true, "feemarket": true}
	for name := range state {
		if !allowed[name] {
			return fmt.Errorf("unsupported genesis module %q", name)
		}
	}
	for name := range allowed {
		if _, ok := state[name]; !ok {
			return fmt.Errorf("missing genesis module %q", name)
		}
	}
	for _, name := range []string{"consensus", "runtime"} {
		if string(state[name]) != "null" {
			return fmt.Errorf("%s genesis state must be null", name)
		}
	}
	var staking stakingtypes.GenesisState
	if err := cdc.UnmarshalJSON(state["staking"], &staking); err != nil {
		return err
	}
	if staking.Params.BondDenom != BaseDenom || staking.Params.UnbondingTime < 7*24*time.Hour {
		return fmt.Errorf("staking requires %s and at least seven days unbonding", BaseDenom)
	}
	var bank banktypes.GenesisState
	if err := cdc.UnmarshalJSON(state["bank"], &bank); err != nil {
		return err
	}
	for _, balance := range bank.Balances {
		for _, coin := range balance.Coins {
			if coin.Denom != BaseDenom {
				return fmt.Errorf("unsupported genesis denomination %q", coin.Denom)
			}
		}
	}
	metadata := NativeMetadata()
	if len(bank.DenomMetadata) != 1 || !proto.Equal(&bank.DenomMetadata[0], &metadata) {
		return fmt.Errorf("genesis requires SFAST denomination metadata with eighteen decimals")
	}
	var evm evmtypes.GenesisState
	if err := cdc.UnmarshalJSON(state["evm"], &evm); err != nil {
		return err
	}
	if evm.Params.EvmDenom != BaseDenom || evm.Params.ExtendedDenomOptions != nil || len(evm.Params.ActiveStaticPrecompiles) != 0 || len(evm.Preinstalls) != 0 {
		return fmt.Errorf("EVM requires native asfast with standard Ethereum precompiles only")
	}
	var fm fmtypes.GenesisState
	if err := cdc.UnmarshalJSON(state["feemarket"], &fm); err != nil {
		return err
	}
	if fm.Params.NoBaseFee || fm.Params.EnableHeight != 0 || fm.Params.MinGasPrice.LT(math.LegacyNewDec(1_000_000_000)) {
		return fmt.Errorf("EVM requires EIP-1559 and minimum gas price 1000000000 asfast")
	}
	return validateEconomicGenesis(cdc, state)
}
