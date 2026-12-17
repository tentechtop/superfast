package economy

import (
	"context"
	"encoding/json"
	"fmt"
	"math"

	sdkmath "cosmossdk.io/math"
	storetypes "cosmossdk.io/store/types"
	cmtproto "github.com/cometbft/cometbft/proto/tendermint/types"
	sdk "github.com/cosmos/cosmos-sdk/types"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
	bankkeeper "github.com/cosmos/cosmos-sdk/x/bank/keeper"
	distrkeeper "github.com/cosmos/cosmos-sdk/x/distribution/keeper"
	distrtypes "github.com/cosmos/cosmos-sdk/x/distribution/types"
	stakingkeeper "github.com/cosmos/cosmos-sdk/x/staking/keeper"
	stakingtypes "github.com/cosmos/cosmos-sdk/x/staking/types"
	"superfast.local/cosmos/x/economy/types"
)

type Keeper struct {
	Key          *storetypes.KVStoreKey
	Bank         bankkeeper.BaseKeeper
	Distribution distrkeeper.Keeper
	Staking      *stakingkeeper.Keeper
	IsWallet     func(sdk.Context, sdk.AccAddress) bool
}

func (k Keeper) Get(ctx sdk.Context) types.State {
	b := ctx.KVStore(k.Key).Get([]byte{1})
	if b == nil {
		return types.State{}
	}
	s, err := types.Decode(b)
	if err != nil {
		panic(err)
	}
	return s
}
func (k Keeper) Set(ctx sdk.Context, s types.State) {
	if err := s.Validate(); err != nil {
		panic(err)
	}
	b, err := json.Marshal(s)
	if err != nil {
		panic(err)
	}
	ctx.KVStore(k.Key).Set([]byte{1}, b)
}

func (k Keeper) Execute(goCtx context.Context, msg *types.MsgExecute) (*types.MsgExecuteResponse, error) {
	ctx, write := sdk.UnwrapSDKContext(goCtx).CacheContext()
	r, err := k.execute(ctx, msg, false)
	if err == nil {
		write()
	}
	return r, err
}
func (k Keeper) execute(goCtx context.Context, msg *types.MsgExecute, approved bool) (*types.MsgExecuteResponse, error) {
	ctx := sdk.UnwrapSDKContext(goCtx)
	s := k.Get(ctx)
	if !s.Enabled {
		return nil, fmt.Errorf("fixed economic policy is not enabled on this development chain")
	}
	if msg == nil || len(msg.Signers) == 0 || len(msg.Signers) > 11 {
		return nil, fmt.Errorf("invalid economic transaction signers")
	}
	seen := map[string]bool{}
	for _, signer := range msg.Signers {
		a, err := sdk.AccAddressFromBech32(signer)
		if err != nil || seen[signer] || !k.IsWallet(ctx, a) {
			return nil, fmt.Errorf("invalid or duplicate economic signer")
		}
		seen[signer] = true
	}
	if msg.Action == "activate-governance" || msg.Action == "propose" || msg.Action == "vote" || msg.Action == "cancel-proposal" || msg.Action == "execute-proposal" {
		return k.govern(ctx, s, msg)
	}
	if msg.PayloadJson != "" && msg.Action != "configure-governance" {
		return nil, fmt.Errorf("unexpected governance payload")
	}
	if s.Governance != nil && !approved && (msg.Action == "assign-beneficiary" || msg.Action == "release-budget") {
		return nil, fmt.Errorf("approved height-governance proposal required")
	}
	if msg.Action == "configure-governance" {
		if len(s.Governors) != 0 || len(msg.Signers) != 1 || msg.Signers[0] != s.Authority || msg.Nonce != 0 || msg.Fund != "" || msg.Recipient != "" || msg.Amount != "" {
			return nil, fmt.Errorf("only original authority can initialize governance once")
		}
		if err := types.ValidateGovernors(msg.Governors, msg.Threshold); err != nil {
			return nil, err
		}
		for _, member := range msg.Governors {
			a, _ := sdk.AccAddressFromBech32(member)
			if !k.IsWallet(ctx, a) {
				return nil, fmt.Errorf("governor must be an ordinary wallet")
			}
		}
		s.Governors = append([]string(nil), msg.Governors...)
		s.Threshold = msg.Threshold
		if msg.PayloadJson != "" {
			var periods types.Periods
			if err := types.DecodeStrict(msg.PayloadJson, &periods); err != nil {
				return nil, err
			}
			if err := periods.Validate(); err != nil {
				return nil, err
			}
			s.Governance = &types.Governance{Version: 1, Periods: periods, ActivatedHeight: ctx.BlockHeight()}
		}
	} else {
		if len(msg.Governors) != 0 || msg.Threshold != 0 {
			return nil, fmt.Errorf("unexpected governance fields")
		}
		index := -1
		for i, f := range s.Funds {
			if f.Name == msg.Fund {
				index = i
				break
			}
		}
		if index < 0 {
			return nil, fmt.Errorf("unknown budget")
		}
		f := &s.Funds[index]
		if msg.Nonce != f.Nonce || f.Nonce == math.MaxUint64 {
			return nil, fmt.Errorf("budget nonce mismatch")
		}
		to, err := sdk.AccAddressFromBech32(msg.Recipient)
		if err != nil || !k.IsWallet(ctx, to) {
			return nil, fmt.Errorf("recipient must be an ordinary wallet")
		}
		vesting := f.Name == "team" || f.Name == "founder"
		if msg.Action == "claim-vested" {
			if !vesting || f.Beneficiary == "" || msg.Recipient != f.Beneficiary || len(msg.Signers) != 1 || msg.Signers[0] != f.Beneficiary {
				return nil, fmt.Errorf("only the assigned beneficiary may claim vested funds")
			}
		} else {
			if s.Threshold < 2 || len(msg.Signers) < int(s.Threshold) {
				return nil, fmt.Errorf("M-of-N governance signatures required")
			}
			members := map[string]bool{}
			for _, m := range s.Governors {
				members[m] = true
			}
			for _, signer := range msg.Signers {
				if !members[signer] {
					return nil, fmt.Errorf("signer is not a configured governor")
				}
			}
		}
		switch msg.Action {
		case "assign-beneficiary":
			if !vesting || f.Beneficiary != "" || msg.Amount != "" {
				return nil, fmt.Errorf("beneficiary is assigned once, only for team/founder")
			}
			f.Beneficiary = msg.Recipient
		case "release-budget", "claim-vested":
			if msg.Action == "release-budget" && vesting {
				return nil, fmt.Errorf("team/founder budgets cannot bypass vesting")
			}
			amount, err := types.Amount(msg.Amount)
			if err != nil || !amount.IsPositive() {
				return nil, fmt.Errorf("positive integer amount required")
			}
			spent := types.MustAmount(f.Spent)
			limit := types.MustAmount(f.Allocation)
			if msg.Action == "claim-vested" {
				limit = types.Vested(s, *f, ctx.BlockTime().UnixMilli())
			}
			if spent.Add(amount).GT(limit) {
				return nil, fmt.Errorf("amount exceeds available budget or vested entitlement")
			}
			if err := k.Bank.SendCoinsFromModuleToAccount(ctx, types.FundModule(f.Name), to, sdk.NewCoins(sdk.NewCoin(types.Denom, amount))); err != nil {
				return nil, err
			}
			f.Spent = spent.Add(amount).String()
		default:
			return nil, fmt.Errorf("unsupported economic action")
		}
		f.Nonce++
	}
	if s.Governance != nil && !approved {
		k.governEvent(ctx, &s, msg, 0)
	}
	k.Set(ctx, s)
	ctx.EventManager().EmitEvent(sdk.NewEvent("superfast_economy", sdk.NewAttribute("action", msg.Action), sdk.NewAttribute("fund", msg.Fund), sdk.NewAttribute("nonce", types.EventNonce(msg.Nonce))))
	return &types.MsgExecuteResponse{}, nil
}

// New issuance goes only to authenticated commit signers. Ordinary transaction
// fees continue through distribution separately; delegators share the same pool.
func (k Keeper) BeginBlock(ctx sdk.Context) error {
	s := k.Get(ctx)
	if !s.Enabled {
		return nil
	}
	budget, err := types.Advance(&s, ctx.BlockTime().UnixMilli(), ctx.BlockHeight(), k.Bank.GetSupply(ctx, types.Denom).Amount)
	if err != nil {
		return err
	}
	type recipient struct {
		val    stakingtypes.ValidatorI
		power  int64
		amount sdkmath.Int
	}
	recipients := []recipient{}
	power := sdkmath.ZeroInt()
	seen := map[string]bool{}
	for _, vote := range ctx.VoteInfos() {
		if vote.BlockIdFlag != cmtproto.BlockIDFlagCommit || vote.Validator.Power <= 0 {
			continue
		}
		address := sdk.ConsAddress(vote.Validator.Address)
		id := string(address)
		if seen[id] {
			return fmt.Errorf("duplicate authenticated commit voter")
		}
		seen[id] = true
		val, err := k.Staking.ValidatorByConsAddr(ctx, address)
		if err != nil {
			return err
		}
		if val == nil || val.IsJailed() || !val.IsBonded() {
			continue
		}
		power = power.AddRaw(vote.Validator.Power)
		recipients = append(recipients, recipient{val: val, power: vote.Validator.Power})
	}
	actual := sdkmath.ZeroInt()
	if power.IsPositive() && budget.IsPositive() {
		for i, r := range recipients {
			recipients[i].amount = budget.MulRaw(r.power).Quo(power)
			actual = actual.Add(recipients[i].amount)
		}
		if actual.IsPositive() {
			coins := sdk.NewCoins(sdk.NewCoin(types.Denom, actual))
			if err := k.Bank.MintCoins(ctx, types.ModuleName, coins); err != nil {
				return err
			}
			if err := k.Bank.SendCoinsFromModuleToModule(ctx, types.ModuleName, distrtypes.ModuleName, coins); err != nil {
				return err
			}
			for _, r := range recipients {
				if r.amount.IsPositive() {
					if err := k.Distribution.AllocateTokensToValidator(ctx, r.val, sdk.NewDecCoinsFromCoins(sdk.NewCoin(types.Denom, r.amount))); err != nil {
						return err
					}
				}
			}
		}
	}
	types.RecordMint(&s, actual)
	k.Set(ctx, s)
	ctx.EventManager().EmitEvent(sdk.NewEvent("superfast_issuance", sdk.NewAttribute("amount", actual.String()), sdk.NewAttribute("denom", types.Denom)))
	return nil
}

func ModulePermissions() []*authtypes.ModuleAccount {
	accounts := []*authtypes.ModuleAccount{authtypes.NewEmptyModuleAccount(types.ModuleName, authtypes.Minter)}
	for _, name := range types.FundNames {
		accounts = append(accounts, authtypes.NewEmptyModuleAccount(types.FundModule(name)))
	}
	return accounts
}
