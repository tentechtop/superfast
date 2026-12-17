package posnode

import (
	"context"
	"log/slog"
	"superfast-node/p2p"
)

func (node *posNode) handleTransactionMessage(ctx context.Context, message p2p.Message) error {
	transaction, route, err := decodeTransactionRouteMessage(message)
	if err != nil {
		return err
	}
	transactionID, err := transaction.TxIDString()
	if err != nil {
		return err
	}
	alreadySeen := node.pendingPool().Contains(transactionID)
	if alreadySeen {
		node.logger.Debug("posnode transaction duplicate ignored",
			slog.String("tx_id", transactionID),
			slog.String("from_peer", message.FromPeerID),
		)
		return nil
	}
	if err := node.addTransactionWithContext(ctx, transaction); err != nil {
		return err
	}
	// A finalized replay is deliberately accepted as idempotent by admission,
	// but it must not start another gossip wave after leaving the pool.
	if !node.pendingPool().Contains(transactionID) {
		return nil
	}
	node.logger.Info("posnode transaction received",
		slog.String("tx_id", transactionID),
		slog.String("from_peer", message.FromPeerID),
	)
	node.scheduleTransactionForward(transaction, route, message.FromPeerID)
	return nil
}
