package stake

import (
	"bytes"
	"encoding/binary"
	"math"
	"testing"

	"superfast-node/runtime"
	"superfast-node/structure"
)

func TestTimedUnbondDelegatorsAndSelfHaveIndependentPersistedDeadlines(t *testing.T) {
	state := testValidatorState(t)
	alice, bob := testPublicKey(t, 231), testPublicKey(t, 232)
	state.ActiveStake = 10 * MinimumStakeLamports
	state.Delegations = []DelegationState{{DelegatorAccount: alice, ActiveStake: 3 * MinimumStakeLamports}, {DelegatorAccount: bob, ActiveStake: 3 * MinimumStakeLamports}}
	base, validator := supplyStakeContext(t, state, state.StakerAccount, 4)
	for _, a := range []structure.PublicKey{alice, bob} {
		base.Accounts[a] = structure.Account{Lamports: 100_000_000, Owner: structure.DefaultBuiltinProgramIDs.System}
	}
	before := supplyStakeTotal(base.Accounts)
	ctxFor := func(actor structure.PublicKey, epoch uint64, when int64) runtime.InstructionContext {
		ctx := base
		keys := []structure.PublicKey{actor, validator, structure.DefaultBuiltinProgramIDs.Stake}
		ctx.Message = structure.ResolvedMessage{Header: structure.MessageHeader{NumRequiredSignatures: 1, NumReadonlyUnsignedAccounts: 1}, StaticAccountKeys: keys, AccountKeys: keys}
		ctx.CurrentEpoch = epoch
		ctx.BlockTimestampUnix = when
		ctx.MinimumUnbondSeconds = 604800
		return ctx
	}
	start := int64(1_800_000_000)
	for i, actor := range []structure.PublicKey{alice, bob, state.StakerAccount} {
		ctx := ctxFor(actor, uint64(4+i), start+int64(i)*1000)
		instruction := Instruction{Amount: MinimumStakeLamports, UnlockEpoch: 20}
		var err error
		if i == 2 {
			err = executeUnstake(instruction, ctx)
		} else {
			err = executeUndelegate(instruction, ctx)
		}
		if err != nil {
			t.Fatal(err)
		}
		// Copying persisted bytes simulates restoring this account between calls.
		account := base.Accounts[validator]
		account.Data = append([]byte(nil), account.Data...)
		base.Accounts[validator] = account
	}
	stored, err := UnmarshalValidatorStateBinary(base.Accounts[validator].Data)
	if err != nil {
		t.Fatal(err)
	}
	if stored.UnlockUnix != uint64(start+604801+2000) || stored.Delegations[0].UnlockUnix != uint64(start+604801) || stored.Delegations[1].UnlockUnix != uint64(start+604801+1000) {
		t.Fatal("unbond deadlines were shared between distinct owners")
	}
	if err := executeWithdrawDelegation(Instruction{}, ctxFor(alice, 1000, start+604801)); err != nil {
		t.Fatal(err)
	}
	if err := executeWithdrawDelegation(Instruction{}, ctxFor(bob, 1000, start+604801)); err == nil {
		t.Fatal("one delegator borrowed another owner's earlier deadline")
	}
	if err := executeWithdrawUnstaked(Instruction{}, ctxFor(state.StakerAccount, 1000, start+604801+1000)); err == nil {
		t.Fatal("staker borrowed delegation's earlier deadline")
	}
	if err := executeWithdrawDelegation(Instruction{}, ctxFor(bob, 1000, start+604801+1000)); err != nil {
		t.Fatal(err)
	}
	if err := executeWithdrawUnstaked(Instruction{}, ctxFor(state.StakerAccount, 1000, start+604801+2000)); err != nil {
		t.Fatal(err)
	}
	if supplyStakeTotal(base.Accounts).Cmp(before) != 0 {
		t.Fatal("time-checked principal movements changed supply")
	}
}

func TestTimedUnbondExtensionStrictFormatAndLegacyClockCannotBypass(t *testing.T) {
	state := testValidatorState(t)
	state.ActiveStake = 5 * MinimumStakeLamports
	state.UnlockingStake = MinimumStakeLamports
	state.UnlockEpoch = 5
	state.Delegations = []DelegationState{{DelegatorAccount: testPublicKey(t, 233), ActiveStake: MinimumStakeLamports}}
	legacy, err := state.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	state.UnlockUnix = 1_800_604_801
	state.Delegations[0].UnlockUnix = 1_800_604_802
	timed, err := state.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(timed[:len(legacy)], legacy) {
		t.Fatal("timed extension rewrote legacy stake fields")
	}
	badCount := append([]byte(nil), timed...)
	binary.LittleEndian.PutUint32(badCount[len(legacy)+12:len(legacy)+16], math.MaxUint32)
	badMagic := append([]byte(nil), timed...)
	badMagic[len(legacy)] = 'X'
	empty := append(append([]byte(nil), legacy...), []byte("SUT1")...)
	empty = append(empty, make([]byte, 8)...)
	empty = binary.LittleEndian.AppendUint32(empty, 1)
	empty = append(empty, make([]byte, 8)...)
	for _, data := range [][]byte{badCount, badMagic, empty, timed[:len(timed)-1], append(append([]byte(nil), timed...), 0)} {
		if _, err := UnmarshalValidatorStateBinary(data); err == nil {
			t.Fatal("corrupt or redundant SUT1 extension accepted")
		}
	}
	decoded, err := UnmarshalValidatorStateBinary(legacy)
	if err != nil {
		t.Fatal(err)
	}
	ctx, _ := supplyStakeContext(t, decoded, decoded.StakerAccount, 1000)
	ctx.MinimumUnbondSeconds = 604800
	ctx.BlockTimestampUnix = 1_900_000_000
	if err := executeWithdrawUnstaked(Instruction{UnlockEpoch: math.MaxUint64}, ctx); err == nil {
		t.Fatal("stripping the time extension bypassed H2's mandatory time lock")
	}
	if unbondTimeMature(state.UnlockUnix, runtime.InstructionContext{BlockTimestampUnix: 1_800_000_000}) {
		t.Fatal("omitted runtime policy bypassed a persisted deadline")
	}
}

func TestTimedUnbondArithmeticBoundariesAndMillisecondsStayConservative(t *testing.T) {
	const delay = uint64(604800)
	for _, offset := range []int64{0, 1, 500, 999} {
		startMs := int64(1_800_000_000_000) + offset
		deadline := uint64(0)
		if err := extendUnbondTime(&deadline, runtime.InstructionContext{BlockTimestampUnix: startMs / 1000, MinimumUnbondSeconds: delay}); err != nil {
			t.Fatal(err)
		}
		if int64(deadline)*1000-startMs < int64(delay)*1000 {
			t.Fatal("rounded seconds shortened the required millisecond interval")
		}
		if unbondTimeMature(deadline, runtime.InstructionContext{BlockTimestampUnix: int64(deadline) - 1, MinimumUnbondSeconds: delay}) {
			t.Fatal("withdrawal one second before persisted deadline accepted")
		}
	}
	deadline := uint64(7)
	lastSafe := int64(math.MaxInt64) - int64(delay) - 1
	if err := extendUnbondTime(&deadline, runtime.InstructionContext{BlockTimestampUnix: lastSafe, MinimumUnbondSeconds: delay}); err != nil || deadline != math.MaxInt64 {
		t.Fatal("safe boundary was not represented exactly")
	}
	before := deadline
	for _, ctx := range []runtime.InstructionContext{{BlockTimestampUnix: lastSafe + 1, MinimumUnbondSeconds: delay}, {BlockTimestampUnix: 1, MinimumUnbondSeconds: math.MaxUint64}, {BlockTimestampUnix: -1, MinimumUnbondSeconds: delay}, {BlockTimestampUnix: 0, MinimumUnbondSeconds: delay}} {
		if err := extendUnbondTime(&deadline, ctx); err == nil || deadline != before {
			t.Fatal("invalid or overflowing time changed the existing deadline")
		}
	}
}
