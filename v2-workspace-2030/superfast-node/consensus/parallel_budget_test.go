package consensus

import (
	"context"
	goruntime "runtime"
	"testing"
	"time"

	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

func TestDefaultExecutionWorkersRespectRuntimeCPUBudget(t *testing.T) {
	previous := goruntime.GOMAXPROCS(2)
	defer goruntime.GOMAXPROCS(previous)
	accounts := []structure.PublicKey{parallelTestPublicKey(21), parallelTestPublicKey(22), parallelTestPublicKey(23), parallelTestPublicKey(24)}
	transactions := make([]structure.Transaction, len(accounts))
	for index, key := range accounts {
		transactions[index] = parallelTestTransaction(byte(index+1), key)
	}
	executor := newParallelTestExecutor(10 * time.Millisecond)
	output, err := executeTransactionsParallel(context.Background(), parallelExecutionInput{
		ChainID: "budget-test", Slot: 1, Epoch: 1, Transactions: transactions, State: parallelTestState(accounts...),
		ProcessedTxIDs: map[string]struct{}{}, Executor: executor, MaxIncludedCount: MaxProposalTransactions,
		WorkerCount: 0, RejectFailed: true, MarkIncluded: false, FailureLabel: "parallel", ExecutionMode: runtimepkg.ExecutionModeFixedInstruction,
	})
	if err != nil {
		t.Fatal(err)
	}
	// Scheduling can serialize runnable workers; the contract is the upper
	// bound, not that the OS must run both at the same instant.
	if len(output.Transactions) != len(transactions) || executor.MaxActive() < 1 || executor.MaxActive() > 2 {
		t.Fatalf("runtime budget violated: completed=%d active=%d", len(output.Transactions), executor.MaxActive())
	}
}
