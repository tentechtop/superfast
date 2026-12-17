package rpc

import (
	"context"
	"encoding/json"
	"fmt"
)

const MethodSendNativeTransferBatch = "sendNativeTransferBatch"
const MaxNativeTransferBatchSize = 256
const MethodSendTransactionBatch = "sendTransactionBatch"
const MaxSignedTransactionWireBytes = 64 * 1024

type TransactionBatchBackend interface {
	SendTransactionBatch(context.Context, []string) ([]string, error)
}

type NativeTransferBatchBackend interface {
	SendNativeTransferBatch(context.Context, []string) ([]string, error)
}

func nativeTransferBatchHandler(backend LedgerBackend) HandlerFunc {
	return signedBatchHandler(backend, true)
}
func transactionBatchHandler(backend LedgerBackend) HandlerFunc {
	return signedBatchHandler(backend, false)
}
func signedBatchHandler(backend LedgerBackend, nativeOnly bool) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		var send func(context.Context, []string) ([]string, error)
		if nativeOnly {
			if reader, ok := backend.(NativeTransferBatchBackend); ok {
				send = reader.SendNativeTransferBatch
			}
		} else if reader, ok := backend.(TransactionBatchBackend); ok {
			send = reader.SendTransactionBatch
		}
		if send == nil {
			return nil, ErrMethodUnavailable
		}
		values, rpcErr := parseParamsArray(params)
		if rpcErr != nil {
			return nil, rpcErr
		}
		if len(values) != 1 {
			return nil, invalidParamsError("sendNativeTransferBatch requires one bounded array of signed wires")
		}
		var transactions []string
		if err := json.Unmarshal(values[0], &transactions); err != nil || len(transactions) < 1 || len(transactions) > MaxNativeTransferBatchSize {
			return nil, invalidParamsError("native transfer batch must contain 1..256 signed wires")
		}
		total := 0
		maximum := 2000
		if !nativeOnly {
			maximum = ((MaxSignedTransactionWireBytes + 2) / 3) * 4
		}
		for _, tx := range transactions {
			total += len(tx)
			if len(tx) == 0 || len(tx) > maximum || total > 700000 {
				return nil, invalidParamsError("native transfer batch wire bounds exceeded")
			}
		}
		ids, err := send(ctx, transactions)
		if err != nil {
			return nil, internalError(fmt.Sprintf("native transfer batch: %v", err))
		}
		return ids, nil
	}
}
