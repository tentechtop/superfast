package posnode

import (
	"superfast-node/consensus"
	"superfast-node/p2p"
)

const (
	maxEpochProofBatchSize         = 256
	maxEpochProofBatchPayloadBytes = p2p.DefaultMaxMessageSize - 64*1024
)

// Historical wire and RPC data shapes only; these types cannot start a signing engine.
type consensusSafetyCheckpoint struct {
	FinalizedHeight  uint64 `json:"finalized_height"`
	FinalizedHash    string `json:"finalized_hash"`
	EpochID          uint64 `json:"epoch_id"`
	ValidatorSetRoot string `json:"validator_set_root"`
}

type epochTransitionProof struct {
	Certificate consensus.EpochTransitionCertificate `json:"certificate"`
	Snapshot    consensus.EpochSnapshot              `json:"snapshot"`
}

type epochProofRequest struct {
	FromEpochID uint64 `json:"from_epoch_id"`
	ToEpochID   uint64 `json:"to_epoch_id"`
}

type epochProofResponse struct {
	Found bool                 `json:"found"`
	Proof epochTransitionProof `json:"proof"`
	Error string               `json:"error,omitempty"`
}

type epochProofBatchRequest struct {
	FromEpochID    uint64
	TargetEpochID  uint64
	MaxProofs      uint32
	MaxPayloadSize uint32
}

type epochProofBatchResponse struct {
	FromEpochID   uint64
	TargetEpochID uint64
	Complete      bool
	Proofs        []epochTransitionProof
	Error         string
}
