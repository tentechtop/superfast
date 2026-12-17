package posnode

import (
	"context"
	"superfast-node/p2p"
	"superfast-node/structure"
	"testing"
)

func TestNativeGossipIsBoundedAtomicAndVerifiesKnownSignatures(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	txs := []structure.Transaction{newRPCTransferTransaction(t, node, source, destination.PublicKey, 1000), newRPCTransferTransaction(t, node, source, destination.PublicKey, 1001)}
	message, err := encodeNativeGossip(txs, transactionRouteEnvelope{MaxHops: 2})
	if err != nil {
		t.Fatal(err)
	}
	decoded, _, err := decodeNativeGossip(message)
	if err != nil || len(decoded) != 2 {
		t.Fatal(err)
	}
	bad := decoded[1].Clone()
	bad.Signatures[0][0] ^= 1
	if _, err = node.admitNativeGossip(context.Background(), []structure.Transaction{decoded[0], bad}); err == nil || node.pendingCount() != 0 {
		t.Fatal("bad group partially admitted")
	}
	added, err := node.admitNativeGossip(context.Background(), decoded)
	if err != nil || len(added) != 2 || node.pendingCount() != 2 {
		t.Fatal("valid group not admitted", err)
	}
	added, err = node.admitNativeGossip(context.Background(), decoded)
	if err != nil || len(added) != 0 {
		t.Fatal("duplicate group reforwarded", err)
	}
	forged := decoded[0].Clone()
	forged.Message.Instructions[0].Data[4] ^= 1
	if _, err = node.admitNativeGossip(context.Background(), []structure.Transaction{forged}); err == nil {
		t.Fatal("known signature bypassed message verification")
	}
	trailing := message.Clone()
	trailing.Payload = append(trailing.Payload, 0)
	if _, _, err = decodeNativeGossip(trailing); err == nil {
		t.Fatal("trailing data accepted")
	}
	wrong := message.Clone()
	wrong.Type = p2p.ProtocolPoSTransactionV1
	if _, _, err = decodeNativeGossip(wrong); err == nil {
		t.Fatal("wrong protocol domain accepted")
	}
	if _, err = encodeNativeGossip(make([]structure.Transaction, 257), transactionRouteEnvelope{}); err == nil {
		t.Fatal("oversized group accepted")
	}
}
