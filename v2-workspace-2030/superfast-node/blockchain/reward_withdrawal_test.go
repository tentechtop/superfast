package blockchain

import (
	"testing"

	"superfast-node/programs/stake"
	"superfast-node/structure"
)

func TestRewardWithdrawalTransactionAuthorityAndExactWire(t *testing.T) {
	owner, validator := testDeployKeyPair(t, 111), testDeployKeyPair(t, 112)
	const amount = uint64(9_007_199_254_740_993)
	tx, err := NewWithdrawValidatorRewardsTransaction(owner, validator.PublicKey, amount, testDeployHash(31))
	if err != nil {
		t.Fatal(err)
	}
	wire, err := tx.MarshalBinary()
	if err != nil || len(wire) != 265 {
		t.Fatalf("withdrawal wire length=%d: %v", len(wire), err)
	}
	decoded, err := structure.UnmarshalTransactionBinary(wire)
	if err != nil {
		t.Fatal(err)
	}
	valid, err := decoded.HasValidSignatures()
	if err != nil || !valid {
		t.Fatalf("owner signature: %v", err)
	}
	message, err := decoded.SuperfastMessage()
	if err != nil || len(message.Instructions) != 1 || len(message.AccountKeys) != 3 || message.AccountKeys[0] != owner.PublicKey || message.AccountKeys[1] != validator.PublicKey || message.AccountKeys[2] != structure.DefaultBuiltinProgramIDs.Stake {
		t.Fatal("unexpected reward instruction authority or accounts", err)
	}
	instruction, err := stake.UnmarshalInstructionBinary(message.Instructions[0].Data)
	if err != nil || instruction.Type != stake.InstructionWithdrawValidatorRewards || instruction.Amount != amount {
		t.Fatal("amount lost precision", err)
	}
	wire[len(wire)-20] ^= 1
	tampered, err := structure.UnmarshalTransactionBinary(wire)
	if err == nil {
		if valid, _ := tampered.HasValidSignatures(); valid {
			t.Fatal("changed withdrawal amount retained signature authority")
		}
	}
	if _, err := NewWithdrawValidatorRewardsTransaction(owner, validator.PublicKey, 0, testDeployHash(31)); err == nil {
		t.Fatal("zero withdrawal accepted")
	}
}
