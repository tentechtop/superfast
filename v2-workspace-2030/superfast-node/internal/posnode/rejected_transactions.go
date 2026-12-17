package posnode

import (
	"time"

	"superfast-node/consensus"
	"superfast-node/rpc"
	"superfast-node/structure"
)

const (
	rejectedTransactionStatusTTLMillis = int64(5 * 60 * 1000)
	maxRejectedTransactionStatuses     = 4096
)

type rejectedTransactionStatus struct {
	Detail              rpc.TransactionDetailResult
	RecordedAtUnixMilli int64
}

func (node *posNode) removeRejectedMempoolTransactions(rejected []consensus.RejectedTransaction, slot uint64) {
	node.mutex.Lock()
	defer node.mutex.Unlock()
	ids := make([]string, 0, len(rejected))
	records := make(map[string]rejectedTransactionStatus)
	now := time.Now().UnixMilli()
	for _, r := range rejected {
		if r.TransactionID == "" {
			continue
		}
		if _, ok := node.pendingPool().Get(r.TransactionID); !ok {
			continue
		}
		if _, ok := records[r.TransactionID]; ok {
			continue
		}
		ids = append(ids, r.TransactionID)
		records[r.TransactionID] = rejectedTransactionStatus{Detail: buildRejectedTransactionDetail(r, slot), RecordedAtUnixMilli: now}
	}
	if err := node.removePendingLocked(ids); err != nil {
		node.logger.Error("pending rejection cleanup failed", "error", err)
		return
	}
	if node.rejectedTransactions == nil {
		node.rejectedTransactions = make(map[string]rejectedTransactionStatus)
	}
	for id, record := range records {
		node.rejectedTransactions[id] = record
	}
	node.pruneRejectedTransactionsLocked(now)
	node.metrics.transactionsDrop.Add(uint64(len(ids)))
}

func (node *posNode) lookupRejectedTransaction(signature string) (rpc.TransactionDetailResult, bool) {
	node.mutex.Lock()
	defer node.mutex.Unlock()
	if len(node.rejectedTransactions) == 0 {
		return rpc.TransactionDetailResult{}, false
	}
	nowMillis := time.Now().UnixMilli()
	status, found := node.rejectedTransactions[signature]
	if !found {
		node.pruneRejectedTransactionsLocked(nowMillis)
		return rpc.TransactionDetailResult{}, false
	}
	if rejectedTransactionExpired(status, nowMillis) {
		delete(node.rejectedTransactions, signature)
		return rpc.TransactionDetailResult{}, false
	}
	return status.Detail, true
}

func buildRejectedTransactionDetail(rejectedTransaction consensus.RejectedTransaction, slot uint64) rpc.TransactionDetailResult {
	detail := buildTransactionDetailResult(
		rejectedTransaction.TransactionID,
		rejectedTransaction.Transaction,
		"rejected",
		"failed",
		0,
		slot,
		structure.Hash{},
		"",
		false,
	)
	detail.Error = rejectedTransaction.Error
	return detail
}

func (node *posNode) pruneRejectedTransactionsLocked(nowMillis int64) {
	for transactionID, status := range node.rejectedTransactions {
		if rejectedTransactionExpired(status, nowMillis) {
			delete(node.rejectedTransactions, transactionID)
		}
	}
	for len(node.rejectedTransactions) > maxRejectedTransactionStatuses {
		for transactionID := range node.rejectedTransactions {
			delete(node.rejectedTransactions, transactionID)
			break
		}
	}
}

func rejectedTransactionExpired(status rejectedTransactionStatus, nowMillis int64) bool {
	if status.RecordedAtUnixMilli <= 0 {
		return true
	}
	return nowMillis-status.RecordedAtUnixMilli > rejectedTransactionStatusTTLMillis
}
