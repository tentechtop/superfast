package stake

import (
	"fmt"

	"superfast-node/runtime"
	"superfast-node/structure"
	"superfast-node/utils"
)

func validateStrictValidatorRegistration(instruction Instruction, target structure.PublicKey, context runtime.InstructionContext) error {
	if err := utils.ValidateBLSConsensusPublicKey(instruction.BLSPublicKey); err != nil {
		return fmt.Errorf("stake: %w", err)
	}
	conflicts := func(address structure.PublicKey, account structure.Account) bool {
		if address == target || account.Owner != context.BuiltinPrograms.Stake || len(account.Data) == 0 {
			return false
		}
		state, err := UnmarshalValidatorStateBinary(account.Data)
		return err == nil && state.ConsensusPublicKey == instruction.ConsensusPublicKey
	}
	// This is a read-only parent-state view, not extra writable instruction
	// accounts. Look at sandbox changes as well for two registrations in one tx.
	for _, entry := range context.ValidatorRegistrationAccounts {
		account := entry.Account
		if current, exists := context.Accounts[entry.Address]; exists {
			account = current
		}
		if conflicts(entry.Address, account) {
			return fmt.Errorf("stake: consensus identity is already registered")
		}
	}
	for address, account := range context.Accounts {
		if conflicts(address, account) {
			return fmt.Errorf("stake: consensus identity is already registered")
		}
	}
	return nil
}
