package posnode

import (
	"context"
	"fmt"
	"log/slog"
	"superfast-node/blockchain"
	"superfast-node/structure"
	"time"
)

func (node *posNode) addTransaction(tx structure.Transaction) error {
	return node.addTransactionWithContext(context.Background(), tx)
}

// Admission verifies signed wire bytes before durable mempool publication.
func (node *posNode) addTransactionWithContext(ctx context.Context, tx structure.Transaction) error {
	started := time.Now()
	var wait time.Duration
	defer func() {
		if elapsed := time.Since(started); elapsed >= 250*time.Millisecond {
			id, _ := tx.TxIDString()
			node.logger.Warn("posnode slow transaction admission", slog.String("tx_id", id), slog.Duration("elapsed", elapsed), slog.Duration("node_lock_wait", wait))
		}
	}()
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := tx.Validate(); err != nil {
		return err
	}
	if err := validateTransactionResourceDemand(tx, node.programBudgetResolver()); err != nil {
		return node.dropAdmission(err)
	}
	valid, err := node.verifyTransactionSignatures(tx)
	if err != nil {
		return node.dropAdmission(err)
	}
	if !valid {
		return node.dropAdmission(fmt.Errorf("posnode: invalid transaction signature"))
	}
	tx, _, err = applyEstimatedTransactionFee(tx, node.programBudgetResolver())
	if err != nil {
		return node.dropAdmission(err)
	}
	id, err := tx.TxIDString()
	if err != nil {
		return err
	}
	if committed, err := node.transactionAlreadyCommitted(id); err != nil {
		return err
	} else if committed {
		node.clearTransactionTracking(id)
		return nil
	}
	if tx.SubmitTime == 0 {
		tx.SubmitTime = time.Now().UnixMilli()
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	lockStart := time.Now()
	node.mutex.Lock()
	wait = time.Since(lockStart)
	defer node.mutex.Unlock()
	duplicate, err := node.checkAdmissionLocked(id, tx)
	if err != nil {
		return node.dropAdmission(err)
	}
	if duplicate {
		return nil
	}
	// Recheck finalization before publishing the pending transaction.
	if committed, err := node.transactionAlreadyCommitted(id); err != nil {
		return err
	} else if committed {
		return nil
	}
	added, err := node.pendingPool().Add(tx)
	if err != nil {
		return node.dropAdmission(err)
	}
	if !added {
		return nil
	}
	delete(node.rejectedTransactions, id)
	node.metrics.transactionsIn.Add(1)
	node.logger.Info("pending transaction accepted", "tx_id", id, "fee", tx.Fee, "mempool_size", node.pendingCount())
	return nil
}
func (node *posNode) dropAdmission(err error) error { node.metrics.transactionsDrop.Add(1); return err }
func (node *posNode) checkAdmissionLocked(id string, tx structure.Transaction) (bool, error) {
	if node.pendingPool().Contains(id) {
		return true, nil
	}
	if node.pendingCount() >= node.config.MempoolMaxTransactions && node.config.MempoolMaxTransactions > 0 {
		return false, fmt.Errorf("posnode: mempool is full")
	}
	if tx.IsExpiredWithTTL(time.Now().UnixMilli(), node.config.MempoolTransactionTTLMillis) {
		return false, fmt.Errorf("posnode: transaction expired")
	}
	if !node.transactionRecentBlockhashValidLocked(tx, node.transactionValidationSlot()) {
		var head blockchain.Head
		if node.ledger != nil {
			head = node.ledger.Head()
		}
		return false, fmt.Errorf("posnode: recent blockhash is not valid (tx_id=%s recent_hash=%s local_height=%d local_slot=%d local_hash=%s queue_entries=%d)", id, tx.RecentBlockhash.String(), head.Height, head.Slot, head.BlockHash.String(), len(node.blockhashQueue.Entries))
	}
	return false, nil
}
