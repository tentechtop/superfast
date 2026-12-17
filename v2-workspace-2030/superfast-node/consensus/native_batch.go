package consensus

import (
	"context"
	"fmt"

	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

type NativeTransferBatchInput struct {
	ChainID        string
	Slot, Epoch    uint64
	State          ChainState
	Transactions   []structure.Transaction
	BlockhashQueue structure.BlockhashQueue
	ProcessedTxIDs map[string]struct{}
	RejectFailed   bool
}
type NativeTransferBatchResult struct {
	State        ChainState
	Transactions []structure.Transaction
}

// ExecuteNativeTransferBatch is preflight only. It shares the production
// dependency scheduler, signature/fee/rent sandbox and existing block budgets;
// it does not journal, sign a proposal, publish accounts or acknowledge a pool.
func ExecuteNativeTransferBatch(ctx context.Context, executor runtimepkg.TransactionExecutor, input NativeTransferBatchInput) (NativeTransferBatchResult, error) {
	if len(input.Transactions) > MaxProposalTransactions {
		return NativeTransferBatchResult{}, fmt.Errorf("consensus: native preflight batch exceeds %d", MaxProposalTransactions)
	}
	for _, tx := range input.Transactions {
		if !structure.IsNativeTransferTransaction(tx) {
			return NativeTransferBatchResult{}, fmt.Errorf("consensus: native preflight only accepts fixed transfers")
		}
	}
	output, err := executeTransactionsParallel(ctx, parallelExecutionInput{ChainID: input.ChainID, Slot: input.Slot, Epoch: input.Epoch, State: input.State, Transactions: input.Transactions, BlockhashQueue: input.BlockhashQueue, ProcessedTxIDs: input.ProcessedTxIDs, Executor: executor, MaxIncludedCount: len(input.Transactions), RejectFailed: input.RejectFailed, FailureLabel: "native batch preflight", ExecutionMode: runtimepkg.ExecutionModeFixedInstruction})
	return NativeTransferBatchResult{State: output.State, Transactions: output.Transactions}, err
}
