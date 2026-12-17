package blockchain

import (
	"superfast-node/programs/stake"
	"superfast-node/structure"
)

func NewWithdrawValidatorRewardsTransaction(owner structure.SuperfastKeyPair, validator structure.PublicKey, amount uint64, recent structure.Hash) (structure.Transaction, error) {
	instruction, err := stake.NewWithdrawValidatorRewardsInstruction(amount)
	if err != nil {
		return structure.Transaction{}, err
	}
	return newSignedStakeTransaction(owner, validator, instruction, recent)
}
