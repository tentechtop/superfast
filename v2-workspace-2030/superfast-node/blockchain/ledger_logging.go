package blockchain

import (
	"context"
	"log/slog"
	"superfast-node/consensus"
	"superfast-node/structure"
	"superfast-node/utils"
	"time"
)

func (ledger *Ledger) loggerLocked() *slog.Logger {
	return utils.EnsureLogger(ledger.logger)
}

func logCommitBlock(
	logger *slog.Logger,
	request CommitBlockRequest,
	blockHash structure.Hash,
	head Head,
	startedAt time.Time,
	err error,
) {
	attrs := []slog.Attr{
		slog.String("chain_id", request.Proposal.Header.ChainID),
		slog.Uint64("slot", request.Proposal.Header.Slot),
		slog.Uint64("height", request.Proposal.Header.Height),
		slog.String("block_hash", blockHash.String()),
		slog.String("parent_hash", request.Proposal.Header.ParentHash.String()),
		slog.String("leader_id", string(request.Proposal.Header.LeaderID)),
		slog.Int("tx_count", len(request.Proposal.Transactions)),
		slog.Int("reward_count", len(request.Proposal.Rewards)),
		slog.String("qc_hash", head.QCHash.String()),
		slog.Uint64("finalized_height", head.FinalizedHeight),
		slog.String("finalized_hash", head.FinalizedHash.String()),
		slog.Int64("duration_ms", time.Since(startedAt).Milliseconds()),
	}
	if err != nil {
		attrs = append(attrs, slog.Any("error", err))
		logger.LogAttrs(context.Background(), slog.LevelError, "ledger commit block failed", attrs...)
		return
	}
	logger.LogAttrs(context.Background(), slog.LevelInfo, "ledger commit block committed", attrs...)
}

func logBlockCandidate(
	logger *slog.Logger,
	request CommitBlockRequest,
	blockHash structure.Hash,
	startedAt time.Time,
	err error,
) {
	attrs := []slog.Attr{
		slog.String("chain_id", request.Proposal.Header.ChainID),
		slog.Uint64("slot", request.Proposal.Header.Slot),
		slog.Uint64("height", request.Proposal.Header.Height),
		slog.String("block_hash", blockHash.String()),
		slog.String("parent_hash", request.Proposal.Header.ParentHash.String()),
		slog.String("leader_id", string(request.Proposal.Header.LeaderID)),
		slog.Int("tx_count", len(request.Proposal.Transactions)),
		slog.Int("evidence_count", len(request.Proposal.Evidence)),
		slog.Int("reward_count", len(request.Proposal.Rewards)),
		slog.String("state_root", request.Proposal.Header.StateRoot.String()),
		slog.Int64("duration_ms", time.Since(startedAt).Milliseconds()),
	}
	if err != nil {
		attrs = append(attrs, slog.Any("error", err))
		logger.LogAttrs(context.Background(), slog.LevelError, "ledger save block candidate failed", attrs...)
		return
	}
	logger.LogAttrs(context.Background(), slog.LevelInfo, "ledger block candidate saved", attrs...)
}

func logReorg(
	logger *slog.Logger,
	newTipHash structure.Hash,
	oldHead Head,
	newHead Head,
	decision ForkDecision,
	finalizedProtection bool,
	startedAt time.Time,
	err error,
) {
	attrs := []slog.Attr{
		slog.String("new_tip_hash", newTipHash.String()),
		slog.Uint64("old_head_height", oldHead.Height),
		slog.String("old_head_hash", oldHead.BlockHash.String()),
		slog.Bool("accepted", decision.Accepted),
		slog.Bool("reorganized", decision.Reorganized),
		slog.String("reason", decision.Reason),
		slog.Bool("finalized_protection", finalizedProtection),
		slog.Uint64("common_ancestor_height", decision.CommonAncestor.Height),
		slog.String("common_ancestor_hash", decision.CommonAncestor.BlockHash.String()),
		slog.Uint64("new_head_height", newHead.Height),
		slog.String("new_head_hash", newHead.BlockHash.String()),
		slog.Uint64("finalized_height", newHead.FinalizedHeight),
		slog.String("finalized_hash", newHead.FinalizedHash.String()),
		slog.Any("old_chain_blocks", hashesToStrings(decision.OldBlocks)),
		slog.Any("new_chain_blocks", hashesToStrings(decision.NewBlocks)),
		slog.Int64("duration_ms", time.Since(startedAt).Milliseconds()),
	}
	if err != nil {
		attrs = append(attrs, slog.Any("error", err))
		logger.LogAttrs(context.Background(), slog.LevelError, "ledger reorg failed", attrs...)
		return
	}
	logger.LogAttrs(context.Background(), slog.LevelInfo, "ledger reorg decided", attrs...)
}

func logQCSave(
	logger *slog.Logger,
	qc consensus.QuorumCertificate,
	qcHash structure.Hash,
	head Head,
	promoted bool,
	startedAt time.Time,
	err error,
) {
	attrs := []slog.Attr{
		slog.Uint64("slot", qc.Slot),
		slog.Uint64("height", qc.BlockHeight),
		slog.String("block_hash", qc.BlockHash.String()),
		slog.String("qc_hash", qcHash.String()),
		slog.Uint64("confirmed_stake", qc.ConfirmedStake),
		slog.Uint64("threshold_stake", qc.ThresholdStake),
		slog.Int("voter_count", len(qc.Voters)),
		slog.Bool("promoted", promoted),
		slog.Uint64("head_height", head.Height),
		slog.String("head_hash", head.BlockHash.String()),
		slog.String("head_qc_hash", head.QCHash.String()),
		slog.Int64("duration_ms", time.Since(startedAt).Milliseconds()),
	}
	if err != nil {
		attrs = append(attrs, slog.Any("error", err))
		logger.LogAttrs(context.Background(), slog.LevelError, "ledger save qc failed", attrs...)
		return
	}
	logger.LogAttrs(context.Background(), slog.LevelInfo, "ledger qc saved", attrs...)
}

func hashesToStrings(hashes []structure.Hash) []string {
	values := make([]string, len(hashes))
	for index, hash := range hashes {
		values[index] = hash.String()
	}
	return values
}
