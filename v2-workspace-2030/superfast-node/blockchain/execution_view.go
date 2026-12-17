package blockchain

import "superfast-node/consensus"

// ExecutionView binds account state, chain context and replay membership to
// one committed ledger revision. Callers own the returned account copies.
func (ledger *Ledger) ExecutionView(ids []string) (Head, consensus.ChainState, []bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	committed, err := ledger.hasCommittedTransactionsLocked(ids)
	if err != nil {
		return Head{}, consensus.ChainState{}, nil, err
	}
	return ledger.head, cloneState(ledger.state), committed, nil
}
