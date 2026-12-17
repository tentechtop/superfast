package blockchain

import (
	"errors"
	"testing"
)

func TestGenesisRejectsValidatorFundingOverflow(t *testing.T) {
	genesis := testGenesis(t)
	genesis.InitialSupplyLamports = ^uint64(0)
	genesis.InitialValidators[0].StakeLamports = ^uint64(0) - 9_999_999
	if _, _, err := BuildGenesisState(genesis); !errors.Is(err, ErrInvalidGenesis) {
		t.Fatalf("overflowing stake plus reserve was accepted: %v", err)
	}
}
