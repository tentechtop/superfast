package posnode

import (
	"superfast-node/structure"
	"testing"
)

func seedPendingTransactions(t testing.TB, node *posNode, transactions ...structure.Transaction) {
	t.Helper()
	for _, tx := range transactions {
		if _, err := node.pendingPool().Restore(tx); err != nil {
			t.Fatal(err)
		}
	}
}
func agePendingTransaction(t *testing.T, node *posNode, arrival int64) {
	t.Helper()
	snapshot := node.pendingSnapshot()
	if len(snapshot) == 0 {
		t.Fatal("empty fixture pool")
	}
	tx := snapshot[0]
	id, _ := tx.TxIDString()
	if err := node.pendingPool().Remove([]string{id}); err != nil {
		t.Fatal(err)
	}
	tx.SubmitTime = arrival
	seedPendingTransactions(t, node, tx)
}
