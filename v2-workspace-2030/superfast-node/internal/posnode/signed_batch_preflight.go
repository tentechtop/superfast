package posnode

import (
	"context"
	"fmt"

	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

func (node *posNode) preflightExecutor() runtimepkg.FixedExecutor {
	executor := node.executor
	executor.PreflightLogging = true
	return executor
}

// The pending prefix and incoming signed group share one head/history context
// and one owned state. No intermediate state is published, including on failure.
func (node *posNode) preflightSignedBatch(ctx context.Context, incoming []structure.Transaction) error {
	if ctx == nil {
		ctx = context.Background()
	}
	node.preflightPoints.mu.Lock()
	defer node.preflightPoints.mu.Unlock()
	if node.executor.Programs.IsEmpty() {
		return fmt.Errorf("posnode: signed batch requires an active execution backend")
	}
	node.mutex.Lock()
	pending, queue := node.pendingSnapshot(), node.blockhashQueue.Clone()
	node.mutex.Unlock()
	work := append(pending, incoming...)
	ids := make([]string, len(work))
	for i, tx := range work {
		var err error
		ids[i], err = tx.TxIDString()
		if err != nil {
			return err
		}
	}
	head, state, committed, err := node.ledger.ExecutionView(ids)
	if err != nil {
		return err
	}
	view, err := node.preparePreflightExecution(head, work)
	if err != nil {
		return err
	}
	processed := make(map[string]struct{}, len(work))
	keys, err := preflightWireKeys(pending)
	if err != nil {
		return err
	}
	start, cachedState, cachedProcessed := node.preflightPoints.resume(preflightCheckpointContext{
		ledger: node.ledger, view: view, queue: queue, programs: node.executor.Programs,
		policy: node.executor.ProgramExecutionPolicy.Fingerprint(), minimumUnbond: node.minimumUnbondSeconds(),
	}, keys)
	if start > 0 {
		state, processed = cachedState, cachedProcessed
	}
	index := make(map[structure.PublicKey]int, len(state.Accounts))
	for i, account := range state.Accounts {
		index[account.Address] = i
	}
	cacheable := true
	for i := start; i < len(work); i++ {
		tx := work[i]
		if err = ctx.Err(); err != nil {
			return err
		}
		if committed[i] {
			processed[ids[i]] = struct{}{}
			continue
		}
		result, executionErr := node.executePreparedPreflight(ctx, tx, view, state, queue, processed)
		if executionErr != nil || result.Execution.Status != structure.TransactionStatusConfirmed {
			if i < len(pending) {
				cacheable = false // failed/transient pending results are not memoized
				continue
			}
			if executionErr != nil {
				return executionErr
			}
			return fmt.Errorf("posnode: preflight transaction failed in signed batch member %d: %s", i-len(pending), transactionExecutionErrorMessage(result.Execution))
		}
		processed[ids[i]] = struct{}{}
		for _, write := range result.Execution.WrittenAccounts {
			copy := structure.AddressedAccount{Address: write.Address, Account: write.Account.Clone()}
			if at, exists := index[write.Address]; exists {
				state.Accounts[at] = copy
			} else {
				index[write.Address] = len(state.Accounts)
				state.Accounts = append(state.Accounts, copy)
			}
		}
		if i < len(pending) && cacheable {
			node.preflightPoints.save(i+1, state, processed)
		}
	}
	return nil
}
