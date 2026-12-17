package blockchain

import (
	"testing"
	"time"
)

func TestLedgerOperationalViewDoesNotWaitForUnpublishedWrite(t *testing.T) {
	ledger, err := NewLedgerFromGenesis(nil, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	before := ledger.Head()
	ledger.mutex.Lock()
	ledger.head.Height++ // simulate an unpublished in-progress writer
	result := make(chan Head, 1)
	go func() { _ = ledger.FinalityDepth(); _ = ledger.FinalitySuspended(); result <- ledger.Head() }()
	select {
	case got := <-result:
		if got != before {
			ledger.mutex.Unlock()
			t.Fatal("exposed unpublished head")
		}
	case <-time.After(time.Second):
		ledger.mutex.Unlock()
		t.Fatal("operational query blocked on commit lock")
	}
	ledger.head = before
	ledger.mutex.Unlock()
	ledger.SetFinalitySuspended(true)
	if !ledger.FinalitySuspended() {
		t.Fatal("suspension not published")
	}
	if err := ledger.EnableHotStuff2Finality(); err != nil {
		t.Fatal(err)
	}
	if ledger.FinalityDepth() != 0 {
		t.Fatal("HotStuff-2 depth not published")
	}
}
