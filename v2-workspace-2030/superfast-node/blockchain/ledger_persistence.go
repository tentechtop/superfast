package blockchain

import (
	"encoding/json"
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func (ledger *Ledger) persistCommitLocked(request CommitBlockRequest, blockHash structure.Hash, head Head, transactionIDs []string) error {
	operations, err := ledger.collectBlockStorageOps(request.Proposal, blockHash, request.NextState, request.TransactionOutcomes)
	if err != nil {
		return err
	}
	operations = append(operations,
		database.NewUpdateOperation(database.TableHeightToHash, uint64Key(head.Height), blockHash[:]),
		database.NewUpdateOperation(database.TableHashToHeight, blockHash[:], uint64Key(head.Height)),
	)
	appendTransactionIndexOps(&operations, transactionIDs, blockHash)
	if err := appendAddressHistoryIndexOps(&operations, request.Proposal, blockHash); err != nil {
		return err
	}
	if err := appendRewardQCIndexOps(&operations, request.Proposal, blockHash); err != nil {
		return err
	}
	if request.QC != nil {
		qcBytes, err := request.QC.MarshalBinary()
		if err != nil {
			return fmt.Errorf("blockchain: marshal qc: %w", err)
		}
		fullQCHash, err := HashQC(*request.QC)
		if err != nil {
			return err
		}
		operations = append(operations, database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcKeyPrefix, fullQCHash), qcBytes))
		operations = append(operations, database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcBlockKeyPrefix, request.QC.BlockHash), qcBytes))
		if fullQCHash != head.QCHash {
			operations = append(operations, database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcKeyPrefix, head.QCHash), qcBytes))
		}
	}
	if err := appendAccountDeltaOps(&operations, ledger.state, request.NextState); err != nil {
		return err
	}
	headBytes, err := marshalHead(head)
	if err != nil {
		return err
	}
	operations = append(operations, database.NewUpdateOperation(database.TableChain, chainHeadKey, headBytes))
	if request.hotStuff2 != nil {
		proofBytes, err := json.Marshal(request.hotStuff2)
		if err != nil {
			return err
		}
		operations = append(operations, database.NewUpdateOperation(database.TableCheckpoint, hotStuff2ProofKey(blockHash), proofBytes))
		if request.hotStuff2.SafetyState != nil {
			stateBytes, err := json.Marshal(request.hotStuff2.SafetyState)
			if err != nil {
				return err
			}
			operations = append(operations, database.NewUpdateOperation(database.TableCheckpoint, HotStuff2SafetyStateKey, stateBytes))
		}
	}
	return ledger.db.DataTransaction(operations)
}

func (ledger *Ledger) persistImportedSnapshotLocked(
	request ImportSnapshotRequest,
	blockHash structure.Hash,
	head Head,
) ([]string, error) {
	rollbackOps, removedTransactionIDs, err := ledger.collectImportedSnapshotRollbackOpsLocked(head.Height)
	if err != nil {
		return nil, err
	}
	operations, err := ledger.collectBlockStorageOps(request.Proposal, blockHash, request.State)
	if err != nil {
		return nil, err
	}
	operations = append(operations, rollbackOps...)
	transactionIDs, err := transactionIDsForProposal(request.Proposal)
	if err != nil {
		return nil, err
	}
	appendTransactionIndexOps(&operations, transactionIDs, blockHash)
	operations = append(operations,
		database.NewUpdateOperation(database.TableHeightToHash, uint64Key(head.Height), blockHash[:]),
		database.NewUpdateOperation(database.TableHashToHeight, blockHash[:], uint64Key(head.Height)),
	)
	if request.QC != nil {
		qcBytes, err := request.QC.MarshalBinary()
		if err != nil {
			return nil, fmt.Errorf("blockchain: marshal imported snapshot qc: %w", err)
		}
		canonicalQCHash, err := HashCanonicalQC(*request.QC)
		if err != nil {
			return nil, err
		}
		fullQCHash, err := HashQC(*request.QC)
		if err != nil {
			return nil, err
		}
		operations = append(operations,
			database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcKeyPrefix, fullQCHash), qcBytes),
			database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcKeyPrefix, canonicalQCHash), qcBytes),
			database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcBlockKeyPrefix, blockHash), qcBytes),
		)
	}
	if err := appendAddressHistoryIndexOps(&operations, request.Proposal, blockHash); err != nil {
		return nil, err
	}
	if err := appendRewardQCIndexOps(&operations, request.Proposal, blockHash); err != nil {
		return nil, err
	}
	if err := appendAccountSnapshotImportOps(ledger.db, &operations, request.State); err != nil {
		return nil, err
	}
	headBytes, err := marshalHead(head)
	if err != nil {
		return nil, err
	}
	operations = append(operations, database.NewUpdateOperation(database.TableChain, chainHeadKey, headBytes))
	if err := ledger.db.DataTransaction(operations); err != nil {
		return nil, err
	}
	return removedTransactionIDs, nil
}

// collectImportedSnapshotRollbackOpsLocked removes the replaced height as well
// as its optimistic descendants. The caller already handled an identical
// canonical checkpoint without replacement, and appends the new height/indexes
// after these deletes in the same atomic batch.
func (ledger *Ledger) collectImportedSnapshotRollbackOpsLocked(newHeight uint64) ([]database.DBOperation, []string, error) {
	if ledger.db == nil || newHeight > ledger.head.Height {
		return nil, nil, nil
	}
	readTx, err := ledger.db.BeginReadTransaction()
	if err != nil {
		return nil, nil, fmt.Errorf("blockchain: begin imported snapshot rollback snapshot: %w", err)
	}
	defer readTx.Close()
	operationCapacity := 0
	if ledger.head.Height-newHeight < 1024 {
		operationCapacity = int(ledger.head.Height - newHeight)
	}
	operations := make([]database.DBOperation, 0, operationCapacity)
	removedTransactionIDs := make([]string, 0)
	for height := newHeight; height != 0 && height <= ledger.head.Height; height++ {
		blockHash, found, err := readMainChainHashAtHeight(readTx, height)
		if err != nil {
			return nil, nil, err
		}
		if !found {
			continue
		}
		block, err := loadProposalByHash(readTx, blockHash)
		if err != nil {
			return nil, nil, err
		}
		transactionIDs, err := transactionIDsForProposal(block)
		if err != nil {
			return nil, nil, err
		}
		for _, transactionID := range transactionIDs {
			removedTransactionIDs = append(removedTransactionIDs, transactionID)
			operations = append(operations, database.NewDeleteOperation(database.TableTxToBlock, []byte(transactionID)))
		}
		if err := appendAddressHistoryDeleteOps(&operations, block, blockHash); err != nil {
			return nil, nil, err
		}
		if err := appendRewardQCDeleteOps(&operations, block); err != nil {
			return nil, nil, err
		}
		operations = append(operations,
			database.NewDeleteOperation(database.TableHeightToHash, uint64Key(height)),
			database.NewDeleteOperation(database.TableHashToHeight, blockHash[:]),
		)
		if height == ledger.head.Height {
			break
		}
	}
	return operations, removedTransactionIDs, nil
}

// appendAccountSnapshotImportOps 覆盖当前账户表 + 快照导入后读路径必须与 state root 完全一致。
func appendAccountSnapshotImportOps(db database.PrefixReader, operations *[]database.DBOperation, state consensus.ChainState) error {
	snapshotAddresses := make(map[structure.PublicKey]struct{}, len(state.Accounts))
	for _, account := range state.Accounts {
		snapshotAddresses[account.Address] = struct{}{}
	}
	currentAccounts, err := db.PrefixQuery(database.TableAccount, nil)
	if err != nil {
		return fmt.Errorf("blockchain: list current accounts for snapshot import: %w", err)
	}
	for _, currentAccount := range currentAccounts {
		address, err := structure.NewPublicKey(currentAccount.Key)
		if err != nil {
			return fmt.Errorf("blockchain: decode current account address: %w", err)
		}
		if _, exists := snapshotAddresses[address]; exists {
			continue
		}
		*operations = append(*operations, database.NewDeleteOperation(database.TableAccount, currentAccount.Key))
	}
	for _, account := range state.Accounts {
		accountBytes, err := account.Account.MarshalBinary()
		if err != nil {
			return fmt.Errorf("blockchain: marshal imported account: %w", err)
		}
		*operations = append(*operations, database.NewUpdateOperation(database.TableAccount, account.Address[:], accountBytes))
	}
	return nil
}
