package blockchain

import (
	"errors"
	"testing"
)

func TestExecutionViewOwnsStateAndBindsCommittedRevision(t *testing.T) {
	ledger, err := NewLedgerFromGenesis(nil, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	head, state, committed, err := ledger.ExecutionView([]string{"unseen"})
	if err != nil || head != ledger.Head() || len(committed) != 1 || committed[0] {
		t.Fatal("inconsistent initial execution view", err)
	}
	state.Accounts[0].Account.Lamports = 0
	if actual, _ := ledger.State().RootHash(); actual != head.StateRoot {
		t.Fatal("caller mutated ledger through execution view")
	}
	ledger.committedTransactions["seen"] = head.BlockHash
	_, _, committed, err = ledger.ExecutionView([]string{"seen", "unseen"})
	if err != nil || !committed[0] || committed[1] {
		t.Fatal("committed membership changed within view", err)
	}
	ledger.closed = true
	if _, _, _, err = ledger.ExecutionView(nil); !errors.Is(err, ErrLedgerClosed) {
		t.Fatal("closed view returned negative membership", err)
	}
}
