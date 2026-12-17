package posnode

import (
	"testing"

	"superfast-node/structure"
)

func TestOnlyFixedTransfersCanOmitEVMHistory(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	tx := newRPCTransferTransaction(t, node, source, destination.PublicKey, 1)
	if requiresEVMBlockHashes(nil) || requiresEVMBlockHashes([]structure.Transaction{tx}) {
		t.Fatal("fixed transfer unnecessarily requires EVM historical blocks")
	}
	for _, kind := range []string{"other program", "malformed data", "mixed instructions", "empty instructions"} {
		changed := tx.Clone()
		switch kind {
		case "other program":
			changed.Accounts[2].PublicKey = mustStructureKeyPair("synthetic-evm-context-program").PublicKey
		case "malformed data":
			changed.Instructions[0].Data[0] = 255
		case "mixed instructions":
			changed.Instructions = append(changed.Instructions, changed.Instructions[0])
		case "empty instructions":
			changed.Instructions = nil
		}
		if !requiresEVMBlockHashes([]structure.Transaction{tx, changed}) {
			t.Fatal("non-transfer execution lost EVM context", kind)
		}
	}
}
