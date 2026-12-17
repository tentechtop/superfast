package stake

import (
	"bytes"
	"superfast-node/runtime"
	"testing"
)

func TestTimedUnbondUsesSignedTimeForSelfAndDelegation(t *testing.T) {
	for _, delegated := range []bool{false, true} {
		state := testValidatorState(t)
		state.ActiveStake = 5 * MinimumStakeLamports
		actor := state.StakerAccount
		if delegated {
			actor = testPublicKey(t, 224)
			state.Delegations = []DelegationState{{DelegatorAccount: actor, ActiveStake: 2 * MinimumStakeLamports}}
		}
		ctx, validator := supplyStakeContext(t, state, actor, 4)
		ctx.BlockTimestampUnix = 1_800_000_000
		ctx.MinimumUnbondSeconds = 604800
		initial := supplyStakeTotal(ctx.Accounts)
		unbond := executeUnstake
		withdraw := executeWithdrawUnstaked
		if delegated {
			unbond = executeUndelegate
			withdraw = executeWithdrawDelegation
		}
		if err := unbond(Instruction{Amount: MinimumStakeLamports, UnlockEpoch: 5}, ctx); err != nil {
			t.Fatal(err)
		}
		stored := append([]byte(nil), ctx.Accounts[validator].Data...)
		decoded, err := UnmarshalValidatorStateBinary(stored)
		if err != nil {
			t.Fatal(err)
		}
		deadline := decoded.UnlockUnix
		if delegated {
			deadline = decoded.Delegations[0].UnlockUnix
		}
		if deadline != 1_800_604_801 {
			t.Fatalf("wrong consensus deadline %d", deadline)
		}
		reencoded, err := decoded.MarshalBinary()
		if err != nil || !bytes.Equal(reencoded, stored) {
			t.Fatal("timed extension not canonical")
		}
		ctx.CurrentEpoch = 1_000_000
		ctx.BlockTimestampUnix = int64(deadline) - 1
		if err := withdraw(Instruction{UnlockEpoch: ^uint64(0)}, ctx); err == nil {
			t.Fatal("fast epochs or self-reported epoch bypassed time wait")
		}
		if !bytes.Equal(stored, ctx.Accounts[validator].Data) {
			t.Fatal("early withdrawal changed persisted state")
		}
		ctx.BlockTimestampUnix = int64(deadline)
		if err := withdraw(Instruction{UnlockEpoch: 0}, ctx); err != nil {
			t.Fatal(err)
		}
		if supplyStakeTotal(ctx.Accounts).Cmp(initial) != 0 {
			t.Fatal("time-bound withdrawal changed native supply")
		}
		ctx.MinimumUnbondSeconds = 0
		ctx.BlockTimestampUnix = 0
		if unbondTimeMature(deadline, ctx) {
			t.Fatal("legacy execution context bypassed a persisted timestamp")
		}
	}
}

func TestTimedUnbondCannotShortenAndRejectsMissingClock(t *testing.T) {
	deadline := uint64(1_900_000_000)
	ctx := runtime.InstructionContext{BlockTimestampUnix: 1_800_000_000, MinimumUnbondSeconds: 604800}
	if err := extendUnbondTime(&deadline, ctx); err != nil || deadline != 1_900_000_000 {
		t.Fatal("existing deadline was shortened")
	}
	for _, clock := range []int64{0, -1, int64(^uint64(0) >> 1)} {
		ctx.BlockTimestampUnix = clock
		if err := extendUnbondTime(&deadline, ctx); err == nil {
			t.Fatalf("unsafe clock %d accepted", clock)
		}
	}
	state := testValidatorState(t)
	state.UnlockUnix = 100
	state.Delegations = []DelegationState{{DelegatorAccount: testPublicKey(t, 224), ActiveStake: MinimumStakeLamports, UnlockUnix: 200}}
	data, err := state.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	for _, bad := range [][]byte{data[:len(data)-1], append(append([]byte(nil), data...), 0)} {
		if _, err := UnmarshalValidatorStateBinary(bad); err == nil {
			t.Fatal("malformed timed extension accepted")
		}
	}
}
