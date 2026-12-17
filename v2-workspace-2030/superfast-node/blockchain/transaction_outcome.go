package blockchain

import (
	"encoding/json"
	"fmt"

	"superfast-node/database"
	"superfast-node/structure"
)

func loadBlockTransactionOutcomes(get func(database.Table, []byte) ([]byte, error), hash structure.Hash) ([]structure.TransactionOutcome, error) {
	data, err := get(database.TableBlock, hash[:])
	if err != nil || len(data) == 0 {
		return nil, err
	}
	var stored storedProposal
	if err := json.Unmarshal(data, &stored); err != nil {
		return nil, err
	}
	return stored.TransactionOutcomes, nil
}

// TransactionOutcome reads only locally verified metadata attached atomically
// to the block. The block index naturally excludes orphaned fork receipts.
func (ledger *Ledger) TransactionOutcome(transactionID string) (structure.TransactionOutcome, bool, error) {
	if ledger.db == nil {
		return structure.TransactionOutcome{}, false, nil
	}
	_, hash, found, err := ledger.TransactionByID(transactionID)
	if err != nil || !found {
		return structure.TransactionOutcome{}, false, err
	}
	return ledger.TransactionOutcomeInBlock(hash, transactionID)
}

// TransactionOutcomeInBlock keeps RPC block metadata and execution metadata
// tied to the same block even if the canonical index changes during a reorg.
func (ledger *Ledger) TransactionOutcomeInBlock(hash structure.Hash, transactionID string) (structure.TransactionOutcome, bool, error) {
	if ledger.db == nil {
		return structure.TransactionOutcome{}, false, nil
	}
	data, err := ledger.db.Get(database.TableBlock, hash[:])
	if err != nil {
		return structure.TransactionOutcome{}, false, err
	}
	var stored storedProposal
	if err := json.Unmarshal(data, &stored); err != nil {
		return structure.TransactionOutcome{}, false, err
	}
	if len(stored.TransactionOutcomes) == 0 {
		return structure.TransactionOutcome{}, false, nil
	}
	if _, err := verifiedStoredOutcomes(data, hash); err != nil {
		return structure.TransactionOutcome{}, false, err
	}
	proposal, err := unmarshalProposal(data)
	if err != nil {
		return structure.TransactionOutcome{}, false, err
	}
	if len(stored.TransactionOutcomes) != len(proposal.Transactions) {
		return structure.TransactionOutcome{}, false, fmt.Errorf("blockchain: transaction outcome count mismatch")
	}
	for index, transaction := range proposal.Transactions {
		id, err := transaction.TxIDString()
		if err != nil {
			return structure.TransactionOutcome{}, false, err
		}
		if id == transactionID {
			if err := stored.TransactionOutcomes[index].Validate(transaction); err != nil {
				return structure.TransactionOutcome{}, false, err
			}
			return stored.TransactionOutcomes[index], true, nil
		}
	}
	return structure.TransactionOutcome{}, false, fmt.Errorf("blockchain: transaction outcome index mismatch")
}
