package economy

import (
	"context"
	"encoding/json"
	"fmt"
	"os"

	"github.com/cosmos/cosmos-sdk/client"
	"github.com/cosmos/cosmos-sdk/client/flags"
	"github.com/cosmos/cosmos-sdk/client/tx"
	"github.com/cosmos/cosmos-sdk/codec"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"github.com/cosmos/cosmos-sdk/types/module"
	"github.com/cosmos/cosmos-sdk/types/msgservice"
	"github.com/grpc-ecosystem/grpc-gateway/runtime"
	"github.com/spf13/cobra"
	"superfast.local/cosmos/x/economy/types"
)

type AppModuleBasic struct{}

func (AppModuleBasic) Name() string { return types.ModuleName }
func (AppModuleBasic) RegisterLegacyAminoCodec(c *codec.LegacyAmino) {
	c.RegisterConcrete(&types.MsgExecute{}, "superfast/economy/execute", nil)
}
func (AppModuleBasic) RegisterInterfaces(r codectypes.InterfaceRegistry) {
	r.RegisterImplementations((*sdk.Msg)(nil), &types.MsgExecute{})
	msgservice.RegisterMsgServiceDesc(r, &types.Msg_serviceDesc)
}
func (AppModuleBasic) RegisterGRPCGatewayRoutes(client.Context, *runtime.ServeMux) {}
func (AppModuleBasic) DefaultGenesis(codec.JSONCodec) json.RawMessage {
	return json.RawMessage(`{"enabled":false}`)
}
func (AppModuleBasic) ValidateGenesis(_ codec.JSONCodec, _ client.TxEncodingConfig, data json.RawMessage) error {
	_, err := types.Decode(data)
	return err
}
func (AppModuleBasic) GetTxCmd() *cobra.Command {
	root := &cobra.Command{Use: types.ModuleName, Short: "Fixed-budget governance and vesting", RunE: client.ValidateCmd}
	cmd := &cobra.Command{Use: "execute [message.json]", Short: "Sign an economic action; M-of-N requires a DIRECT envelope signed by each named account", Args: cobra.ExactArgs(1), RunE: func(cmd *cobra.Command, args []string) error {
		cc, err := client.GetClientTxContext(cmd)
		if err != nil {
			return err
		}
		data, err := os.ReadFile(args[0])
		if err != nil {
			return err
		}
		var msg types.MsgExecute
		if err := cc.Codec.UnmarshalJSON(data, &msg); err != nil {
			return err
		}
		if len(msg.Signers) == 0 {
			return fmt.Errorf("explicit message signers are required")
		}
		return tx.GenerateOrBroadcastTxCLI(cc, cmd.Flags(), &msg)
	}}
	flags.AddTxFlagsToCmd(cmd)
	root.AddCommand(cmd)
	return root
}
func (AppModuleBasic) GetQueryCmd() *cobra.Command {
	root := &cobra.Command{Use: types.ModuleName, Short: "Query fixed budget and issuance state", RunE: client.ValidateCmd}
	cmd := &cobra.Command{Use: "state", Args: cobra.NoArgs, RunE: func(cmd *cobra.Command, _ []string) error {
		cc, err := client.GetClientQueryContext(cmd)
		if err != nil {
			return err
		}
		r, err := types.NewQueryClient(cc).State(cmd.Context(), &types.QueryStateRequest{})
		if err != nil {
			return err
		}
		return cc.PrintString(r.StateJson + "\n")
	}}
	flags.AddQueryFlagsToCmd(cmd)
	root.AddCommand(cmd)
	return root
}

type AppModule struct {
	AppModuleBasic
	Keeper Keeper
}

func (AppModule) IsAppModule()             {}
func (AppModule) IsOnePerModuleType()      {}
func (AppModule) ConsensusVersion() uint64 { return 1 }
func (m AppModule) RegisterServices(c module.Configurator) {
	types.RegisterMsgServer(c.MsgServer(), m.Keeper)
	types.RegisterQueryServer(c.QueryServer(), m.Keeper)
}
func (m AppModule) InitGenesis(ctx sdk.Context, _ codec.JSONCodec, data json.RawMessage) {
	s, err := types.Decode(data)
	if err != nil {
		panic(err)
	}
	if s.Governance != nil && (uint64(len(s.ProposalArchive)) != s.Governance.ProposalCount || uint64(len(s.EventArchive)) != s.Governance.EventCount) {
		panic("incomplete governance genesis archive")
	}
	for i, p := range s.ProposalArchive {
		if p.ID != uint64(i+1) {
			panic("invalid proposal archive ordering")
		}
		m.Keeper.putProposal(ctx, p)
	}
	for i, e := range s.EventArchive {
		if e.ID != uint64(i+1) {
			panic("invalid event archive ordering")
		}
		b, _ := json.Marshal(e)
		ctx.KVStore(m.Keeper.Key).Set(govKey(3, e.ID), b)
	}
	s.ProposalArchive = nil
	s.EventArchive = nil
	m.Keeper.Set(ctx, s)
}
func (m AppModule) ExportGenesis(ctx sdk.Context, _ codec.JSONCodec) json.RawMessage {
	s := m.Keeper.Get(ctx)
	if s.Governance != nil {
		for id := uint64(1); id <= s.Governance.ProposalCount; id++ {
			p, e := m.Keeper.proposal(ctx, id)
			if e != nil {
				panic(e)
			}
			s.ProposalArchive = append(s.ProposalArchive, p)
		}
		for id := uint64(1); id <= s.Governance.EventCount; id++ {
			var e types.GovernanceEvent
			if err := json.Unmarshal(ctx.KVStore(m.Keeper.Key).Get(govKey(3, id)), &e); err != nil {
				panic(err)
			}
			s.EventArchive = append(s.EventArchive, e)
		}
	}
	b, err := json.Marshal(s)
	if err != nil {
		panic(err)
	}
	return b
}
func (m AppModule) BeginBlock(ctx context.Context) error {
	return m.Keeper.BeginBlock(sdk.UnwrapSDKContext(ctx))
}
