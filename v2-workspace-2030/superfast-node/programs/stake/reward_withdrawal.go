package stake

import (
	"fmt"

	"superfast-node/runtime"
	"superfast-node/structure"
)

// AvailableValidatorRewards excludes every principal bucket, including all
// delegators and every pending/unbonding amount. Cumulative earned counters are
// historical statistics, never an authorization to mint or pay a second time.
func AvailableValidatorRewards(account structure.Account, rent structure.RentConfig) (uint64, error) {
	if account.Owner != structure.DefaultBuiltinProgramIDs.Stake || account.Executable {
		return 0, fmt.Errorf("stake: reward withdrawal requires a stake-owned account")
	}
	state, err := UnmarshalValidatorStateBinary(account.Data)
	if err != nil {
		return 0, err
	}
	principal, err := validatorTotalStake(state)
	if err != nil {
		return 0, err
	}
	minimum, err := account.MinimumBalance(rent)
	if err != nil {
		return 0, err
	}
	if principal > ^uint64(0)-minimum || account.Lamports < principal+minimum {
		return 0, fmt.Errorf("stake: validator principal or rent is not fully backed")
	}
	return account.Lamports - principal - minimum, nil
}

func NewWithdrawValidatorRewardsInstruction(amount uint64) (Instruction, error) {
	instruction := Instruction{Type: InstructionWithdrawValidatorRewards, Amount: amount}
	return instruction, instruction.Validate()
}

func executeWithdrawValidatorRewards(instruction Instruction, context runtime.InstructionContext) error {
	if err := instruction.Validate(); err != nil {
		return err
	}
	if len(context.Instruction.AccountIndexes) != 2 {
		return fmt.Errorf("stake: reward withdrawal requires only owner and validator")
	}
	for _, index := range context.Instruction.AccountIndexes {
		if int(index) >= len(context.Message.AccountKeys) || !runtime.IsWritableMessageAccount(int(index), context.Message) {
			return fmt.Errorf("stake: reward withdrawal accounts must be writable")
		}
	}
	owner, validator, _, account, err := loadWritableValidator(context)
	if err != nil {
		return err
	}
	available, err := AvailableValidatorRewards(account, context.RentConfig)
	if err != nil {
		return err
	}
	if instruction.Amount > available {
		return fmt.Errorf("stake: reward withdrawal exceeds available rewards; principal and rent are reserved")
	}
	// Only balances change. Account data and earned reward watermarks remain
	// byte-for-byte intact; replay cannot create a new withdrawable balance.
	return runtime.TransferLamports(validator, owner, instruction.Amount, context.Accounts, context.RentConfig)
}
