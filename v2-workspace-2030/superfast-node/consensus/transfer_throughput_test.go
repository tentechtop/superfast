package consensus

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"log/slog"
	"testing"

	"superfast-node/programs/system"
	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

func throughputKey(t testing.TB, index int) structure.SuperfastKeyPair {
	t.Helper()
	seed := sha256.Sum256([]byte(fmt.Sprintf("synthetic-native-throughput-only-%d", index)))
	key, err := structure.KeyPairFromSeed(seed[:])
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func throughputTransfer(t testing.TB, from structure.SuperfastKeyPair, to structure.PublicKey, amount uint64, hash structure.Hash) structure.Transaction {
	t.Helper()
	instruction, err := structure.NewTransferInstruction(structure.TransferParams{Lamports: amount})
	if err != nil {
		t.Fatal(err)
	}
	data, err := instruction.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	tx := structure.Transaction{RecentBlockhash: hash, Accounts: []structure.AccountMeta{
		{PublicKey: from.PublicKey, IsSigner: true, IsWritable: true},
		{PublicKey: to, IsWritable: true},
		{PublicKey: structure.DefaultBuiltinProgramIDs.System},
	}, Instructions: []structure.CompiledInstruction{{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}, Data: data}}}
	tx, err = tx.Sign(map[structure.PublicKey][]byte{from.PublicKey: from.PrivateKey})
	if err != nil {
		t.Fatal(err)
	}
	return tx
}

func throughputInput(t testing.TB, count, stateSize int, sharedPayer bool) parallelExecutionInput {
	t.Helper()
	executor, err := runtimepkg.NewFixedExecutor(system.NewProgram(structure.DefaultBuiltinProgramIDs.System))
	if err != nil {
		t.Fatal(err)
	}
	executor.Logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	hash := structure.Hash(sha256.Sum256([]byte("synthetic-native-throughput-blockhash")))
	queue := structure.NewBlockhashQueue(150)
	if err := queue.Add(structure.RecentBlockhashEntry{Blockhash: hash, Slot: 10, FeeCalculator: structure.DefaultFeeCalculator(), TimestampUnix: 1_800_000_000}); err != nil {
		t.Fatal(err)
	}
	keys := make([]structure.SuperfastKeyPair, stateSize)
	state := ChainState{Accounts: make([]structure.AddressedAccount, stateSize)}
	for i := range keys {
		keys[i] = throughputKey(t, i)
		state.Accounts[i] = structure.AddressedAccount{Address: keys[i].PublicKey, Account: structure.Account{Lamports: 100_000_000, Owner: structure.DefaultBuiltinProgramIDs.System}}
	}
	txs := make([]structure.Transaction, count)
	for i := range txs {
		from := i * 2
		if sharedPayer {
			from = 0
		}
		txs[i] = throughputTransfer(t, keys[from], keys[i*2+1].PublicKey, 1, hash)
	}
	return parallelExecutionInput{ChainID: "synthetic-native-throughput", Slot: 10, Transactions: txs, State: state, BlockhashQueue: queue,
		ProcessedTxIDs: map[string]struct{}{}, Executor: executor, MaxIncludedCount: count, WorkerCount: 8,
		RejectFailed: true, FailureLabel: "native-throughput", ExecutionMode: runtimepkg.ExecutionModeFixedInstruction}
}

func TestParallelTransferDependencyMustNotOvertakeDeferredTransaction(t *testing.T) {
	input := throughputInput(t, 1, 4, false)
	keys := []structure.SuperfastKeyPair{throughputKey(t, 0), throughputKey(t, 1), throughputKey(t, 2), throughputKey(t, 3)}
	rent, err := structure.MinimumBalanceForRentExemption(0)
	if err != nil {
		t.Fatal(err)
	}
	input.State.Accounts[2].Account.Lamports = rent
	hash := input.Transactions[0].RecentBlockhash
	input.Transactions = []structure.Transaction{
		throughputTransfer(t, keys[0], keys[1].PublicKey, 10_000, hash),
		throughputTransfer(t, keys[1], keys[2].PublicKey, 10_000, hash),
		throughputTransfer(t, keys[2], keys[3].PublicKey, 1, hash),
	}
	input.MaxIncludedCount = 3
	output, err := executeTransactionsParallel(context.Background(), input)
	if err != nil {
		t.Fatalf("valid ordered funding chain was reordered: %v", err)
	}
	if len(output.Transactions) != 3 {
		t.Fatalf("got %d transactions, want 3", len(output.Transactions))
	}
	for i, tx := range output.Transactions {
		got, _ := tx.TxIDString()
		want, _ := input.Transactions[i].TxIDString()
		if got != want {
			t.Fatalf("receipt/transaction order changed at %d", i)
		}
	}
}

func TestParallelTransferReceiptOrderMatchesDeclaredOrder(t *testing.T) {
	input := throughputInput(t, 3, 8, false)
	input.StrictValidatorRegistration = true
	hash := input.Transactions[0].RecentBlockhash
	input.Transactions[1] = throughputTransfer(t, throughputKey(t, 0), throughputKey(t, 3).PublicKey, 2, hash)
	output, err := executeTransactionsParallel(context.Background(), input)
	if err != nil {
		t.Fatal(err)
	}
	for i, tx := range output.Transactions {
		got, _ := tx.TxIDString()
		want, _ := input.Transactions[i].TxIDString()
		if got != want {
			t.Fatalf("transaction/receipt at index %d belongs to a different declared transaction", i)
		}
		if output.Outcomes[i].Receipt == nil || output.Outcomes[i].Receipt.TransactionID != want {
			t.Fatalf("canonical receipt at index %d does not bind its declared transaction", i)
		}
	}
}

func TestParallelTransfersMatchSequentialRuntimeAndPreserveSnapshots(t *testing.T) {
	input := throughputInput(t, 1, 64, false)
	input.StrictValidatorRegistration = true
	input.State.Accounts[63].Account.Data = []byte{1, 2, 3}
	hash := input.Transactions[0].RecentBlockhash
	input.Transactions = nil
	for i := 0; i < 128; i++ {
		from, to := i%32, (i*7+1)%32
		if from == to {
			to = (to + 1) % 32
		}
		input.Transactions = append(input.Transactions, throughputTransfer(t, throughputKey(t, from), throughputKey(t, to).PublicKey, uint64(i+1), hash))
	}
	input.MaxIncludedCount = len(input.Transactions)
	reference := input.State.clone()
	processed := map[string]struct{}{}
	for i, tx := range input.Transactions {
		result, err := input.Executor.ExecuteTransaction(context.Background(), runtimepkg.TransactionRequest{
			ChainID: input.ChainID, Slot: input.Slot, Mode: input.ExecutionMode,
			Simulation: runtimepkg.TransactionSimulationInput{StrictValidatorRegistration: true, Transaction: tx, Accounts: reference.Accounts, BlockhashQueue: input.BlockhashQueue, CurrentSlot: input.Slot, ProcessedTxIDs: processed},
		})
		if err != nil || result.Execution.Status != structure.TransactionStatusConfirmed {
			t.Fatalf("sequential transaction %d: %v %v", i, err, result.Execution.Error)
		}
		id, _ := tx.TxIDString()
		processed[id] = struct{}{}
		reference = reference.applyWrites(result.Execution.WrittenAccounts)
	}
	output, err := executeTransactionsParallel(context.Background(), input)
	if err != nil {
		t.Fatal(err)
	}
	got, err := output.State.RootHash()
	if err != nil {
		t.Fatal(err)
	}
	want, err := reference.RootHash()
	if err != nil {
		t.Fatal(err)
	}
	if got != want {
		t.Fatal("parallel execution differs from ordered full-state runtime")
	}
	for i, tx := range input.Transactions {
		id, _ := tx.TxIDString()
		if output.Outcomes[i].Receipt.TransactionID != id {
			t.Fatalf("receipt identity differs at %d", i)
		}
	}
	output.State.Accounts[63].Account.Data[0] = 99
	if input.State.Accounts[63].Account.Data[0] != 1 {
		t.Fatal("output mutated the parent snapshot")
	}
}

// Real Ed25519 verification, fee/rent checks, runtime sandbox and receipt hashes.
// No network or fsync: this measures execution cost, never finalized chain TPS.
func BenchmarkNativeTransferExecution(b *testing.B) {
	for _, count := range []int{64, 1000} {
		for _, shared := range []bool{false, true} {
			b.Run(fmt.Sprintf("transactions_%d/shared_payer_%t", count, shared), func(b *testing.B) {
				input := throughputInput(b, count, 4096, shared)
				b.ReportAllocs()
				b.ResetTimer()
				for i := 0; i < b.N; i++ {
					output, err := executeTransactionsParallel(context.Background(), input)
					if err != nil || len(output.Transactions) != count {
						b.Fatalf("execution count: %d, error: %v", len(output.Transactions), err)
					}
				}
				b.ReportMetric(float64(count)*float64(b.N)/b.Elapsed().Seconds(), "execution_tx/s")
			})
		}
	}
}
