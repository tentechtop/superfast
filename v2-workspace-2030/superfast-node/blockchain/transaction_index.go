package blockchain

import (
	"bytes"
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

var transactionIndexReadyKey = []byte("pos/transaction-index-ready/v1")

const transactionIndexBatchSize = 128

func markTransactionIndexReady(db database.Putter) error {
	if err := db.Put(database.TableChain, transactionIndexReadyKey, []byte{1}); err != nil {
		return fmt.Errorf("blockchain: publish transaction index readiness: %w", err)
	}
	return nil
}

// The persisted index is authoritative; startup never materializes historical
// transaction IDs in RAM. Old stores are rebuilt once, before a Ledger becomes
// visible. The final marker is written only after every bounded batch succeeds.
// An interrupted migration has no marker and is safely rebuilt on the next load.
func ensureCommittedTransactionIndex(db transactionIndexStore, head Head) error {
	marker, err := db.Get(database.TableChain, transactionIndexReadyKey)
	if err != nil {
		return fmt.Errorf("blockchain: read transaction index readiness: %w", err)
	}
	if bytes.Equal(marker, []byte{1}) {
		return nil
	}
	if len(marker) != 0 {
		return fmt.Errorf("blockchain: invalid transaction index readiness marker")
	}
	readTx, err := db.BeginReadTransaction()
	if err != nil {
		return fmt.Errorf("blockchain: begin transaction index rebuild snapshot: %w", err)
	}
	defer readTx.Close()
	// Clear derived keys in bounded pages. The read snapshot preserves the old
	// key cursor while batches are deleted, including stale fork entries.
	var cursor []byte
	for {
		values, err := readTx.RangeQueryWithLimit(database.TableTxToBlock, cursor, nil, transactionIndexBatchSize)
		if err != nil {
			return fmt.Errorf("blockchain: page old transaction index: %w", err)
		}
		if len(values) == 0 {
			break
		}
		operations := make([]database.DBOperation, 0, len(values))
		for _, value := range values {
			operations = append(operations, database.NewDeleteOperation(database.TableTxToBlock, value.Key))
		}
		if err := db.DataTransaction(operations); err != nil {
			return fmt.Errorf("blockchain: clear old transaction index batch: %w", err)
		}
		cursor = append(append([]byte(nil), values[len(values)-1].Key...), 0)
	}
	operations := make([]database.DBOperation, 0, transactionIndexBatchSize)
	pending := make(map[string]struct{}, transactionIndexBatchSize)
	flush := func() error {
		if len(operations) == 0 {
			return nil
		}
		if err := db.DataTransaction(operations); err != nil {
			return fmt.Errorf("blockchain: persist transaction index batch: %w", err)
		}
		operations = operations[:0]
		clear(pending)
		return nil
	}
	for height := uint64(1); height != 0 && height <= head.Height; height++ {
		blockHashBytes, err := readTx.Get(database.TableHeightToHash, uint64Key(height))
		if err != nil {
			return fmt.Errorf("blockchain: read height index for transaction rebuild: %w", err)
		}
		if len(blockHashBytes) == 0 {
			continue
		}
		blockHash, err := structure.NewHash(blockHashBytes)
		if err != nil {
			return err
		}
		proposal, err := loadProposalByHash(readTx, blockHash)
		if err != nil {
			return err
		}
		actualHash, err := proposal.Hash()
		if err != nil || actualHash != blockHash || proposal.Header.Height != height || proposal.Header.ChainID != head.ChainID {
			return fmt.Errorf("blockchain: invalid canonical block during transaction index rebuild at height %d", height)
		}
		transactionIDs, err := transactionIDsForProposal(proposal)
		if err != nil {
			return err
		}
		for _, transactionID := range transactionIDs {
			if _, duplicate := pending[transactionID]; duplicate {
				return fmt.Errorf("%w: duplicate canonical transaction during index rebuild", ErrInvalidCommit)
			}
			existing, err := db.Get(database.TableTxToBlock, []byte(transactionID))
			if err != nil {
				return fmt.Errorf("blockchain: check rebuilt transaction index: %w", err)
			}
			if len(existing) != 0 {
				return fmt.Errorf("%w: duplicate canonical transaction during index rebuild", ErrInvalidCommit)
			}
			pending[transactionID] = struct{}{}
			appendTransactionIndexOps(&operations, []string{transactionID}, blockHash)
			if len(operations) == transactionIndexBatchSize {
				if err := flush(); err != nil {
					return err
				}
			}
		}
		if height == ^uint64(0) {
			break
		}
	}
	if err := flush(); err != nil {
		return err
	}
	return markTransactionIndexReady(db)
}

func readTransactionIndex(readTx database.Getter, transactionID string) (structure.Hash, bool, error) {
	blockHashBytes, err := readTx.Get(database.TableTxToBlock, []byte(transactionID))
	if err != nil {
		return structure.Hash{}, false, fmt.Errorf("blockchain: read transaction index: %w", err)
	}
	if len(blockHashBytes) == 0 {
		return structure.Hash{}, false, nil
	}
	blockHash, err := structure.NewHash(blockHashBytes)
	if err != nil {
		return structure.Hash{}, false, err
	}
	return blockHash, true, nil
}

func loadStateSnapshot(readTx database.PrefixReader, blockHash structure.Hash) (consensus.ChainState, error) {
	prefix := stateBlockPrefix(blockHash)
	values, err := readTx.PrefixQuery(database.TableCheckpoint, prefix)
	if err != nil {
		return consensus.ChainState{}, fmt.Errorf("blockchain: load state snapshot: %w", err)
	}
	accounts := make([]structure.AddressedAccount, 0, len(values))
	for _, value := range values {
		if len(value.Key) != len(prefix)+structure.PublicKeySize {
			return consensus.ChainState{}, fmt.Errorf("blockchain: invalid state snapshot key length")
		}
		address, err := structure.NewPublicKey(value.Key[len(prefix):])
		if err != nil {
			return consensus.ChainState{}, fmt.Errorf("blockchain: decode snapshot address: %w", err)
		}
		account, err := structure.UnmarshalAccountBinary(value.Value)
		if err != nil {
			return consensus.ChainState{}, fmt.Errorf("blockchain: decode snapshot account: %w", err)
		}
		accounts = append(accounts, structure.AddressedAccount{Address: address, Account: account})
	}
	return consensus.ChainState{Accounts: accounts}, nil
}
