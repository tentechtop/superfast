package structure

import "fmt"

// TransactionOutcome is local metadata recomputed by consensus, never trusted
// from a peer or included in transaction wire bytes.
type TransactionOutcome struct {
	Receipt *ExecutionReceipt `json:"receipt,omitempty"`
	Status  TransactionStatus `json:"status"`
	Error   string            `json:"error,omitempty"`
}

func (outcome TransactionOutcome) Validate(transaction Transaction) error {
	if outcome.Receipt != nil {
		id, err := transaction.TxIDString()
		if err != nil {
			return err
		}
		if outcome.Receipt.TransactionID != id || outcome.Receipt.Status != outcome.Status || outcome.Receipt.Error != outcome.Error {
			return fmt.Errorf("receipt does not match transaction outcome")
		}
		if _, err := outcome.Receipt.Hash(); err != nil {
			return err
		}
	}
	if outcome.Status != TransactionStatusConfirmed {
		return fmt.Errorf("structure: only successful transactions may be included")
	}
	if outcome.Error != "" {
		return fmt.Errorf("structure: successful outcome has an error")
	}
	return nil
}

func (result TransactionExecutionResult) Outcome() TransactionOutcome {
	outcome := TransactionOutcome{Status: result.Status}
	if result.Error != nil {
		outcome.Error = result.Error.Error()
	}
	return outcome
}
