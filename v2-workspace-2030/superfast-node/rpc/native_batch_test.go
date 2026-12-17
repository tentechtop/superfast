package rpc

import (
	"context"
	"encoding/json"
	"testing"
)

type nativeBatchTestBackend struct {
	testLedgerBackend
	calls int
}

func (b *nativeBatchTestBackend) SendNativeTransferBatch(_ context.Context, wires []string) ([]string, error) {
	b.calls++
	return wires, nil
}
func (b *nativeBatchTestBackend) SendTransactionBatch(_ context.Context, wires []string) ([]string, error) {
	b.calls++
	return wires, nil
}
func TestSignedBatchRPCRejectsInvalidShapeAndWireBounds(t *testing.T) {
	backend := &nativeBatchTestBackend{}
	handler := transactionBatchHandler(backend)
	for _, input := range []string{`[]`, `[null]`, `[[]]`, `[[1]]`, `[[""]]`, `[["one"],true]`} {
		if _, err := handler(context.Background(), json.RawMessage(input)); err == nil {
			t.Fatal("bad signed batch reached backend")
		}
	}
	tooLong := make([]byte, 100000)
	for i := range tooLong {
		tooLong[i] = 'x'
	}
	encoded, _ := json.Marshal([]any{[]string{string(tooLong)}})
	if _, err := handler(context.Background(), encoded); err == nil || backend.calls != 0 {
		t.Fatal("oversized signed batch reached backend")
	}
	if _, err := handler(context.Background(), json.RawMessage(`[["synthetic signed wire"]]`)); err != nil || backend.calls != 1 {
		t.Fatal("valid bounded signed batch not delegated", err)
	}
}
func TestNativeTransferBatchRPCRejectsInvalidBoundsBeforeBackend(t *testing.T) {
	backend := &nativeBatchTestBackend{}
	handler := nativeTransferBatchHandler(backend)
	for _, params := range []string{`[]`, `[null]`, `[[]]`, `[{}]`, `[[1]]`, `[[""]]`, `[["one"],"extra"]`} {
		if _, err := handler(context.Background(), json.RawMessage(params)); err == nil {
			t.Fatal("invalid batch accepted", params)
		}
	}
	oversized := make([]string, 257)
	for i := range oversized {
		oversized[i] = "synthetic signed wire"
	}
	params, _ := json.Marshal([]any{oversized})
	if _, err := handler(context.Background(), params); err == nil {
		t.Fatal("oversize batch reached backend")
	}
	if backend.calls != 0 {
		t.Fatal("invalid params reached backend")
	}
	if _, err := handler(context.Background(), json.RawMessage(`[["synthetic signed wire"]]`)); err != nil || backend.calls != 1 {
		t.Fatal("bounded batch not delegated", err)
	}
}
