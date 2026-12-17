package blockchain

import (
	"encoding/json"
	"fmt"

	"superfast-node/consensus"
	"superfast-node/structure"
)

func verifiedStoredOutcomes(data []byte, hash structure.Hash) ([]structure.TransactionOutcome, error) {
	var stored storedProposal
	if err := json.Unmarshal(data, &stored); err != nil {
		return nil, err
	}
	if len(stored.TransactionOutcomes) == 0 {
		return nil, nil
	}
	proposal, err := unmarshalProposal(data)
	if err != nil {
		return nil, err
	}
	digest, err := proposal.Hash()
	if err != nil || digest != hash {
		return nil, fmt.Errorf("receipt block hash mismatch")
	}
	if len(stored.TransactionOutcomes) != len(proposal.Transactions) {
		return nil, fmt.Errorf("receipt count mismatch")
	}
	for i, o := range stored.TransactionOutcomes {
		if err := o.Validate(proposal.Transactions[i]); err != nil {
			return nil, err
		}
		if proposal.Header.ConsensusProtocol == consensus.HotStuff2Protocol && (o.Receipt == nil || o.Receipt.ChainID != proposal.Header.ChainID) {
			return nil, fmt.Errorf("receipt chain identity mismatch")
		}
	}
	if proposal.Header.ConsensusProtocol == consensus.HotStuff2Protocol {
		root, err := structure.ReceiptRoot(stored.TransactionOutcomes)
		if err != nil || root != proposal.Header.ReceiptRoot {
			return nil, fmt.Errorf("stored receipt root mismatch")
		}
	}
	return stored.TransactionOutcomes, nil
}
