package structure

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
)

// EVMEvent carries the full EVM log plus the native deployment domain. An EVM
// address alone cannot identify a contract across native programs and realms.
type EVMEvent struct {
	Program PublicKey  `json:"program"`
	Realm   PublicKey  `json:"realm"`
	Address [20]byte   `json:"address"`
	Topics  [][32]byte `json:"topics,omitempty"`
	Data    []byte     `json:"data,omitempty"`
}

func CloneEVMEvents(events []EVMEvent) []EVMEvent {
	if events == nil {
		return nil
	}
	out := make([]EVMEvent, len(events))
	for i, e := range events {
		out[i] = e
		out[i].Topics = append([][32]byte(nil), e.Topics...)
		out[i].Data = append([]byte(nil), e.Data...)
	}
	return out
}

type ExecutionReceipt struct {
	Version       uint16                 `json:"version"`
	TransactionID string                 `json:"transaction_id"`
	ChainID       string                 `json:"chain_id"`
	Status        TransactionStatus      `json:"status"`
	Error         string                 `json:"error,omitempty"`
	FeeLamports   uint64                 `json:"fee_lamports"`
	PostBalances  []uint64               `json:"post_balances,omitempty"`
	ComputeUnits  uint64                 `json:"compute_units"`
	LogMessages   []string               `json:"log_messages,omitempty"`
	EVMEvents     []EVMEvent             `json:"evm_events,omitempty"`
	ReturnData    *TransactionReturnData `json:"return_data,omitempty"`
}

func NewExecutionReceipt(id, chain string, result TransactionExecutionResult) *ExecutionReceipt {
	r := &ExecutionReceipt{Version: 2, TransactionID: id, ChainID: chain, Status: result.Status, FeeLamports: result.FeeDetails.TotalFee, PostBalances: append([]uint64(nil), result.PostBalances...), ComputeUnits: result.ComputeUnitsConsumed, LogMessages: append([]string(nil), result.LogMessages...), EVMEvents: CloneEVMEvents(result.EVMEvents)}
	if result.Error != nil {
		r.Error = result.Error.Error()
	}
	if result.ReturnData != nil {
		r.ReturnData = result.ReturnData.Clone()
	}
	if result.Status != TransactionStatusConfirmed {
		r.EVMEvents = nil
	}
	return r
}
func (r ExecutionReceipt) Hash() (Hash, error) {
	if r.Version != 2 || r.TransactionID == "" || r.ChainID == "" {
		return Hash{}, fmt.Errorf("invalid versioned receipt identity")
	}
	if (r.Status != TransactionStatusConfirmed && r.Status != TransactionStatusFailed) || (r.Status == TransactionStatusConfirmed && r.Error != "") || (r.Status == TransactionStatusFailed && r.Error == "") {
		return Hash{}, fmt.Errorf("invalid receipt status/error")
	}
	if len(r.EVMEvents) > 4096 {
		return Hash{}, fmt.Errorf("receipt event limit exceeded")
	}
	for _, e := range r.EVMEvents {
		if e.Program.IsZero() || e.Realm.IsZero() || len(e.Topics) > 4 {
			return Hash{}, fmt.Errorf("invalid receipt EVM domain or topics")
		}
	}
	if r.Status != TransactionStatusConfirmed && len(r.EVMEvents) != 0 {
		return Hash{}, fmt.Errorf("reverted receipt has events")
	}
	encoded, err := json.Marshal(r)
	if err != nil {
		return Hash{}, err
	}
	if len(encoded) > 2<<20 {
		return Hash{}, fmt.Errorf("receipt exceeds 2 MiB")
	}
	return Hash(sha256.Sum256(append([]byte("superfast.execution.receipt.v2\x00"), encoded...))), nil
}
func ReceiptRoot(outcomes []TransactionOutcome) (Hash, error) {
	if len(outcomes) == 0 {
		return Hash{}, nil
	}
	data := make([]Hash, 0, len(outcomes))
	for _, o := range outcomes {
		if o.Receipt == nil {
			return Hash{}, fmt.Errorf("authenticated execution receipt missing")
		}
		h, err := o.Receipt.Hash()
		if err != nil {
			return Hash{}, err
		}
		data = append(data, h)
	}
	return ReceiptCommitment(data), nil
}
