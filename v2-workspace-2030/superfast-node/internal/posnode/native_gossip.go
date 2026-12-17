package posnode

import (
	"context"
	"fmt"
	"log/slog"
	"superfast-node/p2p"
	"superfast-node/rpc"
	"superfast-node/structure"
	"sync"
	"time"
)

const maxNativeGossipBytes = 128 * 1024

func encodeNativeGossip(txs []structure.Transaction, route transactionRouteEnvelope) (p2p.Message, error) {
	return encodeBatchGossip(txs, route, true)
}
func batchGossipLimits(nativeOnly bool) (p2p.ProtocolID, int, int) {
	if nativeOnly {
		return p2p.ProtocolPoSNativeTransferBatchV1, maxNativeGossipBytes, 1500
	}
	return p2p.ProtocolPoSSignedTransactionBatchV1, 1024 * 1024, rpc.MaxSignedTransactionWireBytes
}
func encodeBatchGossip(txs []structure.Transaction, route transactionRouteEnvelope, nativeOnly bool) (p2p.Message, error) {
	protocol, maxBytes, maxWire := batchGossipLimits(nativeOnly)
	if len(txs) < 1 || len(txs) > rpc.MaxNativeTransferBatchSize {
		return p2p.Message{}, fmt.Errorf("native gossip group bounds")
	}
	writer := newPOSPayloadWriter(protocol)
	if err := writeRouteFields(writer, route.OriginPeerID, route.HopCount, route.MaxHops); err != nil {
		return p2p.Message{}, err
	}
	writer.WriteUint32(uint32(len(txs)))
	for _, tx := range txs {
		if nativeOnly && !structure.IsNativeTransferTransaction(tx) {
			return p2p.Message{}, fmt.Errorf("native gossip rejects other instructions")
		}
		wire, err := tx.MarshalBinary()
		if err != nil {
			return p2p.Message{}, err
		}
		if len(wire) > maxWire {
			return p2p.Message{}, fmt.Errorf("signed gossip wire bounds")
		}
		if err = writer.WriteBytes(wire); err != nil {
			return p2p.Message{}, err
		}
	}
	payload := writer.Bytes()
	if len(payload) > maxBytes {
		return p2p.Message{}, fmt.Errorf("native gossip byte bounds")
	}
	return p2p.NewMessage(protocol, payload)
}
func decodeNativeGossip(message p2p.Message) ([]structure.Transaction, transactionRouteEnvelope, error) {
	return decodeBatchGossip(message, true)
}
func decodeBatchGossip(message p2p.Message, nativeOnly bool) ([]structure.Transaction, transactionRouteEnvelope, error) {
	protocol, maxBytes, maxWire := batchGossipLimits(nativeOnly)
	if message.Type != protocol || len(message.Payload) > maxBytes {
		return nil, transactionRouteEnvelope{}, fmt.Errorf("native gossip domain/byte bounds")
	}
	reader, err := newPOSPayloadReader(message.Payload, protocol)
	if err != nil {
		return nil, transactionRouteEnvelope{}, err
	}
	origin, hop, maxHops, err := readRouteFields(reader)
	if err != nil {
		return nil, transactionRouteEnvelope{}, err
	}
	count, err := readCount(reader, rpc.MaxNativeTransferBatchSize, "native gossip transactions")
	if err != nil || count == 0 {
		return nil, transactionRouteEnvelope{}, fmt.Errorf("native gossip count: %v", err)
	}
	result := make([]structure.Transaction, count)
	for i := range result {
		wire, e := reader.ReadBytes()
		if e != nil {
			return nil, transactionRouteEnvelope{}, e
		}
		if len(wire) > maxWire {
			return nil, transactionRouteEnvelope{}, fmt.Errorf("native wire bounds")
		}
		result[i], e = structure.UnmarshalTransactionBinary(wire)
		if e != nil || nativeOnly && !structure.IsNativeTransferTransaction(result[i]) {
			return nil, transactionRouteEnvelope{}, fmt.Errorf("invalid native gossip transfer")
		}
	}
	if err = reader.EnsureEOF(); err != nil {
		return nil, transactionRouteEnvelope{}, err
	}
	return result, transactionRouteEnvelope{OriginPeerID: origin, HopCount: hop, MaxHops: maxHops}, nil
}

func (node *posNode) handleNativeBatchMessage(ctx context.Context, message p2p.Message) error {
	return node.handleBatchMessage(ctx, message, true)
}
func (node *posNode) handleSignedBatchMessage(ctx context.Context, message p2p.Message) error {
	return node.handleBatchMessage(ctx, message, false)
}
func (node *posNode) handleBatchMessage(ctx context.Context, message p2p.Message, nativeOnly bool) error {
	txs, route, err := decodeBatchGossip(message, nativeOnly)
	if err != nil {
		return err
	}
	added, err := node.admitBatchGossip(ctx, txs, nativeOnly)
	if err != nil {
		return err
	}
	if len(added) == 0 {
		return nil
	}
	if next, ok := route.nextHop(node.peerKeyPair.peerID); ok {
		node.scheduleBatchGossip(added, next, message.FromPeerID, nativeOnly)
	}
	return nil
}

// Like ordinary P2P admission, this validates shape, signatures, resource demand,
// recent hash and capacity. Consensus still executes each signed transfer. The
// complete valid group is durable before being made visible or forwarded.
func (node *posNode) admitNativeGossip(ctx context.Context, txs []structure.Transaction) ([]structure.Transaction, error) {
	return node.admitBatchGossip(ctx, txs, true)
}
func (node *posNode) admitBatchGossip(ctx context.Context, txs []structure.Transaction, nativeOnly bool) ([]structure.Transaction, error) {
	if len(txs) < 1 || len(txs) > rpc.MaxNativeTransferBatchSize {
		return nil, fmt.Errorf("native admission group bounds")
	}
	if ctx == nil {
		ctx = context.Background()
	}
	checks := make([]error, len(txs))
	resolver := node.programBudgetResolver()
	jobs := make(chan int)
	var wg sync.WaitGroup
	for w := 0; w < min(8, len(txs)); w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range jobs {
				if err := txs[i].Validate(); err != nil {
					checks[i] = err
					continue
				}
				if nativeOnly && !structure.IsNativeTransferTransaction(txs[i]) {
					checks[i] = fmt.Errorf("native admission shape")
					continue
				}
				if err := validateTransactionResourceDemand(txs[i], resolver); err != nil {
					checks[i] = err
					continue
				}
				good, err := node.verifyTransactionSignatures(txs[i])
				if err != nil || !good {
					checks[i] = fmt.Errorf("native admission signature")
				}
			}
		}()
	}
	for i := range txs {
		jobs <- i
	}
	close(jobs)
	wg.Wait()
	for _, err := range checks {
		if err != nil {
			return nil, err
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	ids := make([]string, len(txs))
	for i := range txs {
		ids[i], _ = txs[i].TxIDString()
	}
	node.mutex.Lock()
	defer node.mutex.Unlock()
	committed, err := node.ledger.HasCommittedTransactions(ids)
	if err != nil {
		return nil, err
	}
	unique := make([]structure.Transaction, 0, len(txs))
	seen := make(map[string]bool, len(txs))
	now := time.Now().UnixMilli()
	for i, tx := range txs {
		id := ids[i]
		if seen[id] || committed[i] || node.pendingPool().Contains(id) {
			continue
		}
		seen[id] = true
		tx, _, err = applyEstimatedTransactionFee(tx, resolver)
		if err != nil {
			return nil, err
		}
		tx.SubmitTime = now
		if _, err = node.checkAdmissionLocked(id, tx); err != nil {
			return nil, err
		}
		unique = append(unique, tx)
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	count, err := node.pendingPool().AddBatch(unique)
	if err != nil {
		return nil, err
	}
	node.metrics.transactionsIn.Add(uint64(count))
	return unique, nil
}

func (node *posNode) scheduleNativeGossip(txs []structure.Transaction, route transactionRouteEnvelope, from string) {
	node.scheduleBatchGossip(txs, route, from, true)
}
func (node *posNode) scheduleBatchGossip(txs []structure.Transaction, route transactionRouteEnvelope, from string, nativeOnly bool) {
	if len(txs) == 0 || node.host == nil || !node.config.transactionForwardEnabled() {
		return
	}
	if node.transactionForwardLimiter != nil {
		select {
		case node.transactionForwardLimiter <- struct{}{}:
		default:
			return
		}
	}
	if !node.startWorker(func() {
		if node.transactionForwardLimiter != nil {
			defer func() { <-node.transactionForwardLimiter }()
		}
		base := node.runtimeContext
		if base == nil {
			base = context.Background()
		}
		ctx, cancel := context.WithTimeout(base, transactionForwardTimeout)
		defer cancel()
		message, err := encodeBatchGossip(txs, route.normalized(node.peerKeyPair.peerID), nativeOnly)
		if err != nil {
			node.logger.Warn("native gossip encoding failed", slog.Any("error", err))
			return
		}
		var targets []string
		if route.HopCount == 0 {
			preferred, fallback := node.transactionRouteTargets(ctx)
			targets = append(preferred, fallback...)
		} else {
			targets = node.transactionForwardTargets(ctx, from)
		}
		targets = removePeerIDs(uniquePeerIDs(targets), node.peerKeyPair.peerID, from, route.OriginPeerID)
		if len(targets) > 0 {
			if err = node.host.Broadcast(ctx, targets, message); err != nil {
				node.logger.Warn("native gossip broadcast failed", slog.Any("error", err), slog.Int("transactions", len(txs)))
			}
		}
	}) && node.transactionForwardLimiter != nil {
		<-node.transactionForwardLimiter
	}
}
