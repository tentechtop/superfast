package posnode

import (
	"context"
	"log/slog"
	"superfast-node/structure"
)

func (node *posNode) broadcastTransaction(ctx context.Context, transaction structure.Transaction) {
	node.broadcastTransactionWithRoute(ctx, transaction, transactionRouteEnvelope{
		OriginPeerID: node.peerKeyPair.peerID,
		HopCount:     0,
		MaxHops:      defaultTransactionMaxHops,
	}, "")
}

func (node *posNode) forwardTransaction(ctx context.Context, transaction structure.Transaction, route transactionRouteEnvelope, fromPeerID string) {
	nextRoute, ok := route.nextHop(node.peerKeyPair.peerID)
	if !ok {
		transactionID, _ := transaction.TxIDString()
		node.logger.Debug("posnode transaction forward skipped",
			slog.String("tx_id", transactionID),
			slog.String("reason", "max hops reached"),
			slog.Uint64("hop_count", uint64(route.HopCount)),
			slog.Uint64("max_hops", uint64(route.normalized(node.peerKeyPair.peerID).MaxHops)),
		)
		return
	}
	node.broadcastTransactionWithRoute(ctx, transaction, nextRoute, fromPeerID)
}

// scheduleTransactionForward 将已入池交易的后续扩散移出协议处理线程。
// 分区期间不可达目标的拨号不能占住 P2P 调度 worker；入池持久化仍在调用方返回前完成。
func (node *posNode) scheduleTransactionForward(transaction structure.Transaction, route transactionRouteEnvelope, fromPeerID string) {
	if node.host == nil || !node.config.transactionForwardEnabled() {
		return
	}
	if node.transactionForwardLimiter != nil {
		select {
		case node.transactionForwardLimiter <- struct{}{}:
		case <-node.runtimeDone():
			return
		default:
			node.logger.Warn("posnode transaction forward saturated",
				slog.String("from_peer", fromPeerID),
				slog.Int("limit", cap(node.transactionForwardLimiter)),
			)
			return
		}
	}
	if !node.startWorker(func() {
		if node.transactionForwardLimiter != nil {
			defer func() { <-node.transactionForwardLimiter }()
		}
		baseContext := node.runtimeContext
		if baseContext == nil {
			baseContext = context.Background()
		}
		forwardContext, cancel := context.WithTimeout(baseContext, transactionForwardTimeout)
		defer cancel()
		node.forwardTransaction(forwardContext, transaction, route, fromPeerID)
	}) && node.transactionForwardLimiter != nil {
		<-node.transactionForwardLimiter
	}
}

func (node *posNode) runtimeDone() <-chan struct{} {
	if node.runtimeContext == nil {
		return nil
	}
	return node.runtimeContext.Done()
}

func (node *posNode) broadcastTransactionWithRoute(ctx context.Context, transaction structure.Transaction, route transactionRouteEnvelope, fromPeerID string) {
	transactionID, txIDErr := transaction.TxIDString()
	if txIDErr != nil {
		transactionID = ""
	}
	if node.host == nil {
		node.logger.Debug("posnode transaction broadcast skipped",
			slog.String("tx_id", transactionID),
			slog.String("reason", "host unavailable"),
		)
		return
	}
	if !node.config.transactionForwardEnabled() {
		node.logger.Debug("posnode transaction broadcast skipped",
			slog.String("tx_id", transactionID),
			slog.String("reason", "transaction forwarding disabled"),
		)
		return
	}
	route = route.normalized(node.peerKeyPair.peerID)
	message, err := encodeTransactionRouteMessage(transaction, route)
	if err != nil {
		node.logger.Error("posnode encode transaction failed", slog.String("tx_id", transactionID), slog.Any("error", err))
		return
	}
	preferredPeerIDs := make([]string, 0)
	fallbackPeerIDs := make([]string, 0)
	if route.HopCount == 0 {
		preferredPeerIDs, fallbackPeerIDs = node.transactionRouteTargets(ctx)
	} else {
		fallbackPeerIDs = node.transactionForwardTargets(ctx, fromPeerID)
	}
	preferredPeerIDs = uniquePeerIDs(preferredPeerIDs)
	fallbackPeerIDs = uniquePeerIDs(fallbackPeerIDs)
	preferredPeerIDs = removePeerIDs(preferredPeerIDs, node.peerKeyPair.peerID, fromPeerID, route.OriginPeerID)
	fallbackPeerIDs = removePeerIDs(fallbackPeerIDs, node.peerKeyPair.peerID, fromPeerID, route.OriginPeerID)
	var preferredError error
	if len(preferredPeerIDs) > 0 {
		preferredError = node.host.Broadcast(ctx, preferredPeerIDs, message)
	}
	var fallbackError error
	if len(fallbackPeerIDs) > 0 {
		fallbackError = node.host.Broadcast(ctx, fallbackPeerIDs, message)
	}
	if err := mergeRouteErrors(preferredError, fallbackError); err != nil {
		node.logger.Warn("posnode broadcast transaction failed",
			slog.String("tx_id", transactionID),
			slog.Int("preferred_peers", len(preferredPeerIDs)),
			slog.Int("fallback_peers", len(fallbackPeerIDs)),
			slog.Any("error", err),
		)
		return
	}
	node.logger.Debug("posnode transaction routed",
		slog.String("tx_id", transactionID),
		slog.Int("preferred_peers", len(preferredPeerIDs)),
		slog.Int("fallback_peers", len(fallbackPeerIDs)),
		slog.Uint64("hop_count", uint64(route.HopCount)),
		slog.Uint64("max_hops", uint64(route.MaxHops)),
	)
}
