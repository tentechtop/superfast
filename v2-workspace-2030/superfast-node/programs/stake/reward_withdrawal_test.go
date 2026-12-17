package stake

import (
	"bytes"
	"math/big"
	"reflect"
	"testing"

	"superfast-node/runtime"
	"superfast-node/structure"
)

func rewardWithdrawalContext(t *testing.T) (runtime.InstructionContext, structure.PublicKey, structure.PublicKey, uint64) {
	t.Helper()
	state := testValidatorState(t)
	state.ActiveStake, state.PendingStake, state.UnlockingStake = 30_000_000, 20_000_000, 10_000_000
	state.UnlockEpoch, state.UnlockUnix = 100, 1_900_000_000
	state.Delegations = []DelegationState{{DelegatorAccount: testPublicKey(t, 12), ActiveStake: 20_000_000, PendingStake: 10_000_000, UnlockingStake: 5_000_000, UnlockEpoch: 200, UnlockUnix: 1_950_000_000}}
	state.RewardLamports, state.CommissionRewardLamports, state.LastRewardEpoch = 9_000, 9_000, 7
	data, err := state.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	rent, err := structure.DefaultRentConfig.MinimumBalance(len(data))
	if err != nil {
		t.Fatal(err)
	}
	principal := state.ActiveStake + state.PendingStake + state.UnlockingStake
	account, err := structure.NewAccount(principal+rent+9_000, data, structure.DefaultBuiltinProgramIDs.Stake, false, 0)
	if err != nil {
		t.Fatal(err)
	}
	validator, owner := testPublicKey(t, 40), state.StakerAccount
	ownerAccount, err := structure.NewAccount(100_000_000, nil, structure.DefaultBuiltinProgramIDs.System, false, 0)
	if err != nil {
		t.Fatal(err)
	}
	keys := []structure.PublicKey{owner, validator, structure.DefaultBuiltinProgramIDs.Stake}
	context := runtime.InstructionContext{Instruction: structure.CompiledInstruction{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}}, Message: structure.ResolvedMessage{Header: structure.MessageHeader{NumRequiredSignatures: 1, NumReadonlyUnsignedAccounts: 1}, StaticAccountKeys: keys, AccountKeys: keys}, Accounts: map[structure.PublicKey]structure.Account{owner: ownerAccount, validator: account}, RentConfig: structure.DefaultRentConfig, BuiltinPrograms: structure.DefaultBuiltinProgramIDs, CurrentEpoch: 8, BlockTimestampUnix: 1_800_000_000, MinimumUnbondSeconds: 604800}
	return context, owner, validator, principal + rent
}

func TestValidatorRewardWithdrawalReservesAllPrincipalAndRent(t *testing.T) {
	context, owner, validator, reserve := rewardWithdrawalContext(t)
	before := context.Accounts[validator].Clone()
	ownerBefore := context.Accounts[owner].Lamports
	total := supplyStakeTotal(context.Accounts)
	instruction, err := NewWithdrawValidatorRewardsInstruction(9_000)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := instruction.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := UnmarshalInstructionBinary(encoded)
	if err != nil || decoded.Type != InstructionWithdrawValidatorRewards {
		t.Fatalf("withdrawal encoding: %v", err)
	}
	context.Instruction.Data = encoded
	if err := NewProgram(structure.DefaultBuiltinProgramIDs.Stake).Execute(context); err != nil {
		t.Fatal(err)
	}
	if context.Accounts[validator].Lamports != reserve || context.Accounts[owner].Lamports != ownerBefore+9_000 {
		t.Fatal("principal, rent or reward destination changed")
	}
	if !bytes.Equal(before.Data, context.Accounts[validator].Data) {
		t.Fatal("withdrawal altered stake, unlocking clocks, cumulative rewards or settlement watermark")
	}
	if supplyStakeTotal(context.Accounts).Cmp(total) != 0 {
		t.Fatal("reward withdrawal minted or burned SFAST")
	}
	if available, err := AvailableValidatorRewards(context.Accounts[validator], context.RentConfig); err != nil || available != 0 {
		t.Fatalf("available after payout: %d %v", available, err)
	}
	snapshot := map[structure.PublicKey]structure.Account{}
	for key, account := range context.Accounts {
		snapshot[key] = account.Clone()
	}
	if err := NewProgram(structure.DefaultBuiltinProgramIDs.Stake).Execute(context); err == nil {
		t.Fatal("repeated withdrawal spent principal")
	}
	if !reflect.DeepEqual(snapshot, context.Accounts) {
		t.Fatal("failed repeated withdrawal changed accounts")
	}
}

func TestValidatorRewardWithdrawalRejectsWrongAuthorityAndHiddenParameters(t *testing.T) {
	for _, kind := range []string{"unsigned", "wrong-owner", "readonly", "wrong-program-owner", "executable", "excess", "alias", "extra-account"} {
		t.Run(kind, func(t *testing.T) {
			context, owner, validator, _ := rewardWithdrawalContext(t)
			instruction, _ := NewWithdrawValidatorRewardsInstruction(1)
			switch kind {
			case "unsigned":
				context.Message.Header.NumRequiredSignatures = 0
			case "wrong-owner":
				context.Message.AccountKeys[0] = testPublicKey(t, 90)
				context.Message.StaticAccountKeys = context.Message.AccountKeys
			case "readonly":
				context.Message.Header.NumReadonlyUnsignedAccounts = 2
			case "wrong-program-owner":
				a := context.Accounts[validator]
				a.Owner = structure.DefaultBuiltinProgramIDs.System
				context.Accounts[validator] = a
			case "executable":
				a := context.Accounts[validator]
				a.Executable = true
				context.Accounts[validator] = a
			case "excess":
				instruction.Amount = 9_001
			case "alias":
				context.Instruction.AccountIndexes = []uint8{0, 0}
			case "extra-account":
				context.Instruction.AccountIndexes = []uint8{0, 1, 0}
			}
			before := new(big.Int).Set(supplyStakeTotal(context.Accounts))
			ownerBefore := context.Accounts[owner].Lamports
			if err := executeWithdrawValidatorRewards(instruction, context); err == nil {
				t.Fatal("unsafe withdrawal accepted")
			}
			if supplyStakeTotal(context.Accounts).Cmp(before) != 0 || context.Accounts[owner].Lamports != ownerBefore {
				t.Fatal("rejected withdrawal changed funds")
			}
		})
	}
	for _, instruction := range []Instruction{{Type: InstructionWithdrawValidatorRewards}, {Type: InstructionWithdrawValidatorRewards, Amount: 1, UnlockEpoch: 1}, {Type: InstructionWithdrawValidatorRewards, Amount: 1, CommissionBps: 1}} {
		if err := instruction.Validate(); err == nil {
			t.Fatal("ambiguous withdrawal instruction accepted")
		}
	}
}

func TestValidatorRewardWithdrawalFailsClosedOnUnderfundingAndOverflow(t *testing.T) {
	context, _, validator, reserve := rewardWithdrawalContext(t)
	a := context.Accounts[validator]
	a.Lamports = reserve - 1
	if _, err := AvailableValidatorRewards(a, context.RentConfig); err == nil {
		t.Fatal("underfunded principal became withdrawable")
	}
	state, err := UnmarshalValidatorStateBinary(a.Data)
	if err != nil {
		t.Fatal(err)
	}
	state.ActiveStake = ^uint64(0) - state.PendingStake - state.UnlockingStake
	a.Data, err = state.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	a.Lamports = ^uint64(0)
	if _, err := AvailableValidatorRewards(a, context.RentConfig); err == nil {
		t.Fatal("principal plus rent overflow became withdrawable")
	}
}
