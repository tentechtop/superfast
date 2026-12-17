package blockchain

import (
	"encoding/json"
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func marshalProposal(proposal consensus.BlockProposal) ([]byte, error) {
	return marshalProposalWithOutcomes(proposal)
}

func marshalProposalWithOutcomes(proposal consensus.BlockProposal, outcomes ...[]structure.TransactionOutcome) ([]byte, error) {
	transactions := make([]string, len(proposal.Transactions))
	for index, transaction := range proposal.Transactions {
		transactionBytes, err := transaction.MarshalBinary()
		if err != nil {
			return nil, fmt.Errorf("blockchain: marshal transaction %d: %w", index, err)
		}
		transactions[index] = encodeBytes(transactionBytes)
	}
	payload := storedProposal{
		HotStuff2Rewards: append([]consensus.HotStuff2CommitProof(nil), proposal.HotStuff2Rewards...),
		Header:           proposal.Header,
		Transactions:     transactions,
		RewardQCs:        append([]consensus.QuorumCertificate(nil), proposal.RewardQCs...),
		TimeoutQC:        proposal.TimeoutQC,
		Evidence:         append([]consensus.SlashingEvidence(nil), proposal.Evidence...),
		Rewards:          append([]consensus.BlockReward(nil), proposal.Rewards...),
		LeaderSignature:  encodeBytes(proposal.LeaderSignature[:]),
	}
	if len(outcomes) > 0 && len(outcomes[0]) > 0 {
		if len(outcomes[0]) != len(proposal.Transactions) {
			return nil, fmt.Errorf("blockchain: outcome count mismatch")
		}
		for index, outcome := range outcomes[0] {
			if err := outcome.Validate(proposal.Transactions[index]); err != nil {
				return nil, fmt.Errorf("blockchain: outcome %d: %w", index, err)
			}
		}
		payload.TransactionOutcomes = append([]structure.TransactionOutcome(nil), outcomes[0]...)
	}
	return json.Marshal(payload)
}

func unmarshalProposal(data []byte) (consensus.BlockProposal, error) {
	payload := storedProposal{}
	if err := json.Unmarshal(data, &payload); err != nil {
		return consensus.BlockProposal{}, fmt.Errorf("blockchain: decode proposal: %w", err)
	}
	signatureBytes, err := decodeBytes(payload.LeaderSignature)
	if err != nil {
		return consensus.BlockProposal{}, fmt.Errorf("blockchain: decode leader signature: %w", err)
	}
	signature, err := structure.NewSignature(signatureBytes)
	if err != nil {
		return consensus.BlockProposal{}, err
	}
	transactions := make([]structure.Transaction, len(payload.Transactions))
	for index, encodedTransaction := range payload.Transactions {
		transactionBytes, err := decodeBytes(encodedTransaction)
		if err != nil {
			return consensus.BlockProposal{}, fmt.Errorf("blockchain: decode transaction %d: %w", index, err)
		}
		transaction, err := structure.UnmarshalTransactionBinary(transactionBytes)
		if err != nil {
			return consensus.BlockProposal{}, fmt.Errorf("blockchain: unmarshal transaction %d: %w", index, err)
		}
		transactions[index] = transaction
	}
	return consensus.BlockProposal{
		Header:           payload.Header,
		HotStuff2Rewards: append([]consensus.HotStuff2CommitProof(nil), payload.HotStuff2Rewards...),
		Transactions:     transactions,
		RewardQCs:        append([]consensus.QuorumCertificate(nil), payload.RewardQCs...),
		TimeoutQC:        payload.TimeoutQC,
		Evidence:         append([]consensus.SlashingEvidence(nil), payload.Evidence...),
		Rewards:          append([]consensus.BlockReward(nil), payload.Rewards...),
		LeaderSignature:  signature,
	}, nil
}

func marshalHead(head Head) ([]byte, error) {
	return json.Marshal(storedHead{
		ChainID:         head.ChainID,
		Height:          head.Height,
		Slot:            head.Slot,
		BlockHash:       encodeBytes(head.BlockHash[:]),
		QCHash:          encodeBytes(head.QCHash[:]),
		StateRoot:       encodeBytes(head.StateRoot[:]),
		EpochID:         head.EpochID,
		FinalizedHeight: head.FinalizedHeight,
		FinalizedHash:   encodeBytes(head.FinalizedHash[:]),
		UpdatedAtMs:     head.UpdatedAtMs,
	})
}

func unmarshalHead(data []byte) (Head, error) {
	payload := storedHead{}
	if err := json.Unmarshal(data, &payload); err != nil {
		return Head{}, fmt.Errorf("blockchain: decode head: %w", err)
	}
	blockHashBytes, err := decodeBytes(payload.BlockHash)
	if err != nil {
		return Head{}, fmt.Errorf("blockchain: decode head block hash: %w", err)
	}
	qcHashBytes, err := decodeBytes(payload.QCHash)
	if err != nil {
		return Head{}, fmt.Errorf("blockchain: decode head qc hash: %w", err)
	}
	stateRootBytes, err := decodeBytes(payload.StateRoot)
	if err != nil {
		return Head{}, fmt.Errorf("blockchain: decode head state root: %w", err)
	}
	blockHash, err := structure.NewHash(blockHashBytes)
	if err != nil {
		return Head{}, err
	}
	qcHash, err := structure.NewHash(qcHashBytes)
	if err != nil {
		return Head{}, err
	}
	stateRoot, err := structure.NewHash(stateRootBytes)
	if err != nil {
		return Head{}, err
	}
	return Head{
		ChainID:         payload.ChainID,
		Height:          payload.Height,
		Slot:            payload.Slot,
		BlockHash:       blockHash,
		QCHash:          qcHash,
		StateRoot:       stateRoot,
		EpochID:         payload.EpochID,
		FinalizedHeight: payload.FinalizedHeight,
		FinalizedHash:   finalizedHashFromPayload(payload),
		UpdatedAtMs:     payload.UpdatedAtMs,
	}, nil
}

func finalizedHashFromPayload(payload storedHead) structure.Hash {
	if payload.FinalizedHash == "" {
		return structure.Hash{}
	}
	value, err := decodeBytes(payload.FinalizedHash)
	if err != nil {
		return structure.Hash{}
	}
	hash, err := structure.NewHash(value)
	if err != nil {
		return structure.Hash{}
	}
	return hash
}

func loadProposalByHash(readTx database.Getter, hash structure.Hash) (consensus.BlockProposal, error) {
	data, err := readTx.Get(database.TableBlock, hash[:])
	if err != nil {
		return consensus.BlockProposal{}, fmt.Errorf("blockchain: read block: %w", err)
	}
	if len(data) == 0 {
		return consensus.BlockProposal{}, fmt.Errorf("%w: block not found", ErrInvalidCommit)
	}
	return unmarshalProposal(data)
}
