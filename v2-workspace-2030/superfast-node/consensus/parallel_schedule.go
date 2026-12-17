package consensus

import (
	"fmt"
	"sort"

	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

type accountDependency struct{ write, read int }

// Build each declared dependency once. A deferred writer/read must remain a
// barrier for later transactions, even when it cannot run in the first batch.
func transactionDependencyLevels(transactions []structure.Transaction, serializeStake bool) ([][]scheduledTransaction, error) {
	accesses := make(map[structure.PublicKey]accountDependency)
	var levels [][]scheduledTransaction
	stakeLevel := 0
	for index, tx := range transactions {
		reads, writes, err := runtimepkg.TransactionLockAccounts(tx)
		if err != nil {
			return nil, fmt.Errorf("consensus: lock transaction %d: %w", index, err)
		}
		level := 1
		for key := range reads {
			level = max(level, accesses[key].write+1)
		}
		for key := range writes {
			previous := accesses[key]
			level = max(level, max(previous.write, previous.read)+1)
		}
		_, readsStake := reads[structure.DefaultBuiltinProgramIDs.Stake]
		_, writesStake := writes[structure.DefaultBuiltinProgramIDs.Stake]
		stake := serializeStake && (readsStake || writesStake)
		if stake {
			level = max(level, stakeLevel+1)
		}
		for key := range reads {
			previous := accesses[key]
			previous.read = max(previous.read, level)
			accesses[key] = previous
		}
		for key := range writes {
			accesses[key] = accountDependency{write: level}
		}
		if stake {
			stakeLevel = level
		}
		for len(levels) < level {
			levels = append(levels, nil)
		}
		levels[level-1] = append(levels[level-1], scheduledTransaction{OriginalIndex: index, Transaction: tx})
	}
	return levels, nil
}

// Independent execution may complete in another order; every receipt, fee and
// transaction must still refer to the original declared proposal position.
type executionOrder struct{ output *parallelExecutionOutput }

func (o executionOrder) Len() int { return len(o.output.Transactions) }
func (o executionOrder) Less(i, j int) bool {
	return o.output.originalIndices[i] < o.output.originalIndices[j]
}
func (o executionOrder) Swap(i, j int) {
	p := o.output
	p.originalIndices[i], p.originalIndices[j] = p.originalIndices[j], p.originalIndices[i]
	p.Transactions[i], p.Transactions[j] = p.Transactions[j], p.Transactions[i]
	p.Outcomes[i], p.Outcomes[j] = p.Outcomes[j], p.Outcomes[i]
	p.Receipts[i], p.Receipts[j] = p.Receipts[j], p.Receipts[i]
	p.FeeDetails[i], p.FeeDetails[j] = p.FeeDetails[j], p.FeeDetails[i]
}
func orderParallelOutput(output *parallelExecutionOutput) { sort.Sort(executionOrder{output}) }
