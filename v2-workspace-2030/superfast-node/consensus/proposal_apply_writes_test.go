package consensus

import (
	"testing"

	"superfast-node/structure"
)

func TestChainStateApplyWritesSkipsMissingBuiltinProgramPlaceholder(t *testing.T) {
	state := ChainState{}
	nextState := state.applyWrites([]structure.AddressedAccount{
		{
			Address: structure.DefaultBuiltinProgramIDs.Token,
			Account: structure.Account{Owner: structure.DefaultBuiltinProgramIDs.NativeLoader},
		},
	})

	if len(nextState.Accounts) != 0 {
		t.Fatalf("accounts = %d, want no persisted builtin placeholder", len(nextState.Accounts))
	}
}
