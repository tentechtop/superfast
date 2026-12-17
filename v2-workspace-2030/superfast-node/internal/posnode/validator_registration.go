package posnode

import (
	"context"
	"log/slog"
	"superfast-node/structure"
	"time"
)

func (node *posNode) autoRegisterLoop(ctx context.Context) {
	ticker := time.NewTicker(1500 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		if node.localValidatorStakeAccountExists() {
			node.registeredSelf = true
			node.logger.Info("posnode register validator skipped; local validator stake account exists")
			return
		}
		if !node.autoRegisterBlockhashReady(ctx) {
			continue
		}
		transaction, err := node.buildRegisterTransaction()
		if err != nil {
			node.logger.Error("posnode build register transaction failed", slog.Any("error", err))
			return
		}
		if err := node.addTransaction(transaction); err != nil {
			node.logger.Error("posnode add self register transaction failed", slog.Any("error", err))
			return
		}
		node.broadcastTransaction(ctx, transaction)
		node.registeredSelf = true
		node.logger.Info("posnode register validator transaction submitted", slog.Uint64("stake", node.config.StakeLamports))
		return
	}
}

func (node *posNode) localValidatorStakeAccountExists() bool {
	account, found, err := node.ledger.Account(node.validatorKeyPair.PublicKey)
	if err != nil {
		node.logger.Warn("posnode local validator stake account check failed", slog.Any("error", err))
		return false
	}
	return found && account.Owner == structure.DefaultBuiltinProgramIDs.Stake && len(account.Data) > 0
}

func (node *posNode) autoRegisterBlockhashReady(ctx context.Context) bool {
	if node.ledger == nil {
		return false
	}
	head := node.ledger.Head()
	// 加入节点必须先同步到至少一个 finalized 区块，再用当前链头构造注册交易；
	// 直接使用本地创世哈希会在长老节点上因 recent blockhash 过期而被拒绝。
	if head.Height == 0 || head.FinalizedHeight == 0 || head.BlockHash.IsZero() {
		return false
	}
	if len(node.config.BootstrapPeers) == 0 {
		return true
	}
	if node.host == nil {
		return false
	}
	for _, peer := range node.config.BootstrapPeers {
		if peer.PeerID == "" || peer.PeerID == node.peerKeyPair.peerID {
			continue
		}
		if _, connected := node.host.ConnectionState(peer.PeerID); !connected {
			continue
		}
		statusContext, cancel := context.WithTimeout(ctx, node.peerStatusTimeout())
		status, err := node.requestStatus(statusContext, peer.PeerID)
		cancel()
		if err != nil {
			continue
		}
		if status.HeadSlot <= head.Slot+structure.MaxRecentBlockhashAgeSlots {
			return true
		}
	}
	return false
}
