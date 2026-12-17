package stake

import (
	"math/big"
	"math/rand"
	"reflect"
	"testing"

	"superfast-node/runtime"
	"superfast-node/structure"
)

func supplyStakeContext(t *testing.T, state ValidatorState, actor structure.PublicKey, epoch uint64) (runtime.InstructionContext, structure.PublicKey) {
	t.Helper()
	validator := testPublicKey(t, 221)
	data, err := state.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	actorAccount, err := structure.NewAccount(100_000_000, nil, structure.DefaultBuiltinProgramIDs.System, false, 0)
	if err != nil {
		t.Fatal(err)
	}
	validatorAccount, err := structure.NewAccount(500_000_000, data, structure.DefaultBuiltinProgramIDs.Stake, false, 0)
	if err != nil {
		t.Fatal(err)
	}
	keys := []structure.PublicKey{actor, validator, structure.DefaultBuiltinProgramIDs.Stake}
	return runtime.InstructionContext{
		Instruction:  structure.CompiledInstruction{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}},
		Message:      structure.ResolvedMessage{Header: structure.MessageHeader{NumRequiredSignatures: 1, NumReadonlyUnsignedAccounts: 1}, StaticAccountKeys: keys, AccountKeys: keys},
		Accounts:     map[structure.PublicKey]structure.Account{actor: actorAccount, validator: validatorAccount},
		CurrentEpoch: epoch, RentConfig: structure.DefaultRentConfig, BuiltinPrograms: structure.DefaultBuiltinProgramIDs,
	}, validator
}

func supplyStakeTotal(accounts map[structure.PublicKey]structure.Account) *big.Int {
	total := new(big.Int)
	for _, account := range accounts {
		total.Add(total, new(big.Int).SetUint64(account.Lamports))
	}
	return total
}

func TestSupplyDelegationRetainsDepositedLamports(t *testing.T) {
	state := testValidatorState(t)
	actor := testPublicKey(t, 222)
	ctx, validator := supplyStakeContext(t, state, actor, 3)
	before := supplyStakeTotal(ctx.Accounts)
	if err := executeDelegate(Instruction{Type: InstructionDelegate, Amount: MinimumStakeLamports}, ctx); err != nil {
		t.Fatal(err)
	}
	if after := supplyStakeTotal(ctx.Accounts); after.Cmp(before) != 0 {
		t.Fatalf("delegation changed native supply: before=%s after=%s", before, after)
	}
	if ctx.Accounts[validator].Lamports != 500_000_000+MinimumStakeLamports {
		t.Fatal("delegation principal is not backed by validator lamports")
	}
}

func TestSupplyStakerCannotWithdrawDelegatedUnlockingPrincipal(t *testing.T) {
	state := testValidatorState(t)
	state.ActiveStake = 5 * MinimumStakeLamports
	state.UnlockingStake = 3 * MinimumStakeLamports
	state.UnlockEpoch = 4
	state.Delegations = []DelegationState{{DelegatorAccount: testPublicKey(t, 223), UnlockingStake: MinimumStakeLamports, UnlockEpoch: 4}}
	ctx, validator := supplyStakeContext(t, state, state.StakerAccount, 4)
	before := supplyStakeTotal(ctx.Accounts)
	if err := executeWithdrawUnstaked(Instruction{Type: InstructionWithdrawUnstaked, UnlockEpoch: 4}, ctx); err != nil {
		t.Fatal(err)
	}
	if after := supplyStakeTotal(ctx.Accounts); after.Cmp(before) != 0 {
		t.Fatal("withdraw changed native supply")
	}
	updated, err := UnmarshalValidatorStateBinary(ctx.Accounts[validator].Data)
	if err != nil {
		t.Fatal(err)
	}
	if ctx.Accounts[state.StakerAccount].Lamports != 120_000_000 || updated.UnlockingStake != MinimumStakeLamports {
		t.Fatal("staker withdrew principal reserved for delegators")
	}
}

func TestSupplyStakeWithdrawalUsesConsensusEpoch(t *testing.T) {
	for _, delegated := range []bool{false, true} {
		state := testValidatorState(t)
		state.UnlockingStake = MinimumStakeLamports
		state.UnlockEpoch = 8
		actor := state.StakerAccount
		if delegated {
			actor = testPublicKey(t, 224)
			state.Delegations = []DelegationState{{DelegatorAccount: actor, UnlockingStake: MinimumStakeLamports, UnlockEpoch: 8}}
		}
		ctx, _ := supplyStakeContext(t, state, actor, 3)
		instruction := Instruction{UnlockEpoch: ^uint64(0)}
		var err error
		if delegated {
			err = executeWithdrawDelegation(instruction, ctx)
		} else {
			err = executeWithdrawUnstaked(instruction, ctx)
		}
		if err == nil {
			t.Fatalf("delegated=%v: caller supplied epoch bypassed consensus unlock time", delegated)
		}
	}
}

func TestSupplyStakeRejectsAccountAliases(t *testing.T) {
	state := testValidatorState(t)
	ctx, validator := supplyStakeContext(t, state, state.StakerAccount, 4)
	ctx.Message.AccountKeys[0] = validator
	ctx.Message.StaticAccountKeys[0] = validator
	for _, execute := range []func(Instruction, runtime.InstructionContext) error{executeRegisterValidator, executeStake, executeDelegate} {
		if err := execute(Instruction{Amount: MinimumStakeLamports}, ctx); err == nil {
			t.Fatal("same native balance was counted as additional bonded principal")
		}
	}
}

func TestSupplyStakeCannotShortenExistingUnlockTime(t *testing.T) {
	for _, delegated := range []bool{false, true} {
		state := testValidatorState(t)
		state.ActiveStake = 5 * MinimumStakeLamports
		state.UnlockingStake = MinimumStakeLamports
		state.UnlockEpoch = 20
		actor := state.StakerAccount
		if delegated {
			actor = testPublicKey(t, 224)
			state.Delegations = []DelegationState{{DelegatorAccount: actor, ActiveStake: 2 * MinimumStakeLamports, UnlockingStake: MinimumStakeLamports, UnlockEpoch: 20}}
		}
		ctx, validator := supplyStakeContext(t, state, actor, 4)
		instruction := Instruction{Amount: MinimumStakeLamports, UnlockEpoch: 5}
		var err error
		if delegated {
			err = executeUndelegate(instruction, ctx)
		} else {
			err = executeUnstake(instruction, ctx)
		}
		if err != nil {
			t.Fatal(err)
		}
		updated, err := UnmarshalValidatorStateBinary(ctx.Accounts[validator].Data)
		if err != nil {
			t.Fatal(err)
		}
		unlock := updated.UnlockEpoch
		if delegated {
			unlock = updated.Delegations[0].UnlockEpoch
		}
		if unlock < 20 {
			t.Fatalf("delegated=%v: existing unlock commitment was shortened", delegated)
		}
	}
}

func TestSupplyUnstakeRequiresFutureConsensusEpoch(t *testing.T) {
	for _, delegated := range []bool{false, true} {
		state := testValidatorState(t)
		state.ActiveStake = 5 * MinimumStakeLamports
		actor := state.StakerAccount
		if delegated {
			actor = testPublicKey(t, 224)
			state.Delegations = []DelegationState{{DelegatorAccount: actor, ActiveStake: 2 * MinimumStakeLamports}}
		}
		ctx, _ := supplyStakeContext(t, state, actor, 4)
		instruction := Instruction{Amount: MinimumStakeLamports, UnlockEpoch: 4}
		var err error
		if delegated {
			err = executeUndelegate(instruction, ctx)
		} else {
			err = executeUnstake(instruction, ctx)
		}
		if err == nil {
			t.Fatalf("delegated=%v: stake became withdrawable before epoch transition", delegated)
		}
	}
}

func TestSupplyRandomizedStakeLifecycleConservesNativePrincipal(t *testing.T) {
	for seed := int64(1); seed <= 12; seed++ {
		rng := rand.New(rand.NewSource(seed))
		state := testValidatorState(t)
		state.ActiveStake = 500_000_000
		ctx, validator := supplyStakeContext(t, state, state.StakerAccount, 1)
		actors := []structure.PublicKey{state.StakerAccount}
		for index := 0; index < 9; index++ {
			actor := testPublicKey(t, byte(230+index))
			actors = append(actors, actor)
			account, err := structure.NewAccount(3_000_000_000_000_000_000, nil, structure.DefaultBuiltinProgramIDs.System, false, 0)
			if err != nil {
				t.Fatal(err)
			}
			ctx.Accounts[actor] = account
		}
		programAccount, err := structure.NewAccount(1_000_000, nil, structure.DefaultBuiltinProgramIDs.NativeLoader, true, 0)
		if err != nil {
			t.Fatal(err)
		}
		ctx.Accounts[structure.DefaultBuiltinProgramIDs.Stake] = programAccount
		initial := supplyStakeTotal(ctx.Accounts)
		if initial.IsUint64() {
			t.Fatal("fixture must cover aggregate amounts beyond uint64")
		}
		registry, err := runtime.NewProgramRegistry(NewProgram(structure.DefaultBuiltinProgramIDs.Stake))
		if err != nil {
			t.Fatal(err)
		}
		for step := 0; step < 128; step++ {
			actor := actors[rng.Intn(len(actors))]
			epoch := uint64(1 + step/8)
			instruction := Instruction{Amount: MinimumStakeLamports, UnlockEpoch: epoch + 1}
			if actor == state.StakerAccount {
				instruction.Type = []InstructionType{InstructionStake, InstructionUnstake, InstructionWithdrawUnstaked}[rng.Intn(3)]
			} else {
				instruction.Type = []InstructionType{InstructionDelegate, InstructionUndelegate, InstructionWithdrawDelegation}[rng.Intn(3)]
			}
			if step%17 == 0 {
				instruction.Amount = ^uint64(0)
			}
			data, err := instruction.MarshalBinary()
			if err != nil {
				t.Fatal(err)
			}
			keys := []structure.PublicKey{actor, validator, structure.DefaultBuiltinProgramIDs.Stake}
			message := structure.ResolvedMessage{Header: structure.MessageHeader{NumRequiredSignatures: 1, NumReadonlyUnsignedAccounts: 1}, StaticAccountKeys: keys, AccountKeys: keys}
			compiled := structure.CompiledInstruction{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}, Data: data}
			before := make(map[structure.PublicKey]structure.Account, len(ctx.Accounts))
			for key, account := range ctx.Accounts {
				before[key] = account.Clone()
			}
			_, _, executeErr := runtime.ExecuteInstructionSandbox(0, compiled, message, ctx.Accounts, runtime.TransactionSimulationInput{
				CurrentEpoch: epoch, RentConfig: structure.DefaultRentConfig, BuiltinPrograms: structure.DefaultBuiltinProgramIDs,
				ComputeBudget: structure.ComputeBudgetLimits{MaxComputeUnits: 300_000},
			}, registry)
			if executeErr != nil && !reflect.DeepEqual(before, ctx.Accounts) {
				t.Fatalf("seed=%d step=%d: failed lifecycle operation leaked balances", seed, step)
			}
			if actual := supplyStakeTotal(ctx.Accounts); actual.Cmp(initial) != 0 {
				t.Fatalf("seed=%d step=%d: supply=%s want=%s", seed, step, actual, initial)
			}
			current, err := UnmarshalValidatorStateBinary(ctx.Accounts[validator].Data)
			if err != nil {
				t.Fatal(err)
			}
			principal, err := validatorTotalStake(current)
			if err != nil || principal > ctx.Accounts[validator].Lamports {
				t.Fatalf("seed=%d step=%d: unbacked bonded principal", seed, step)
			}
			if _, err := SelfActiveStake(current); err != nil {
				t.Fatal(err)
			}
			if _, err := SelfPendingStake(current); err != nil {
				t.Fatal(err)
			}
			if _, err := SelfUnlockingStake(current); err != nil {
				t.Fatal(err)
			}
		}
	}
}
