package rpc

import (
	"context"
	"encoding/json"
	"fmt"
)

func bootstrapRegisterValidatorHandler(backend BootstrapBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		request, rpcError := parseBootstrapRegisterValidatorParams(params)
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := backend.BootstrapRegisterValidator(ctx, request)
		if err != nil {
			return nil, internalError(fmt.Sprintf("bootstrap register validator: %v", err))
		}
		return result, nil
	}
}

func getBootstrapManifestHandler(backend BootstrapBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := backend.GetBootstrapManifest(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get bootstrap manifest: %v", err))
		}
		return result, nil
	}
}

func getBootstrapStatusHandler(backend BootstrapBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := backend.GetBootstrapStatus(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get bootstrap status: %v", err))
		}
		return result, nil
	}
}
