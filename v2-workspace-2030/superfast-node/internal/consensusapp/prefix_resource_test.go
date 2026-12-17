package consensusapp

import (
	"testing"

	"superfast-node/consensus"
	"superfast-node/structure"
)

func TestTransactionPrefixUsesBlockBudgetAndConsensusCount(t *testing.T) {
	instruction, err := structure.NewTransferInstruction(structure.TransferParams{Lamports: 1})
	if err != nil {
		t.Fatal(err)
	}
	data, err := instruction.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	tx := structure.Transaction{Signatures: []structure.Signature{{1}}, RecentBlockhash: structure.Hash{1}, Accounts: []structure.AccountMeta{
		{PublicKey: structure.PublicKey{1}, IsSigner: true, IsWritable: true}, {PublicKey: structure.PublicKey{2}, IsWritable: true}, {PublicKey: structure.DefaultBuiltinProgramIDs.System},
	}, Instructions: []structure.CompiledInstruction{{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}, Data: data}}}
	transactions := make([]structure.Transaction, 1000)
	for i := range transactions {
		transactions[i] = tx
	}
	if selected := TransactionPrefix(transactions); len(selected) != 1000 {
		t.Fatalf("selected %d transfers, want 1000 within the existing block compute budget", len(selected))
	}
	if MaxTransactionsPerBlock != consensus.MaxProposalTransactions {
		t.Fatal("application uses a separate transaction ceiling")
	}
	large := make([]structure.Transaction, consensus.MaxProposalTransactions+1)
	for i := range large {
		large[i] = tx
	}
	demand, _, err := structure.EstimateTransactionResourceDemandForAdmission(tx, structure.DefaultBuiltinProgramIDs, nil)
	if err != nil {
		t.Fatal(err)
	}
	wire, err := tx.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	want := min(consensus.MaxProposalTransactions, min(int(consensus.MaxBlockComputeUnits/demand), MaxBlockBytes/len(wire)))
	if got := len(TransactionPrefix(large)); got != want {
		t.Fatalf("large transfer prefix=%d, want %d within all existing resource bounds", got, want)
	}
}
