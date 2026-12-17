package structure

import (
	"bytes"
	"encoding/json"
	"testing"
)

func receiptFixture() ExecutionReceipt {
	var program, realm PublicKey
	program[0] = 1
	realm[0] = 2
	return ExecutionReceipt{Version: 2, TransactionID: "tx", ChainID: "isolated", Status: TransactionStatusConfirmed, FeeLamports: 9, PostBalances: []uint64{1, 2}, ComputeUnits: 21, LogMessages: []string{"event"}, EVMEvents: []EVMEvent{{Program: program, Realm: realm, Topics: [][32]byte{{1}}, Data: bytes.Repeat([]byte{7}, 1024)}}}
}
func TestReceiptAuthenticatesFullEventsDomainAndExecutionFields(t *testing.T) {
	r := receiptFixture()
	expected, err := r.Hash()
	if err != nil {
		t.Fatal(err)
	}
	mutations := []func(*ExecutionReceipt){func(r *ExecutionReceipt) { r.ChainID = "other" }, func(r *ExecutionReceipt) { r.TransactionID = "other" }, func(r *ExecutionReceipt) { r.FeeLamports++ }, func(r *ExecutionReceipt) { r.ComputeUnits++ }, func(r *ExecutionReceipt) { r.PostBalances[0]++ }, func(r *ExecutionReceipt) { r.LogMessages[0] = "altered" }, func(r *ExecutionReceipt) { r.EVMEvents[0].Data[900]++ }, func(r *ExecutionReceipt) { r.EVMEvents[0].Realm[0]++ }, func(r *ExecutionReceipt) { r.EVMEvents[0].Program[0]++ }, func(r *ExecutionReceipt) { r.EVMEvents[0].Address[0]++ }, func(r *ExecutionReceipt) { r.EVMEvents[0].Topics[0][0]++ }}
	for i, mutate := range mutations {
		copy := receiptFixture()
		mutate(&copy)
		actual, err := copy.Hash()
		if err == nil && actual == expected {
			t.Fatalf("mutation %d not authenticated", i)
		}
	}
	encoded, _ := json.Marshal(r)
	var decoded ExecutionReceipt
	if err := json.Unmarshal(encoded, &decoded); err != nil {
		t.Fatal(err)
	}
	hash, err := decoded.Hash()
	if err != nil || hash != expected || len(decoded.EVMEvents[0].Data) != 1024 {
		t.Fatal("round trip corrupted receipt", err)
	}
}
func TestReceiptRevertCannotPublishEventsAndDoesNotAliasExecution(t *testing.T) {
	original := receiptFixture()
	result := TransactionExecutionResult{Status: TransactionStatusConfirmed, EVMEvents: original.EVMEvents, LogMessages: original.LogMessages}
	r := NewExecutionReceipt("tx", "isolated", result)
	result.EVMEvents[0].Data[0] = 99
	result.LogMessages[0] = "changed"
	if r.EVMEvents[0].Data[0] != 7 || r.LogMessages[0] != "event" {
		t.Fatal("receipt aliases execution")
	}
	result.Status = TransactionStatusFailed
	result.Error = &TransactionError{Code: TransactionErrorCodeInstructionError, Message: "reverted"}
	failed := NewExecutionReceipt("tx", "isolated", result)
	if len(failed.EVMEvents) != 0 {
		t.Fatal("reverted EVM events exposed")
	}
	failed.EVMEvents = original.EVMEvents
	if _, err := failed.Hash(); err == nil {
		t.Fatal("accepted failed receipt with events")
	}
}
