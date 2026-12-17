package posnode

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"time"

	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

const (
	minMempoolMaintenanceInterval = time.Second
	maxMempoolMaintenanceInterval = 5 * time.Second
)

// Recovery revalidates signed bytes against the current chain and bounded local
// admission policy. Invalid records are removed atomically after the read scan.
func (node *posNode) loadMempool() error {
	if node.db == nil {
		return nil
	}
	now := time.Now().UnixMilli()
	var cleanup []database.DBOperation
	scanned := 0
	limit := node.config.MempoolMaxTransactions*4 + 64
	if limit < 1024 {
		limit = 1024
	}
	if limit > 400064 {
		limit = 400064
	}
	var recoveryErr error
	err := node.db.IterateByPrefix(database.TableChain, mempoolKeyPrefix, func(key, value []byte) bool {
		scanned++
		if scanned > limit {
			recoveryErr = fmt.Errorf("pending recovery scan exceeds %d records", limit)
			return false
		}
		var record storedMempoolTransaction
		valid := func() error {
			if len(value) > 2<<20 {
				return fmt.Errorf("oversized pending record")
			}
			if err := json.Unmarshal(value, &record); err != nil {
				return err
			}
			wire, err := base64.StdEncoding.DecodeString(record.Transaction)
			if err != nil {
				return err
			}
			tx, err := structure.UnmarshalTransactionBinary(wire)
			if err != nil {
				return err
			}
			id, err := pendingRecordID(key, tx)
			if err != nil {
				return err
			}
			tx.SubmitTime = record.SubmitTime
			if record.SubmitTime <= 0 || record.SubmitTime > now || tx.IsExpiredWithTTL(now, node.config.MempoolTransactionTTLMillis) {
				return fmt.Errorf("expired or invalid local arrival time")
			}
			if err := tx.Validate(); err != nil {
				return err
			}
			if err := validateTransactionResourceDemand(tx, node.programBudgetResolver()); err != nil {
				return err
			}
			good, err := node.verifyTransactionSignatures(tx)
			if err != nil || !good {
				return fmt.Errorf("invalid pending signatures")
			}
			tx, _, err = applyEstimatedTransactionFee(tx, node.programBudgetResolver())
			if err != nil {
				return err
			}
			if committed, err := node.transactionAlreadyCommitted(id); err != nil {
				recoveryErr = fmt.Errorf("pending recovery committed-index unavailable: %w", err)
				return err
			} else if committed {
				return fmt.Errorf("already finalized")
			}
			if !node.transactionRecentBlockhashValidLocked(tx, node.transactionValidationSlot()) {
				return fmt.Errorf("stale pending blockhash")
			}
			_, err = node.pendingPool().Restore(tx)
			return err
		}()
		if recoveryErr != nil {
			return false
		}
		if valid != nil {
			cleanup = append(cleanup, database.NewDeleteOperation(database.TableChain, append([]byte(nil), key...)))
		}
		return true
	})
	if err != nil {
		return fmt.Errorf("pending recovery read: %w", err)
	}
	if recoveryErr != nil {
		return recoveryErr
	}
	if len(cleanup) > 0 {
		if err := node.db.DataTransaction(cleanup); err != nil {
			return fmt.Errorf("pending recovery cleanup: %w", err)
		}
	}
	return nil
}

func (node *posNode) mempoolMaintenanceLoop(ctx context.Context) {
	ticker := time.NewTicker(node.mempoolMaintenanceInterval())
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			node.pruneMempool(time.Now().UnixMilli(), node.mempoolCurrentSlot())
		}
	}
}
func (node *posNode) mempoolMaintenanceInterval() time.Duration {
	interval := time.Duration(node.config.SlotMillis) * time.Millisecond
	if interval < minMempoolMaintenanceInterval {
		return minMempoolMaintenanceInterval
	}
	if interval > maxMempoolMaintenanceInterval {
		return maxMempoolMaintenanceInterval
	}
	return interval
}
func (node *posNode) mempoolCurrentSlot() uint64 { return node.transactionValidationSlot() }
func (node *posNode) transactionValidationSlot() uint64 {
	if node.ledger == nil {
		return 0
	}
	return node.ledger.Head().Slot
}
func (node *posNode) transactionRecentBlockhashValidLocked(tx structure.Transaction, slot uint64) bool {
	// The durable ledger publishes before the post-commit mempool cleanup and
	// queue notification. A head hash is authenticated already; close that
	// publication gap without admitting unknown or speculative hashes.
	if node.ledger != nil {
		head := node.ledger.Head()
		if tx.RecentBlockhash == head.BlockHash && slot >= head.Slot && slot-head.Slot <= structure.MaxRecentBlockhashAgeSlots {
			return true
		}
	}
	return len(node.blockhashQueue.Entries) == 0 || node.blockhashQueue.IsRecent(tx.RecentBlockhash, slot)
}
func (node *posNode) transactionAlreadyCommitted(id string) (bool, error) {
	if node.ledger == nil || id == "" {
		return false, nil
	}
	return node.ledger.HasCommittedTransaction(id)
}

func (node *posNode) shouldPruneMempoolTransactionLocked(id string, tx structure.Transaction, now int64, slot uint64) (bool, string) {
	if tx.IsExpiredWithTTL(now, node.config.MempoolTransactionTTLMillis) {
		return true, "expired"
	}
	if !node.transactionRecentBlockhashValidLocked(tx, slot) {
		return true, "recent blockhash is not valid"
	}
	committed, err := node.transactionAlreadyCommitted(id)
	if err != nil {
		node.logger.Warn("pending committed-index read failed", "error", err)
		node.reportFailure(fmt.Errorf("pending committed-index unavailable: %w", err))
		return false, "unavailable"
	}
	return committed, "committed"
}
func (node *posNode) pruneMempool(now int64, slot uint64) int {
	node.mutex.Lock()
	defer node.mutex.Unlock()
	var ids []string
	drops := uint64(0)
	entries := node.pendingPool().MaintenanceSnapshot()
	allIDs := make([]string, len(entries))
	for i, e := range entries {
		allIDs[i] = e.ID
	}
	committed := make([]bool, len(entries))
	if node.ledger != nil {
		var err error
		committed, err = node.ledger.HasCommittedTransactions(allIDs)
		if err != nil {
			node.reportFailure(fmt.Errorf("pending committed-index unavailable: %w", err))
			return 0
		}
	}
	for i, entry := range entries {
		tx := structure.Transaction{SubmitTime: entry.SubmitTime, RecentBlockhash: entry.RecentBlockhash}
		expired := tx.IsExpiredWithTTL(now, node.config.MempoolTransactionTTLMillis)
		stale := !node.transactionRecentBlockhashValidLocked(tx, slot)
		remove := expired || stale || committed[i]
		if remove {
			ids = append(ids, entry.ID)
			if expired || stale {
				drops++
			}
		}
	}
	if err := node.removePendingLocked(ids); err != nil {
		return 0
	}
	node.metrics.transactionsDrop.Add(drops)
	return len(ids)
}
func (node *posNode) selectMempoolTransactionsLocked(now int64, slot uint64, exclusions ...map[string]struct{}) ([]structure.Transaction, []string) {
	var excluded map[string]struct{}
	if len(exclusions) > 0 {
		excluded = exclusions[0]
	}
	selected := make([]structure.Transaction, 0, node.pendingCount())
	var ids []string
	drops := uint64(0)
	for _, tx := range node.pendingPool().SnapshotExcluding(consensus.MaxProposalTransactions, excluded) {
		id, _ := tx.TxIDString()
		remove, reason := node.shouldPruneMempoolTransactionLocked(id, tx, now, slot)
		if reason == "unavailable" {
			return nil, nil
		}
		if remove {
			ids = append(ids, id)
			if reason == "recent blockhash is not valid" {
				drops++
			}
			continue
		}
		selected = append(selected, tx)
	}
	if err := node.removePendingLocked(ids); err != nil {
		return nil, nil
	}
	node.metrics.transactionsDrop.Add(drops)
	return selected, ids
}
func (node *posNode) clearTransactionTracking(id string) {
	node.mutex.Lock()
	defer node.mutex.Unlock()
	delete(node.rejectedTransactions, id)
	if _, ok := node.pendingPool().Get(id); !ok {
	}
}
func (node *posNode) removeCommittedMempoolTransactions(transactions []structure.Transaction) {
	ids := make([]string, 0, len(transactions))
	for _, tx := range transactions {
		if id, err := tx.TxIDString(); err == nil {
			ids = append(ids, id)
		}
	}
	node.mutex.Lock()
	defer node.mutex.Unlock()
	if err := node.removePendingLocked(ids); err != nil {
		node.logger.Error("pending committed cleanup failed", "error", err)
	}
}
