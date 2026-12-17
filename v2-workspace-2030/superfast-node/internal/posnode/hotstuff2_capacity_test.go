package posnode

import (
	"testing"

	"superfast-node/consensus"
	"superfast-node/internal/consensusapp"
	"superfast-node/p2p"
	"superfast-node/structure"
)

func TestHotStuff2FullNativeBlockFitsAuthenticatedTransport(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	tx := newRPCTransferTransaction(t, node, source, destination.PublicKey, 1)
	wire, err := tx.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	count := min(consensus.MaxProposalTransactions, min(consensusapp.MaxBlockBytes/len(wire), int(consensus.MaxBlockComputeUnits/3000)))
	proposal := consensus.BlockProposal{Header: consensus.BlockHeader{ConsensusProtocol: consensus.HotStuff2Protocol, ChainID: node.config.ChainID, Height: 1, Slot: 1}, Transactions: make([]structure.Transaction, count)}
	for i := range proposal.Transactions {
		proposal.Transactions[i] = tx
	}
	encoded, err := marshalHotStuff2Packet(hotStuff2Packet{Kind: "block", Native: &proposal})
	if err != nil {
		t.Fatal(err)
	}
	if len(encoded) > p2p.DefaultMaxMessageSize {
		t.Fatal("full block exceeds unchanged transport ceiling")
	}
	decoded, err := unmarshalHotStuff2Packet(encoded)
	if err != nil || decoded.Native == nil || len(decoded.Native.Transactions) != count {
		t.Fatalf("full block did not round trip: %v", err)
	}
	proposal.Transactions = make([]structure.Transaction, consensus.MaxProposalTransactions+1)
	if _, err = marshalHotStuff2Packet(hotStuff2Packet{Kind: "block", Native: &proposal}); err == nil {
		t.Fatal("excessive transaction count encoded")
	}
}
