package rpc

import (
	"context"
	"encoding/json"
	"fmt"
)

func getBalanceHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		requestParams, rpcError := parseGetBalanceParams(params)
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := backend.GetBalance(ctx, requestParams.Address)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get balance: %v", err))
		}
		return result, nil
	}
}

func getAccountTypeHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		accountTypeBackend, ok := backend.(AccountTypeBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		if len(values) < 1 {
			return nil, invalidParamsError("getAccountType requires address")
		}
		address, rpcError := parseStringParam(values[0], "getAccountType address")
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := accountTypeBackend.GetAccountType(ctx, address)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get account type: %v", err))
		}
		return result, nil
	}
}

func getLatestBlockhashHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := backend.GetLatestBlockhash(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get latest blockhash: %v", err))
		}
		return result, nil
	}
}

func sendTransactionHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		requestParams, rpcError := parseSendTransactionParams(params)
		if rpcError != nil {
			return nil, rpcError
		}
		signature, err := backend.SendTransaction(ctx, requestParams.EncodedTransaction)
		if err != nil {
			return nil, internalError(fmt.Sprintf("send transaction: %v", err))
		}
		return signature, nil
	}
}

func signedTransactionRequiredHandler(method string) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		_ = ctx
		_ = params
		return nil, invalidParamsError(method + " requires wallet-local signing; submit the signed transaction with sendTransaction")
	}
}

func getBlockHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		requestParams, rpcError := parseGetBlockParams(params)
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := backend.GetBlock(ctx, requestParams.Slot)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get block: %v", err))
		}
		return result, nil
	}
}

func getTransactionHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		transactionBackend, ok := backend.(TransactionLookupBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		if len(values) < 1 {
			return nil, invalidParamsError("getTransaction requires signature")
		}
		signature, rpcError := parseStringParam(values[0], "getTransaction signature")
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := transactionBackend.GetTransaction(ctx, signature)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get transaction: %v", err))
		}
		return result, nil
	}
}

func getAddressTransactionsHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		accountHistoryBackend, ok := backend.(AccountHistoryBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		values, rpcError := parseParamsArray(params)
		if rpcError != nil {
			return nil, rpcError
		}
		if len(values) < 1 {
			return nil, invalidParamsError("getAddressTransactions requires address")
		}
		address, rpcError := parseStringParam(values[0], "getAddressTransactions address")
		if rpcError != nil {
			return nil, rpcError
		}

		limit := uint64(20)
		if len(values) >= 2 {
			limit, rpcError = parseUint64Param(values[1], "getAddressTransactions limit")
			if rpcError != nil {
				return nil, rpcError
			}
		}

		cursor := ""
		if len(values) >= 3 {
			cursor, rpcError = parseOptionalStringParam(values[2], "getAddressTransactions cursor")
			if rpcError != nil {
				return nil, rpcError
			}
		}

		result, err := accountHistoryBackend.GetAddressTransactions(ctx, address, cursor, int(limit))
		if err != nil {
			return nil, internalError(fmt.Sprintf("get address transactions: %v", err))
		}
		return result, nil
	}
}

func getContractProgramsHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		contractProgramBackend, ok := backend.(ContractProgramBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		limit, rpcError := parseContractProgramsParams(params)
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := contractProgramBackend.GetContractPrograms(ctx, limit)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get contract programs: %v", err))
		}
		return result, nil
	}
}

func getAssetStateHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		assetStateBackend, ok := backend.(AssetStateBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		program, owner, rpcError := parseAssetStateParams(params)
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := assetStateBackend.GetAssetState(ctx, program, owner)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get asset state: %v", err))
		}
		return result, nil
	}
}
