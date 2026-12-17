package app

import (
	"encoding/json"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"superfast.local/cosmos/x/economy"
	et "superfast.local/cosmos/x/economy/types"
	"testing"
	"time"
)

// Runs against the initialized real SDK bank/store from economy_test, with disposable identities.
// Direct keeper calls test state-machine authorization, not possession of the fixed authority key.
func testHeightGovernance(t *testing.T, a *App, ctx sdk.Context, g1, g2, recipient string) {
	t.Helper()
	ctx = ctx.WithBlockHeight(10)
	payload := func(v any) string {
		b, e := json.Marshal(v)
		if e != nil {
			t.Fatal(e)
		}
		return string(b)
	}
	call := func(action string, signers []string, v any, want bool) {
		t.Helper()
		_, err := a.EconomyKeeper.Execute(ctx, &et.MsgExecute{Action: action, Signers: signers, PayloadJson: payload(v)})
		if (err == nil) != want {
			t.Fatalf("%s at %d want=%v: %v", action, ctx.BlockHeight(), want, err)
		}
	}
	members := []string{g1, g2}
	periods := et.Periods{VotingBlocks: 2, WaitingBlocks: 3}
	call("activate-governance", []string{g1}, periods, false)
	call("activate-governance", members, periods, true)
	call("activate-governance", members, periods, false)
	intent := et.Intent{Kind: "opinion", Title: "Test opinion", Reason: "Height boundary test"}
	call("propose", []string{recipient}, intent, false)
	call("propose", []string{g1}, intent, true)
	vote := func(id uint64, who, choice string, want bool) {
		call("vote", []string{who}, et.Reference{ID: id, Version: 1, Choice: choice}, want)
	}
	vote(1, g1, "yes", false) // Publishing block does not count.
	ctx = ctx.WithBlockHeight(11)
	vote(1, g1, "yes", true)
	vote(1, g1, "no", false)
	ctx = ctx.WithBlockHeight(12)
	vote(1, g2, "yes", true) // Last voting block is inclusive.
	ref := et.Reference{ID: 1, Version: 1}
	ctx = ctx.WithBlockTime(ctx.BlockTime().Add(500 * 24 * time.Hour))
	call("execute-proposal", members, ref, false) // Wall clock cannot advance the block threshold.
	ctx = ctx.WithBlockHeight(14)
	call("execute-proposal", members, ref, false)
	ctx = ctx.WithBlockHeight(15)
	call("execute-proposal", []string{g1}, ref, false)
	call("execute-proposal", members, ref, true)
	call("execute-proposal", members, ref, false)
	// An expired proposal rejects a vote even when no previous query finalized it.
	call("propose", []string{g1}, intent, true)
	ctx = ctx.WithBlockHeight(18)
	vote(2, g2, "yes", false)
	// Existing proposals keep the old period snapshot when a period change executes.
	changed := et.Intent{Kind: "periods", Title: "Longer vote", Reason: "Test immutable periods", Periods: &et.Periods{VotingBlocks: 8, WaitingBlocks: 2}}
	call("propose", []string{g1}, changed, true) // id 3
	call("propose", []string{g1}, intent, true)  // id 4
	ctx = ctx.WithBlockHeight(19)
	vote(3, g1, "yes", true)
	vote(3, g2, "yes", true)
	vote(4, g1, "yes", true)
	vote(4, g2, "yes", true)
	ctx = ctx.WithBlockHeight(22)
	call("execute-proposal", members, et.Reference{ID: 3, Version: 1}, true)
	state := a.EconomyKeeper.Get(ctx)
	if state.Governance.Periods.VotingBlocks != 8 {
		t.Fatal("periods were not applied")
	}
	// Legacy financial paths cannot bypass voting after explicit activation.
	if _, e := a.EconomyKeeper.Execute(ctx, &et.MsgExecute{Action: "release-budget", Signers: members, Fund: "community", Recipient: recipient, Amount: "1", Nonce: 3}); e == nil {
		t.Fatal("legacy budget bypass")
	}
	spend := et.Intent{Kind: "release-budget", Title: "Budget", Reason: "Exact integer payment", Fund: "community", Recipient: recipient, Amount: "1"}
	call("propose", []string{g1}, spend, true) // id 5
	ctx = ctx.WithBlockHeight(23)
	vote(5, g1, "yes", true)
	vote(5, g2, "yes", true)
	before := a.BankKeeper.GetBalance(ctx, sdk.MustAccAddressFromBech32(recipient), BaseDenom).Amount
	ctx = ctx.WithBlockHeight(25)
	call("execute-proposal", members, et.Reference{ID: 5, Version: 1}, true)
	after := a.BankKeeper.GetBalance(ctx, sdk.MustAccAddressFromBech32(recipient), BaseDenom).Amount
	if after.Sub(before).String() != "1" {
		t.Fatal("exact payment missing")
	}
	rotate := et.Intent{Kind: "members", Title: "Rotate", Reason: "Old members authorize", Governors: []string{g1, recipient}, Threshold: 2}
	call("propose", []string{g1}, rotate, true) // id 6
	ctx = ctx.WithBlockHeight(26)
	vote(6, g1, "yes", true)
	vote(6, g2, "yes", true)
	ctx = ctx.WithBlockHeight(28)
	call("execute-proposal", members, et.Reference{ID: 6, Version: 1}, true)
	call("execute-proposal", []string{g1, recipient}, et.Reference{ID: 4, Version: 1}, false)
	call("propose", []string{g2}, intent, false)
	r, e := a.EconomyKeeper.State(ctx, &et.QueryStateRequest{Limit: 2})
	if e != nil {
		t.Fatal(e)
	}
	var result struct {
		Proposals    []et.Proposal        `json:"proposals"`
		Events       []et.GovernanceEvent `json:"events"`
		NextProposal uint64               `json:"next_proposal"`
	}
	if e = json.Unmarshal([]byte(r.StateJson), &result); e != nil {
		t.Fatal(e)
	}
	if len(result.Proposals) != 2 || result.NextProposal != 5 || len(result.Events) != 2 {
		t.Fatal("query pagination incorrect")
	}
	r, e = a.EconomyKeeper.State(ctx, &et.QueryStateRequest{BeforeProposal: 5, Limit: 1})
	if e != nil {
		t.Fatal(e)
	}
	if e = json.Unmarshal([]byte(r.StateJson), &result); e != nil {
		t.Fatal(e)
	}
	if result.Proposals[0].Status != "invalidated" || result.Proposals[0].Periods.VotingBlocks != 2 || result.Proposals[0].ExecuteHeight != 22 {
		t.Fatal("old proposal snapshot/version changed")
	}
	// Export/import retains the per-proposal store and history, without mutating the live state.
	mod := economy.AppModule{Keeper: a.EconomyKeeper}
	exported := mod.ExportGenesis(ctx, nil)
	cache, _ := ctx.CacheContext()
	mod.InitGenesis(cache, nil, exported)
	restored := mod.ExportGenesis(cache, nil)
	if string(exported) != string(restored) {
		t.Fatal("governance archive did not round trip")
	}
}
