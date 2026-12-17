package blockchain

import (
	"encoding/json"
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func (ledger *Ledger) collectBlockStorageOps(proposal consensus.BlockProposal, blockHash structure.Hash, state consensus.ChainState, outcomes ...[]structure.TransactionOutcome) ([]database.DBOperation, error) {
	if len(outcomes) == 0 || len(outcomes[0]) == 0 {
		existing, err := ledger.db.Get(database.TableBlock, blockHash[:])
		if err != nil {
			return nil, err
		}
		if len(existing) > 0 {
			var stored storedProposal
			if err := json.Unmarshal(existing, &stored); err != nil {
				return nil, err
			}
			outcomes = [][]structure.TransactionOutcome{stored.TransactionOutcomes}
		}
	}
	blockBytes, err := marshalProposalWithOutcomes(proposal, outcomes...)
	if err != nil {
		return nil, err
	}
	operations := []database.DBOperation{
		database.NewUpdateOperation(database.TableBlock, blockHash[:], blockBytes),
		database.NewUpdateOperation(database.TableHashToHeight, blockHash[:], uint64Key(proposal.Header.Height)),
	}
	for _, account := range state.Accounts {
		accountBytes, err := account.Account.MarshalBinary()
		if err != nil {
			return nil, fmt.Errorf("blockchain: marshal state snapshot account: %w", err)
		}
		operations = append(operations, database.NewUpdateOperation(database.TableCheckpoint, stateAccountKey(blockHash, account.Address), accountBytes))
	}
	return operations, nil
}

func transactionIDsForProposal(proposal consensus.BlockProposal) ([]string, error) {
	transactionIDs := make([]string, 0, len(proposal.Transactions))
	seenTransactionIDs := make(map[string]struct{}, len(proposal.Transactions))
	for _, transaction := range proposal.Transactions {
		transactionID, err := transaction.TxIDString()
		if err != nil {
			return nil, fmt.Errorf("blockchain: calculate transaction id: %w", err)
		}
		if _, exists := seenTransactionIDs[transactionID]; exists {
			return nil, fmt.Errorf("%w: duplicate transaction %s in block", ErrInvalidCommit, transactionID)
		}
		seenTransactionIDs[transactionID] = struct{}{}
		transactionIDs = append(transactionIDs, transactionID)
	}
	return transactionIDs, nil
}

func appendTransactionIndexOps(operations *[]database.DBOperation, transactionIDs []string, blockHash structure.Hash) {
	for _, transactionID := range transactionIDs {
		*operations = append(*operations, database.NewUpdateOperation(database.TableTxToBlock, []byte(transactionID), blockHash[:]))
	}
}

// appendRewardQCIndexOps 标记已结算投票 QC + 防止 leader 后续重复打包历史奖励。
func appendRewardQCIndexOps(operations *[]database.DBOperation, proposal consensus.BlockProposal, blockHash structure.Hash) error {
	seenSlots := make(map[uint64]struct{}, len(proposal.RewardQCs))
	for _, qc := range proposal.RewardQCs {
		if err := validateRewardQCIndexItem(qc, seenSlots); err != nil {
			return err
		}
		*operations = append(*operations, database.NewUpdateOperation(database.TableChain, rewardedQCSlotKey(qc.Slot), blockHash[:]))
	}
	return nil
}

// appendRewardQCDeleteOps 删除回滚块奖励索引 + 让重组后的新主链可重新结算合法 QC。
func appendRewardQCDeleteOps(operations *[]database.DBOperation, proposal consensus.BlockProposal) error {
	seenSlots := make(map[uint64]struct{}, len(proposal.RewardQCs))
	for _, qc := range proposal.RewardQCs {
		if err := validateRewardQCIndexItem(qc, seenSlots); err != nil {
			return err
		}
		*operations = append(*operations, database.NewDeleteOperation(database.TableChain, rewardedQCSlotKey(qc.Slot)))
	}
	return nil
}

func validateRewardQCIndexItem(qc consensus.QuorumCertificate, seenSlots map[uint64]struct{}) error {
	if err := qc.Validate(); err != nil {
		return fmt.Errorf("blockchain: validate reward qc index: %w", err)
	}
	if qc.Type != consensus.VoteTypeConfirm || qc.BlockHeight == 0 {
		return fmt.Errorf("%w: invalid reward qc index item", ErrInvalidCommit)
	}
	if _, exists := seenSlots[qc.Slot]; exists {
		return fmt.Errorf("%w: duplicate reward qc slot %d", ErrInvalidCommit, qc.Slot)
	}
	seenSlots[qc.Slot] = struct{}{}
	return nil
}

func (ledger *Ledger) rejectCommittedTransactionIDsLocked(transactionIDs []string) error {
	if ledger.db != nil {
		if len(transactionIDs) == 0 {
			return nil
		}
		readTx, err := ledger.db.BeginReadTransaction()
		if err != nil {
			return fmt.Errorf("blockchain: begin duplicate transaction snapshot: %w", err)
		}
		defer readTx.Close()
		for _, transactionID := range transactionIDs {
			_, exists, err := readTransactionIndex(readTx, transactionID)
			if err != nil {
				return err
			}
			if exists {
				return fmt.Errorf("%w: transaction %s already committed", ErrInvalidCommit, transactionID)
			}
		}
		return nil
	}
	for _, transactionID := range transactionIDs {
		if _, exists := ledger.committedTransactions[transactionID]; exists {
			return fmt.Errorf("%w: transaction %s already committed", ErrInvalidCommit, transactionID)
		}
	}
	return nil
}

func (ledger *Ledger) addCommittedTransactionIDsLocked(transactionIDs []string, blockHash structure.Hash) {
	if ledger.db != nil {
		return
	}
	if ledger.committedTransactions == nil {
		ledger.committedTransactions = make(map[string]structure.Hash)
	}
	for _, transactionID := range transactionIDs {
		ledger.committedTransactions[transactionID] = blockHash
	}
}

func (ledger *Ledger) applyTransactionIndexDeltaLocked(delta transactionIndexDelta) {
	if ledger.db != nil {
		return
	}
	if ledger.committedTransactions == nil {
		ledger.committedTransactions = make(map[string]structure.Hash)
	}
	for _, transactionID := range delta.RemoveIDs {
		delete(ledger.committedTransactions, transactionID)
	}
	for transactionID, blockHash := range delta.Add {
		ledger.committedTransactions[transactionID] = blockHash
	}
}
