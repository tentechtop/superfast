package consensusapp

import (
	"fmt"
	"superfast-node/structure"
)

// Parent state already contains every prepared ancestor's writes, even when
// those transactions are still pending in the local pool. A child must not
// execute them again. Follow only the selected branch; competing forks must
// not suppress one another's transactions.
func (driver *Service) pendingBranchTransactions(parent structure.Hash) (map[string]struct{}, error) {
	head := driver.ports.History.Head()
	result := make(map[string]struct{})
	expectedHeight := uint64(0)
	for count := 0; parent != head.BlockHash; count++ {
		if count > 128 {
			return nil, fmt.Errorf("hotstuff2: transaction ancestry exceeds bounded branch")
		}
		candidate, err := driver.loadCandidate(parent)
		if err != nil {
			return nil, err
		}
		header := candidate.Proposal.Header
		hash, err := candidate.Proposal.Hash()
		if err != nil || hash != parent {
			return nil, fmt.Errorf("hotstuff2: transaction ancestry hash mismatch")
		}
		if header.Height <= head.Height || expectedHeight != 0 && header.Height != expectedHeight {
			return nil, fmt.Errorf("hotstuff2: transaction ancestry crosses committed head")
		}
		for _, tx := range candidate.Proposal.Transactions {
			id, err := tx.TxIDString()
			if err != nil {
				return nil, err
			}
			if _, duplicate := result[id]; duplicate {
				return nil, fmt.Errorf("hotstuff2: ancestor branch repeats transaction")
			}
			result[id] = struct{}{}
		}
		expectedHeight = header.Height - 1
		parent = header.ParentHash
	}
	if expectedHeight != 0 && expectedHeight != head.Height {
		return nil, fmt.Errorf("hotstuff2: transaction ancestry height gap")
	}
	return result, nil
}

func (driver *Service) processedForProposal(parent structure.Hash, txs []structure.Transaction) (map[string]struct{}, error) {
	result, err := driver.pendingBranchTransactions(parent)
	if err != nil {
		return nil, err
	}
	ids := make([]string, len(txs))
	for i, tx := range txs {
		ids[i], err = tx.TxIDString()
		if err != nil {
			return nil, err
		}
	}
	committed, err := driver.ports.History.ProcessedTransactions(ids)
	if err != nil {
		return nil, err
	}
	for id := range committed {
		result[id] = struct{}{}
	}
	return result, nil
}
func excludeProcessedTransactions(txs []structure.Transaction, processed map[string]struct{}) ([]structure.Transaction, error) {
	result := make([]structure.Transaction, 0, len(txs))
	for _, tx := range txs {
		id, err := tx.TxIDString()
		if err != nil {
			return nil, err
		}
		if _, used := processed[id]; !used {
			result = append(result, tx)
		}
	}
	return result, nil
}
func rejectProcessedTransactions(txs []structure.Transaction, processed map[string]struct{}) error {
	seen := make(map[string]struct{}, len(txs))
	for _, tx := range txs {
		id, err := tx.TxIDString()
		if err != nil {
			return err
		}
		if _, used := processed[id]; used {
			return fmt.Errorf("hotstuff2: proposal replays committed or ancestor transaction %s", id)
		}
		if _, duplicate := seen[id]; duplicate {
			return fmt.Errorf("hotstuff2: proposal repeats transaction %s", id)
		}
		seen[id] = struct{}{}
	}
	return nil
}
