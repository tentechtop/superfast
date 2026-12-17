package rpc

type EVMEventResult struct {
	Program string   `json:"program"`
	Realm   string   `json:"realm"`
	Address string   `json:"address"`
	Topics  []string `json:"topics"`
	Data    string   `json:"data"`
}
type ExecutionReceiptResult struct {
	CanonicalBase64  string           `json:"canonical_base64,omitempty"`
	Version          uint16           `json:"version"`
	TransactionID    string           `json:"transaction_id"`
	ChainID          string           `json:"chain_id"`
	Hash             string           `json:"hash"`
	BlockReceiptRoot string           `json:"block_receipt_root"`
	ReceiptIndex     int              `json:"receipt_index"`
	ReceiptCount     int              `json:"receipt_count"`
	ReceiptProof     []string         `json:"receipt_proof"`
	FeeLamports      string           `json:"fee_lamports"`
	ComputeUnits     uint64           `json:"compute_units"`
	LogMessages      []string         `json:"log_messages,omitempty"`
	EVMEvents        []EVMEventResult `json:"evm_events,omitempty"`
}
