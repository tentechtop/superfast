package economy

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"math"
	"slices"
	"superfast.local/cosmos/x/economy/types"
)

func govKey(prefix byte, id uint64) []byte {
	b := make([]byte, 9)
	b[0] = prefix
	binary.BigEndian.PutUint64(b[1:], id)
	return b
}
func (k Keeper) proposal(ctx sdk.Context, id uint64) (types.Proposal, error) {
	var p types.Proposal
	b := ctx.KVStore(k.Key).Get(govKey(2, id))
	if b == nil {
		return p, fmt.Errorf("proposal not found")
	}
	e := json.Unmarshal(b, &p)
	return p, e
}
func (k Keeper) putProposal(ctx sdk.Context, p types.Proposal) {
	b, e := json.Marshal(p)
	if e != nil {
		panic(e)
	}
	ctx.KVStore(k.Key).Set(govKey(2, p.ID), b)
}
func (k Keeper) governEvent(ctx sdk.Context, s *types.State, msg *types.MsgExecute, id uint64) {
	if s.Governance.EventCount == math.MaxUint64 {
		panic("governance event counter exhausted")
	}
	s.Governance.EventCount++
	hash := sha256.Sum256(ctx.TxBytes())
	detail, _ := json.Marshal(msg)
	event := types.GovernanceEvent{ID: s.Governance.EventCount, Height: ctx.BlockHeight(), Hash: hex.EncodeToString(hash[:]), Action: msg.Action, ProposalID: id, Signers: msg.Signers, Detail: detail}
	b, _ := json.Marshal(event)
	ctx.KVStore(k.Key).Set(govKey(3, event.ID), b)
	ctx.EventManager().EmitEvent(sdk.NewEvent("superfast_governance", sdk.NewAttribute("action", msg.Action), sdk.NewAttribute("proposal_id", types.EventNonce(id))))
}
func memberSigners(s types.State, signers []string, quorum bool) error {
	if len(s.Governors) == 0 || len(signers) == 0 || (quorum && len(signers) < int(s.Threshold)) {
		return fmt.Errorf("governance quorum required")
	}
	for _, a := range signers {
		if !slices.Contains(s.Governors, a) {
			return fmt.Errorf("current governance members only")
		}
	}
	return nil
}
func (k Keeper) checkIntent(ctx sdk.Context, s types.State, i types.Intent) error {
	if err := i.Validate(); err != nil {
		return err
	}
	for _, member := range i.Governors {
		a, _ := sdk.AccAddressFromBech32(member)
		if !k.IsWallet(ctx, a) {
			return fmt.Errorf("governor must be an ordinary wallet")
		}
	}
	if i.Recipient != "" {
		a, _ := sdk.AccAddressFromBech32(i.Recipient)
		if !k.IsWallet(ctx, a) {
			return fmt.Errorf("recipient must be an ordinary wallet")
		}
	}
	if i.Kind == "assign-beneficiary" {
		for _, f := range s.Funds {
			if f.Name == i.Fund && f.Beneficiary != "" {
				return fmt.Errorf("beneficiary already assigned")
			}
		}
	}
	return nil
}
func (k Keeper) govern(ctx sdk.Context, s types.State, msg *types.MsgExecute) (*types.MsgExecuteResponse, error) {
	if msg.Fund != "" || msg.Recipient != "" || msg.Amount != "" || msg.Nonce != 0 || len(msg.Governors) > 0 || msg.Threshold != 0 {
		return nil, fmt.Errorf("unexpected legacy fields")
	}
	if err := memberSigners(s, msg.Signers, msg.Action == "activate-governance" || msg.Action == "execute-proposal"); err != nil {
		return nil, err
	}
	if msg.Action == "activate-governance" {
		if s.Governance != nil {
			return nil, fmt.Errorf("height governance already activated")
		}
		var periods types.Periods
		if e := types.DecodeStrict(msg.PayloadJson, &periods); e != nil {
			return nil, e
		}
		if e := periods.Validate(); e != nil {
			return nil, e
		}
		s.Governance = &types.Governance{Version: 1, Periods: periods, ActivatedHeight: ctx.BlockHeight()}
		k.governEvent(ctx, &s, msg, 0)
		k.Set(ctx, s)
		return &types.MsgExecuteResponse{}, nil
	}
	g := s.Governance
	if g == nil {
		return nil, fmt.Errorf("height governance requires explicit member-authorized activation")
	}
	var p types.Proposal
	if msg.Action == "propose" {
		if len(msg.Signers) != 1 || g.ProposalCount == math.MaxUint64 || ctx.BlockHeight() > math.MaxInt64-g.Periods.VotingBlocks-g.Periods.WaitingBlocks {
			return nil, fmt.Errorf("invalid proposer or height")
		}
		var intent types.Intent
		if e := types.DecodeStrict(msg.PayloadJson, &intent); e != nil {
			return nil, e
		}
		if e := k.checkIntent(ctx, s, intent); e != nil {
			return nil, e
		}
		g.ProposalCount++
		p = types.Proposal{ID: g.ProposalCount, Version: g.Version, Proposer: msg.Signers[0], Intent: intent, Governors: append([]string(nil), s.Governors...), Threshold: s.Threshold, Periods: g.Periods, Height: ctx.BlockHeight(), Deadline: ctx.BlockHeight() + g.Periods.VotingBlocks, Status: "voting", Votes: []types.Vote{}}
	} else {
		var ref types.Reference
		if e := types.DecodeStrict(msg.PayloadJson, &ref); e != nil {
			return nil, e
		}
		var e error
		p, e = k.proposal(ctx, ref.ID)
		if e != nil {
			return nil, e
		}
		if ref.Version != g.Version || p.Version != g.Version {
			return nil, fmt.Errorf("governance version changed")
		}
		if msg.Action != "vote" && ref.Choice != "" {
			return nil, fmt.Errorf("unexpected vote choice")
		}
		status := p.StatusAt(ctx.BlockHeight(), g.Version)
		switch msg.Action {
		case "vote":
			if len(msg.Signers) != 1 || status != "voting" || ctx.BlockHeight() <= p.Height || !slices.Contains([]string{"yes", "no", "abstain"}, ref.Choice) {
				return nil, fmt.Errorf("proposal not open for this vote")
			}
			for _, v := range p.Votes {
				if v.Member == msg.Signers[0] {
					return nil, fmt.Errorf("vote cannot be changed")
				}
			}
			p.Votes = append(p.Votes, types.Vote{Member: msg.Signers[0], Choice: ref.Choice, Height: ctx.BlockHeight()})
			yes := 0
			for _, v := range p.Votes {
				if v.Choice == "yes" {
					yes++
				}
			}
			if yes >= int(p.Threshold) {
				p.Status = "passed"
				p.PassedHeight = ctx.BlockHeight()
				p.ExecuteHeight = ctx.BlockHeight() + p.Periods.WaitingBlocks
			} else if yes+len(p.Governors)-len(p.Votes) < int(p.Threshold) {
				p.Status = "rejected"
			}
		case "cancel-proposal":
			if len(msg.Signers) != 1 || msg.Signers[0] != p.Proposer || len(p.Votes) > 0 || status != "voting" {
				return nil, fmt.Errorf("only proposer may cancel before any vote")
			}
			p.Status = "cancelled"
		case "execute-proposal":
			if status != "passed" || ctx.BlockHeight() < p.ExecuteHeight {
				return nil, fmt.Errorf("proposal is not executable at this height")
			}
			if e := k.checkIntent(ctx, s, p.Intent); e != nil {
				return nil, e
			}
			i := p.Intent
			switch i.Kind {
			case "release-budget", "assign-beneficiary":
				var nonce uint64
				for _, f := range s.Funds {
					if f.Name == i.Fund {
						nonce = f.Nonce
					}
				}
				_, e := k.execute(ctx, &types.MsgExecute{Action: i.Kind, Fund: i.Fund, Recipient: i.Recipient, Amount: i.Amount, Nonce: nonce, Signers: msg.Signers}, true)
				if e != nil {
					return nil, e
				}
				s = k.Get(ctx)
				g = s.Governance
			case "members":
				if g.Version == math.MaxUint64 {
					return nil, fmt.Errorf("governance version exhausted")
				}
				s.Governors = append([]string(nil), i.Governors...)
				s.Threshold = i.Threshold
				g.Version++
			case "periods":
				g.Periods = *i.Periods
			case "opinion": // Manual acknowledgement; no financial effect.
			default:
				return nil, fmt.Errorf("invalid proposal kind")
			}
			p.Status = "executed"
		default:
			return nil, fmt.Errorf("unsupported governance operation")
		}
	}
	k.putProposal(ctx, p)
	k.governEvent(ctx, &s, msg, p.ID)
	k.Set(ctx, s)
	return &types.MsgExecuteResponse{}, nil
}

func (k Keeper) State(goCtx context.Context, req *types.QueryStateRequest) (*types.QueryStateResponse, error) {
	ctx := sdk.UnwrapSDKContext(goCtx)
	s := k.Get(ctx)
	if req == nil {
		req = &types.QueryStateRequest{}
	}
	limit := req.Limit
	if limit == 0 {
		limit = 30
	}
	if limit > 100 {
		return nil, fmt.Errorf("page limit exceeds 100")
	}
	result := struct {
		types.State
		Height       int64                   `json:"height"`
		Proposals    []types.Proposal        `json:"proposals"`
		Events       []types.GovernanceEvent `json:"events"`
		NextProposal uint64                  `json:"next_proposal"`
		NextEvent    uint64                  `json:"next_event"`
	}{State: s, Height: ctx.BlockHeight(), Proposals: []types.Proposal{}, Events: []types.GovernanceEvent{}}
	if s.Governance != nil {
		id := s.Governance.ProposalCount
		if req.BeforeProposal > 0 && req.BeforeProposal <= id {
			id = req.BeforeProposal - 1
		}
		for count := uint32(0); id > 0 && count < limit; count++ {
			p, e := k.proposal(ctx, id)
			if e != nil {
				return nil, e
			}
			p.Status = p.StatusAt(ctx.BlockHeight(), s.Governance.Version)
			result.Proposals = append(result.Proposals, p)
			id--
		}
		if id > 0 {
			result.NextProposal = id + 1
		}
		id = s.Governance.EventCount
		if req.BeforeEvent > 0 && req.BeforeEvent <= id {
			id = req.BeforeEvent - 1
		}
		for count := uint32(0); id > 0 && count < limit; count++ {
			var event types.GovernanceEvent
			b := ctx.KVStore(k.Key).Get(govKey(3, id))
			if e := json.Unmarshal(b, &event); e != nil {
				return nil, e
			}
			result.Events = append(result.Events, event)
			id--
		}
		if id > 0 {
			result.NextEvent = id + 1
		}
	}
	b, e := json.Marshal(result)
	return &types.QueryStateResponse{StateJson: string(b)}, e
}
