package rpc

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"superfast-node/contracts/templates"
)

const (
	MethodGetEVMRealm            = "getEVMRealm"
	MethodCallEVM                = "callEVM"
	MethodGetEVMCode             = "getEVMCode"
	MethodGetEVMTemplateRegistry = "getEVMTemplateRegistry"
)

type EVMRealmRequest struct {
	Program string `json:"program"`
	State   string `json:"state,omitempty"`
}
type EVMCallRequest struct {
	Program  string `json:"program"`
	State    string `json:"state,omitempty"`
	To       string `json:"to,omitempty"`
	DataHex  string `json:"data_hex"`
	Caller   string `json:"caller,omitempty"`
	GasLimit uint64 `json:"gas_limit,omitempty"`
}
type EVMRealmResult struct {
	Program         string `json:"program"`
	State           string `json:"state"`
	Root            string `json:"root"`
	ChainID         string `json:"chain_id"`
	Initialized     bool   `json:"initialized"`
	BackingLamports string `json:"backing_lamports"`
	Commitment      string `json:"commitment"`
	Height          uint64 `json:"height"`
	TimestampUnix   int64  `json:"timestamp_unix"`
}
type EVMCallResult struct {
	ReturnDataHex        string `json:"return_data_hex"`
	ComputeUnitsConsumed uint64 `json:"compute_units_consumed"`
	Commitment           string `json:"commitment"`
	Height               uint64 `json:"height"`
}
type EVMReadBackend interface {
	GetEVMRealm(context.Context, EVMRealmRequest) (EVMRealmResult, error)
	CallEVM(context.Context, EVMCallRequest) (EVMCallResult, error)
}

type EVMCodeRequest struct {
	Program string `json:"program"`
	State   string `json:"state,omitempty"`
	To      string `json:"to,omitempty"`
}
type EVMCodeResult struct {
	BalanceWei string `json:"balance_wei"`
	CodeHex    string `json:"code_hex"`
	Commitment string `json:"commitment"`
	Height     uint64 `json:"height"`
}
type EVMCodeBackend interface {
	GetEVMCode(context.Context, EVMCodeRequest) (EVMCodeResult, error)
}

func registerEVMHandlers(router *Router, backend LedgerBackend) {
	_ = router.Register(MethodGetEVMTemplateRegistry, func(ctx context.Context, params json.RawMessage) (any, *Error) {
		values, err := parseParamsArray(params)
		if err != nil {
			return nil, err
		}
		if len(values) != 0 {
			return nil, invalidParamsError("getEVMTemplateRegistry takes no parameters")
		}
		return json.RawMessage(templates.JSON()), nil
	})
	_ = router.Register(MethodGetEVMCode, func(ctx context.Context, params json.RawMessage) (any, *Error) {
		var request EVMCodeRequest
		if err := parseEVMObject(params, &request); err != nil {
			return nil, err
		}
		if strings.TrimSpace(request.Program) == "" {
			return nil, invalidParamsError("program is required")
		}
		if request.To != "" {
			address, err := hex.DecodeString(strings.TrimPrefix(request.To, "0x"))
			if err != nil || len(address) != 20 {
				return nil, invalidParamsError("to must be a 20-byte EVM address")
			}
		}
		reader, ok := backend.(EVMCodeBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		result, err := reader.GetEVMCode(ctx, request)
		if err != nil {
			return nil, internalError(err.Error())
		}
		return result, nil
	})
	_ = router.Register(MethodGetEVMRealm, func(ctx context.Context, params json.RawMessage) (any, *Error) {
		var request EVMRealmRequest
		if err := parseEVMObject(params, &request); err != nil {
			return nil, err
		}
		if strings.TrimSpace(request.Program) == "" {
			return nil, invalidParamsError("program is required")
		}
		reader, ok := backend.(EVMReadBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		result, err := reader.GetEVMRealm(ctx, request)
		if err != nil {
			return nil, internalError(err.Error())
		}
		return result, nil
	})
	_ = router.Register(MethodCallEVM, func(ctx context.Context, params json.RawMessage) (any, *Error) {
		var request EVMCallRequest
		if err := parseEVMObject(params, &request); err != nil {
			return nil, err
		}
		if strings.TrimSpace(request.Program) == "" || request.GasLimit > 1_400_000 {
			return nil, invalidParamsError("program is required and gas_limit must be at most 1400000")
		}
		data := strings.TrimPrefix(request.DataHex, "0x")
		if len(data) > 120*1024 {
			return nil, invalidParamsError("calldata exceeds 60KiB")
		}
		if _, err := hex.DecodeString(data); err != nil {
			return nil, invalidParamsError("invalid data_hex")
		}
		if request.To != "" {
			address, err := hex.DecodeString(strings.TrimPrefix(request.To, "0x"))
			if err != nil || len(address) != 20 {
				return nil, invalidParamsError("to must be a 20-byte EVM address")
			}
		}
		reader, ok := backend.(EVMReadBackend)
		if !ok {
			return nil, ErrMethodUnavailable
		}
		result, err := reader.CallEVM(ctx, request)
		if err != nil {
			return nil, internalError(err.Error())
		}
		return result, nil
	})
}
func parseEVMObject(params json.RawMessage, request any) *Error {
	values, err := parseParamsArray(params)
	if err != nil {
		return err
	}
	if len(values) != 1 || len(values[0]) == 0 || values[0][0] != '{' {
		return invalidParamsError("EVM query requires exactly one object")
	}
	if err := decodeStrict(values[0], request); err != nil {
		return invalidParamsError(fmt.Sprintf("invalid EVM query: %v", err))
	}
	return nil
}
