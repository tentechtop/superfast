package posnode

import (
	"context"
	"encoding/json"
	"testing"

	"superfast-node/database"
	"superfast-node/rpc"
	"superfast-node/structure"
)

func TestNativeBatchSignedRPCIsDurableAndIdempotent(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	server := rpc.NewServer(rpc.ServerConfig{Logger: node.logger}, rpc.NewDefaultRouter(node))
	txs := []structure.Transaction{newRPCTransferTransaction(t, node, source, destination.PublicKey, 1000), newRPCTransferTransaction(t, node, source, destination.PublicKey, 1001)}
	wires := []string{encodeRPCTransaction(t, txs[0]), encodeRPCTransaction(t, txs[1])}
	response := postPosNodeJSONRPC(t, server, 1, rpc.MethodSendNativeTransferBatch, []any{wires})
	ids := decodePosNodeRPCResult[[]string](t, response)
	if len(ids) != 2 || node.pendingCount() != 2 {
		t.Fatal("batch did not publish both transfers", ids, node.pendingCount())
	}
	for i, id := range ids {
		want, _ := txs[i].TxIDString()
		if id != want {
			t.Fatal("batch signature mismatch")
		}
		// Use the same durable loader record format as process restoration.
		data, err := node.db.Get(database.TableChain, mempoolKey(id))
		if err != nil {
			t.Fatal("acknowledged batch has no durable record", err)
		}
		var stored storedMempoolTransaction
		if err = json.Unmarshal(data, &stored); err != nil || stored.Transaction != wires[i] {
			t.Fatal("durable record differs", err)
		}
	}
	if _, err := node.SendNativeTransferBatch(context.Background(), wires); err != nil || node.pendingCount() != 2 {
		t.Fatal("batch replay duplicated admission", err)
	}
	forged := txs[0].Clone()
	forged.Instructions[0].Data[4] ^= 1
	if _, err := node.SendNativeTransferBatch(context.Background(), []string{encodeRPCTransaction(t, forged)}); err == nil {
		t.Fatal("known signature authenticated a changed message")
	}
}

func TestNativeBatchRejectsWholeGroupBeforePublication(t *testing.T) {
	for _, mode := range []string{"bad signature", "overspend", "capacity", "mixed pending overspend"} {
		t.Run(mode, func(t *testing.T) {
			node, source, destination := newRPCIntegrationTestNode(t)
			count, amount := 2, uint64(600_000_000)
			if mode == "capacity" {
				count, amount = 11, 1000
			}
			if mode == "mixed pending overspend" {
				pending := newRPCTransferTransaction(t, node, source, destination.PublicKey, 1)
				pending.Instructions = append(pending.Instructions, pending.Instructions[0])
				var err error
				pending, err = pending.Sign(map[structure.PublicKey][]byte{source.PublicKey: source.PrivateKey})
				if err != nil {
					t.Fatal(err)
				}
				if err = node.addTransaction(pending); err != nil {
					t.Fatal(err)
				}
			}
			before := node.pendingCount()
			wires := make([]string, count)
			for i := range wires {
				tx := newRPCTransferTransaction(t, node, source, destination.PublicKey, amount+uint64(i))
				if mode == "bad signature" && i == 1 {
					tx.Signatures[0][0] ^= 1
				}
				wires[i] = encodeRPCTransaction(t, tx)
			}
			if _, err := node.SendNativeTransferBatch(context.Background(), wires); err == nil || node.pendingCount() != before {
				t.Fatal("invalid group partly admitted", err, node.pendingCount())
			}
		})
	}
}

func TestSingleSubmitRejectsTamperedKnownSignature(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	tx := newRPCTransferTransaction(t, node, source, destination.PublicKey, 1000)
	if _, err := node.SendTransaction(context.Background(), encodeRPCTransaction(t, tx)); err != nil {
		t.Fatal(err)
	}
	forged := tx.Clone()
	forged.Instructions[0].Data[4] ^= 1
	if _, err := node.SendTransaction(context.Background(), encodeRPCTransaction(t, forged)); err == nil {
		t.Fatal("tampered message returned success for a previously seen signature")
	}
}
