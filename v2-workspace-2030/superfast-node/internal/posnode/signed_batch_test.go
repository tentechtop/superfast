package posnode

import (
	"context"
	"testing"

	"superfast-node/database"
	"superfast-node/p2p"
	"superfast-node/rpc"
	"superfast-node/structure"
)

func nonFixedBatchTransaction(t *testing.T, node *posNode, source structure.SuperfastKeyPair, destination structure.PublicKey, amount uint64) structure.Transaction {
	t.Helper()
	tx := newRPCTransferTransaction(t, node, source, destination, amount)
	tx.Instructions = append(tx.Instructions, tx.Instructions[0])
	signed, err := tx.Sign(map[structure.PublicKey][]byte{source.PublicKey: source.PrivateKey})
	if err != nil {
		t.Fatal(err)
	}
	if structure.IsNativeTransferTransaction(signed) {
		t.Fatal("fixture is not a general signed transaction")
	}
	return signed
}

func TestSignedBatchAtomicRPCAndNonNativeGossip(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	txs := []structure.Transaction{nonFixedBatchTransaction(t, node, source, destination.PublicKey, 1000), newRPCTransferTransaction(t, node, source, destination.PublicKey, 1001)}
	wires := []string{encodeRPCTransaction(t, txs[0]), encodeRPCTransaction(t, txs[1])}
	if _, err := node.SendNativeTransferBatch(context.Background(), wires); err == nil {
		t.Fatal("native-only entry accepted general instructions")
	}
	server := rpc.NewServer(rpc.ServerConfig{Logger: node.logger}, rpc.NewDefaultRouter(node))
	response := postPosNodeJSONRPC(t, server, 1, rpc.MethodSendTransactionBatch, []any{wires})
	ids := decodePosNodeRPCResult[[]string](t, response)
	if len(ids) != 2 || node.pendingCount() != 2 {
		t.Fatal("general signed batch not admitted", ids)
	}
	for _, id := range ids {
		if value, err := node.db.Get(database.TableChain, mempoolKey(id)); err != nil || len(value) == 0 {
			t.Fatal("ACK without durable pending record", err)
		}
	}
	if _, err := node.SendTransactionBatch(context.Background(), wires); err != nil || node.pendingCount() != 2 {
		t.Fatal("batch retry not idempotent", err)
	}
	forged := txs[0].Clone()
	forged.Instructions[0].Data[4] ^= 1
	if _, err := node.SendTransactionBatch(context.Background(), []string{encodeRPCTransaction(t, forged)}); err == nil {
		t.Fatal("known ID bypassed general batch signature")
	}
	message, err := encodeBatchGossip(txs, transactionRouteEnvelope{MaxHops: 2}, false)
	if err != nil {
		t.Fatal(err)
	}
	if message.Type != p2p.ProtocolPoSSignedTransactionBatchV1 {
		t.Fatal("wrong gossip domain")
	}
	decoded, _, err := decodeBatchGossip(message, false)
	if err != nil || len(decoded) != 2 {
		t.Fatal("general batch did not round trip", err)
	}
	if _, _, err = decodeNativeGossip(message); err == nil {
		t.Fatal("general batch decoded in native domain")
	}
	message.Payload = append(message.Payload, 0)
	if _, _, err = decodeBatchGossip(message, false); err == nil {
		t.Fatal("trailing gossip bytes accepted")
	}
}

func TestSignedBatchRejectsEntireInvalidGroupAndDoesNotPublishPreflight(t *testing.T) {
	for _, mode := range []string{"bad signature", "overspend", "pending overspend", "capacity", "cancel"} {
		t.Run(mode, func(t *testing.T) {
			node, source, destination := newRPCIntegrationTestNode(t)
			good := nonFixedBatchTransaction(t, node, source, destination.PublicKey, 1000)
			second := newRPCTransferTransaction(t, node, source, destination.PublicKey, 1001)
			if mode == "bad signature" {
				second.Signatures[0][0] ^= 1
			}
			if mode == "overspend" {
				second = newRPCTransferTransaction(t, node, source, destination.PublicKey, 999_998_000)
			}
			if mode == "pending overspend" {
				// Keep the pending payer rent-exempt so its valid debit must be
				// applied; an invalid pending transaction is deliberately skipped.
				pending := newRPCTransferTransaction(t, node, source, destination.PublicKey, 900_000_000)
				if err := node.addTransaction(pending); err != nil {
					t.Fatal(err)
				}
				second = newRPCTransferTransaction(t, node, source, destination.PublicKey, 100_000_000)
			}
			wires := []string{encodeRPCTransaction(t, good), encodeRPCTransaction(t, second)}
			if mode == "capacity" {
				for i := 0; i < 9; i++ {
					wires = append(wires, encodeRPCTransaction(t, newRPCTransferTransaction(t, node, source, destination.PublicKey, uint64(2000+i))))
				}
			}
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			if mode == "cancel" {
				cancel()
			}
			before := node.pendingCount()
			root := node.ledger.Head().StateRoot
			if _, err := node.SendTransactionBatch(ctx, wires); err == nil || node.pendingCount() != before {
				t.Fatal("invalid group partly admitted", err)
			}
			state := node.ledger.State()
			if actual, err := state.RootHash(); err != nil || actual != root {
				t.Fatal("preflight changed ledger state", err)
			}
		})
	}
}

func TestSignedBatchGossipRejectsBadMemberBeforeDurableAdmission(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	first := nonFixedBatchTransaction(t, node, source, destination.PublicKey, 1000)
	second := newRPCTransferTransaction(t, node, source, destination.PublicKey, 1001)
	bad := second.Clone()
	bad.Signatures[0][0] ^= 1
	if _, err := node.admitBatchGossip(context.Background(), []structure.Transaction{first, bad}, false); err == nil || node.pendingCount() != 0 {
		t.Fatal("bad gossip partly admitted")
	}
	if added, err := node.admitBatchGossip(context.Background(), []structure.Transaction{first, second}, false); err != nil || len(added) != 2 {
		t.Fatal("valid general gossip rejected", err)
	}
	if added, err := node.admitBatchGossip(context.Background(), []structure.Transaction{first, second}, false); err != nil || len(added) != 0 {
		t.Fatal("replay forwarded again", err)
	}
}
