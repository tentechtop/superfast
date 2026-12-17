package posnode

import (
	"context"
	"encoding/base64"
	"fmt"
	"sync"
	"time"

	"superfast-node/consensus"
	"superfast-node/rpc"
	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

func (node *posNode) SendNativeTransferBatch(ctx context.Context, encoded []string) ([]string, error) {
	return node.sendSignedBatch(ctx, encoded, true)
}
func (node *posNode) SendTransactionBatch(ctx context.Context, encoded []string) ([]string, error) {
	return node.sendSignedBatch(ctx, encoded, false)
}
func (node *posNode) sendSignedBatch(ctx context.Context, encoded []string, nativeOnly bool) ([]string, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if len(encoded) < 1 || len(encoded) > rpc.MaxNativeTransferBatchSize {
		return nil, fmt.Errorf("posnode: native batch requires 1..256 signed transfers")
	}
	txs := make([]structure.Transaction, len(encoded))
	ids := make([]string, len(encoded))
	total := 0
	maxText := 2000
	if !nativeOnly {
		maxText = ((rpc.MaxSignedTransactionWireBytes + 2) / 3) * 4
	}
	resolver := node.programBudgetResolver()
	for i, text := range encoded {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		total += len(text)
		if len(text) == 0 || len(text) > maxText || total > 700000 {
			return nil, fmt.Errorf("posnode: native batch wire bounds exceeded")
		}
		wire, err := base64.StdEncoding.DecodeString(text)
		if err != nil {
			return nil, fmt.Errorf("posnode: native batch %d encoding: %w", i, err)
		}
		if len(wire) > rpc.MaxSignedTransactionWireBytes {
			return nil, fmt.Errorf("posnode: signed batch wire too large")
		}
		tx, err := structure.UnmarshalTransactionBinary(wire)
		if err != nil || nativeOnly && !structure.IsNativeTransferTransaction(tx) {
			return nil, fmt.Errorf("posnode: native batch %d is not a fixed signed transfer", i)
		}
		if err = tx.Validate(); err != nil {
			return nil, err
		}
		if err = validateTransactionResourceDemand(tx, resolver); err != nil {
			return nil, err
		}
		txs[i] = tx
		ids[i], err = tx.TxIDString()
		if err != nil {
			return nil, err
		}
	}
	// Verify before duplicate lookup; a reused first signature is not sufficient
	// to authenticate a changed message, even when that ID is already known.
	jobs := make(chan int)
	verifyErrors := make([]error, len(txs))
	var workers sync.WaitGroup
	for w := 0; w < min(8, len(txs)); w++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for i := range jobs {
				valid, err := node.verifyTransactionSignatures(txs[i])
				if err != nil || !valid {
					verifyErrors[i] = fmt.Errorf("posnode: native batch %d invalid signature", i)
				}
			}
		}()
	}
	for i := range txs {
		jobs <- i
	}
	close(jobs)
	workers.Wait()
	for _, err := range verifyErrors {
		if err != nil {
			return nil, err
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	node.rpcSubmitMutex.Lock()
	defer node.rpcSubmitMutex.Unlock()
	head := node.ledger.Head()
	if err := node.ensureHeadBlockhashAvailable(head); err != nil {
		return nil, err
	}
	unique := make([]structure.Transaction, 0, len(txs))
	seen := map[string]bool{}
	committedFlags, err := node.ledger.HasCommittedTransactions(ids)
	if err != nil {
		return nil, err
	}
	for i, tx := range txs {
		if seen[ids[i]] {
			continue
		}
		seen[ids[i]] = true
		if node.pendingPool().Contains(ids[i]) {
			continue
		}
		if committedFlags[i] {
			continue
		}
		tx, _, err = applyEstimatedTransactionFee(tx, resolver)
		if err != nil {
			return nil, err
		}
		if tx.SubmitTime == 0 {
			tx.SubmitTime = time.Now().UnixMilli()
		}
		unique = append(unique, tx)
	}
	if len(unique) == 0 {
		return ids, nil
	}
	var preflightErr error
	if nativeOnly {
		preflightErr = node.preflightNativeBatch(ctx, unique)
	} else {
		preflightErr = node.preflightSignedBatch(ctx, unique)
	}
	if preflightErr != nil {
		return nil, preflightErr
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	node.mutex.Lock()
	admitted := unique[:0]
	uniqueIDs := make([]string, len(unique))
	for i, tx := range unique {
		uniqueIDs[i], _ = tx.TxIDString()
	}
	committedFlags, err = node.ledger.HasCommittedTransactions(uniqueIDs)
	if err != nil {
		node.mutex.Unlock()
		return nil, err
	}
	for i, tx := range unique {
		id, _ := tx.TxIDString()
		if committedFlags[i] {
			continue
		}
		if _, err := node.checkAdmissionLocked(id, tx); err != nil {
			node.mutex.Unlock()
			return nil, err
		}
		admitted = append(admitted, tx)
	}
	count, err := node.pendingPool().AddBatch(admitted)
	if err == nil {
		node.metrics.transactionsIn.Add(uint64(count))
	}
	node.mutex.Unlock()
	if err != nil {
		return nil, err
	}
	node.scheduleBatchGossip(admitted, transactionRouteEnvelope{OriginPeerID: node.peerKeyPair.peerID, MaxHops: defaultTransactionMaxHops}, "", nativeOnly)
	return ids, nil
}

func (node *posNode) preflightNativeBatch(ctx context.Context, transactions []structure.Transaction) error {
	if node.executor.Programs.IsEmpty() {
		return fmt.Errorf("posnode: native batch requires an active execution backend")
	}
	head := node.ledger.Head()
	state := node.ledger.State()
	node.mutex.Lock()
	queue := node.blockhashQueue.Clone()
	pending := node.pendingSnapshot()
	node.mutex.Unlock()
	selected, allNative := nativePendingDependencies(pending, transactions)
	if !allNative {
		return node.preflightSignedBatch(ctx, transactions)
	}
	processed := make(map[string]struct{}, len(selected)+len(transactions))
	epoch := head.EpochID
	if node.config.EpochSlots > 0 {
		epoch = head.Height / node.config.EpochSlots
	}
	for len(selected) > 0 {
		count := min(len(selected), min(1024, consensus.MaxProposalTransactions))
		result, err := consensus.ExecuteNativeTransferBatch(ctx, node.preflightExecutor(), consensus.NativeTransferBatchInput{ChainID: node.config.ChainID, Slot: head.Slot, Epoch: epoch, State: state, Transactions: selected[:count], BlockhashQueue: queue, ProcessedTxIDs: processed})
		if err != nil {
			return err
		}
		state = result.State
		for _, tx := range result.Transactions {
			id, _ := tx.TxIDString()
			processed[id] = struct{}{}
		}
		selected = selected[count:]
	}
	_, err := consensus.ExecuteNativeTransferBatch(ctx, node.preflightExecutor(), consensus.NativeTransferBatchInput{ChainID: node.config.ChainID, Slot: head.Slot, Epoch: epoch, State: state, Transactions: transactions, BlockhashQueue: queue, ProcessedTxIDs: processed, RejectFailed: true})
	return err
}

// Traverse earlier writers backwards. Their reads introduce further required
// dependencies. Unrelated native transfers cannot affect these account checks.
func nativePendingDependencies(pending, incoming []structure.Transaction) ([]structure.Transaction, bool) {
	needed := map[structure.PublicKey]bool{}
	for _, tx := range incoming {
		message, err := tx.SuperfastMessage()
		if err != nil {
			return nil, false
		}
		for _, key := range message.AccountKeys {
			needed[key] = true
		}
	}
	selected := make([]bool, len(pending))
	for i := len(pending) - 1; i >= 0; i-- {
		if !structure.IsNativeTransferTransaction(pending[i]) {
			return nil, false
		}
		reads, writes, err := runtimepkg.TransactionLockAccounts(pending[i])
		if err != nil {
			return nil, false
		}
		include := false
		for key := range writes {
			include = include || needed[key]
		}
		if !include {
			continue
		}
		selected[i] = true
		for key := range reads {
			needed[key] = true
		}
		for key := range writes {
			needed[key] = true
		}
	}
	result := make([]structure.Transaction, 0, len(pending))
	for i, tx := range pending {
		if selected[i] {
			result = append(result, tx)
		}
	}
	return result, true
}

func (node *posNode) scheduleNativeBatchBroadcast(ctx context.Context, transactions []structure.Transaction) {
	node.scheduleNativeGossip(transactions, transactionRouteEnvelope{OriginPeerID: node.peerKeyPair.peerID, MaxHops: defaultTransactionMaxHops}, "")
}
