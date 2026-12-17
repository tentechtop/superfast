package consensusapp

import (
	"errors"
	"superfast-node/consensus"
	"superfast-node/structure"
	"testing"
)

func TestChildExcludesSelectedAncestorsAndVerifierRejectsTheirReplay(t *testing.T) {
	tx := func(n byte) structure.Transaction {
		return structure.Transaction{Signatures: []structure.Signature{{n}}}
	}
	first, second, forkOnly, old, fresh := tx(1), tx(2), tx(3), tx(4), tx(5)
	head := Head{Height: 10, FinalizedHeight: 10, BlockHash: mustHash("committed-head")}
	port := &testPorts{head: head, processed: func(ids []string) (map[string]struct{}, error) {
		result := map[string]struct{}{}
		oldID, _ := old.TxIDString()
		for _, id := range ids {
			if id == oldID {
				result[id] = struct{}{}
			}
		}
		return result, nil
	}}
	driver := &Service{ports: Ports{History: port}, candidates: map[structure.Hash]Candidate{}}
	add := func(label string, parent structure.Hash, height uint64, transaction structure.Transaction) structure.Hash {
		proposal := consensus.BlockProposal{Header: consensus.BlockHeader{ChainID: "synthetic-ancestor-regression", Height: height, ParentHash: parent, TxRoot: mustHash(label)}, Transactions: []structure.Transaction{transaction}}
		hash, err := proposal.Hash()
		if err != nil {
			t.Fatal(err)
		}
		driver.candidates[hash] = Candidate{Proposal: proposal}
		return hash
	}
	a := add("a", head.BlockHash, 11, first)
	child := add("child", a, 12, second)
	fork := add("fork", head.BlockHash, 11, forkOnly)
	offered := []structure.Transaction{first, second, forkOnly, old, fresh}
	processed, err := driver.processedForProposal(child, offered)
	if err != nil {
		t.Fatal(err)
	}
	selected, err := excludeProcessedTransactions(offered, processed)
	if err != nil {
		t.Fatal(err)
	}
	if len(selected) != 2 {
		t.Fatalf("child selected %d, expected unrelated-fork transaction and fresh transaction", len(selected))
	}
	want, _ := forkOnly.TxIDString()
	actual, _ := selected[0].TxIDString()
	if actual != want {
		t.Fatal("competing fork suppressed a valid transaction")
	}
	for _, replay := range []structure.Transaction{first, second, old} {
		if err = rejectProcessedTransactions([]structure.Transaction{replay}, processed); err == nil {
			t.Fatal("verifier accepted committed/ancestor replay")
		}
	}
	if err = rejectProcessedTransactions(selected, processed); err != nil {
		t.Fatal(err)
	}
	forkProcessed, err := driver.pendingBranchTransactions(fork)
	if err != nil {
		t.Fatal(err)
	}
	firstID, _ := first.TxIDString()
	if _, bad := forkProcessed[firstID]; bad {
		t.Fatal("branch cache contaminated competing fork")
	}
	port.processed = func([]string) (map[string]struct{}, error) { return nil, errors.New("synthetic index unavailable") }
	if _, err = driver.processedForProposal(child, offered); err == nil {
		t.Fatal("unavailable committed index became a negative result")
	}
}

func TestTransactionAncestryRejectsMissingOrMismatchedParent(t *testing.T) {
	port := &testPorts{head: Head{BlockHash: mustHash("head")}}
	driver := &Service{ports: Ports{History: port}, candidates: map[structure.Hash]Candidate{}}
	unknown := mustHash("missing")
	if _, err := driver.pendingBranchTransactions(unknown); err == nil {
		t.Fatal("missing parent accepted")
	}
	driver.candidates[unknown] = Candidate{Proposal: consensus.BlockProposal{Header: consensus.BlockHeader{ChainID: "wrong-hash", Height: 1, ParentHash: port.head.BlockHash}}}
	if _, err := driver.pendingBranchTransactions(unknown); err == nil {
		t.Fatal("unbound ancestor header accepted")
	}
}
