package posnode

import (
	"testing"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/structure"
)

func TestHotStuff2ProgramBudgetUsesTargetAccount(t *testing.T) {
	payer := mustStructureKeyPair("budget-review-payer")
	program := mustStructureKeyPair("budget-review-program").PublicKey
	data, err := (structure.EVMInstruction{Operation: structure.EVMOperationCall, GasLimit: 900_000}).MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	tx, err := blockchain.NewInvokeContractTransaction(payer, program, nil, data, nil, mustHash("budget-review-head"))
	if err != nil {
		t.Fatal(err)
	}
	evm := structure.NewProgramBudgetResolver([]structure.AddressedAccount{{Address: program, Account: structure.Account{Executable: true, Data: []byte("EVM1")}}})
	legacy := structure.NewProgramBudgetResolver([]structure.AddressedAccount{{Address: program, Account: structure.Account{Executable: true, Data: []byte("OVM1")}}})
	// 1.4M is the per-transaction ceiling, not the whole block. Producer and
	// verifier enforce the same bounded aggregate demand.
	want := int(consensus.MaxBlockComputeUnits / 900_000)
	transactions := make([]structure.Transaction, want+1)
	for i := range transactions {
		transactions[i] = tx.Clone()
	}
	if got := len(hotStuff2TransactionPrefix(transactions, evm)); got != want {
		t.Fatalf("declared EVM gas ignored or per-transaction limit used as block limit: prefix=%d want %d", got, want)
	}
	if got := len(hotStuff2TransactionPrefix([]structure.Transaction{tx, tx.Clone()}, legacy)); got != 2 {
		t.Fatalf("OVM calldata prefix changed legacy resource demand: prefix=%d", got)
	}
	evmFee, err := estimateTransactionFeeDetails(tx, evm)
	if err != nil {
		t.Fatal(err)
	}
	legacyFee, err := estimateTransactionFeeDetails(tx, legacy)
	if err != nil {
		t.Fatal(err)
	}
	if evmFee.TotalFee <= legacyFee.TotalFee {
		t.Fatal("declared EVM gas was omitted from node fees")
	}
	// Arbitrary legacy bytes must not be decoded as an EVM instruction.
	for index := range tx.Instructions {
		tx.Instructions[index].Data = []byte("SFEVM001\xff")
	}
	if err := validateTransactionResourceDemand(tx, legacy); err != nil {
		t.Fatalf("historical OVM calldata rejected: %v", err)
	}
	if err := validateTransactionResourceDemand(tx, evm); err == nil {
		t.Fatal("malformed EVM instruction admitted for an actual EVM program")
	}
}

func TestHotStuff2HistoricalRPCFeePreservesRecordedCharge(t *testing.T) {
	tx := newMempoolTransfer(t, "historical-fee-payer", "historical-fee-recipient", 1)
	tx.Fee = 777_777
	result := buildTransactionDetailResult("synthetic", tx, "block", "finalized", 1, 1, mustHash("fee-block"), "", true)
	if result.FeeLamports != tx.Fee {
		t.Fatalf("historical fee overwritten by current estimate: got %d want %d", result.FeeLamports, tx.Fee)
	}
}
