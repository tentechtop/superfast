package rpc

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
)

func getLocalValidatorIdentityHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		identityBackend, ok := backend.(LocalValidatorIdentityBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := identityBackend.GetLocalValidatorIdentity(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get local validator identity: %v", err))
		}
		return result, nil
	}
}

func getValidatorSetHandler(backend LedgerBackend) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		validatorBackend, ok := backend.(ValidatorSetBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := validatorBackend.GetValidatorSet(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get validator set: %v", err))
		}
		return result, nil
	}
}

func getNodeStatusHandler(backend any) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		statusBackend, ok := backend.(NodeStatusBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := statusBackend.GetNodeStatus(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get node status: %v", err))
		}
		return result, nil
	}
}

func getPeerNetworkHandler(backend any) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		peerNetworkBackend, ok := backend.(PeerNetworkBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := peerNetworkBackend.GetPeerNetwork(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get peer network: %v", err))
		}
		return result, nil
	}
}

func getConsensusStatusHandler(backend any) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		statusBackend, ok := backend.(ConsensusStatusBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := statusBackend.GetConsensusStatus(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get consensus status: %v", err))
		}
		return result, nil
	}
}

func getMetricsHandler(backend any) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		metricsBackend, ok := backend.(MetricsBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := metricsBackend.GetMetrics(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get metrics: %v", err))
		}
		return result, nil
	}
}

func getHealthHandler(backend any) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		statusBackend, ok := backend.(NodeStatusBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := statusBackend.GetHealth(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get health: %v", err))
		}
		return result, nil
	}
}

func getValidatorPairingHandler(backend any) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		pairingBackend, ok := backend.(ValidatorPairingBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		if rpcError := parseNoParams(params); rpcError != nil {
			return nil, rpcError
		}
		result, err := pairingBackend.GetValidatorPairing(ctx)
		if err != nil {
			return nil, internalError(fmt.Sprintf("get validator pairing: %v", err))
		}
		return result, nil
	}
}

func completeValidatorPairingHandler(backend any) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		pairingBackend, ok := backend.(ValidatorPairingBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		request, rpcError := parseCompleteValidatorPairingParams(params)
		if rpcError != nil {
			return nil, rpcError
		}
		result, err := pairingBackend.CompleteValidatorPairing(ctx, request)
		if err != nil {
			return nil, validatorPairingError(err)
		}
		return result, nil
	}
}

func validatorPairingError(err error) *Error {
	message := fmt.Sprintf("complete validator pairing: %v", err)
	if isValidatorPairingInternalError(message) {
		return internalError(message)
	}
	return invalidParamsError(message)
}

func isValidatorPairingInternalError(message string) bool {
	normalizedMessage := strings.ToLower(strings.TrimSpace(message))
	internalMarkers := []string{
		"config path is empty",
		"read config for validator pairing",
		"decode config for validator pairing",
		"encode paired validator config",
		"write paired validator config",
		"replace paired validator config",
	}
	for _, marker := range internalMarkers {
		if strings.Contains(normalizedMessage, marker) {
			return true
		}
	}
	return false
}
