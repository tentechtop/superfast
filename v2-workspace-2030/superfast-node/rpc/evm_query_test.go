package rpc

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"

	"superfast-node/contracts/templates"
)

type evmQueryMock struct {
	testLedgerBackend
	realms []EVMRealmRequest
	calls  []EVMCallRequest
	codes  []EVMCodeRequest
	err    error
}

func (backend *evmQueryMock) GetEVMRealm(_ context.Context, request EVMRealmRequest) (EVMRealmResult, error) {
	backend.realms = append(backend.realms, request)
	return EVMRealmResult{Program: request.Program, State: request.State, Root: "0xroot", ChainID: "query-offline", Initialized: true, BackingLamports: "123456", Commitment: "finalized", Height: 41, TimestampUnix: 1_800_000_000}, backend.err
}
func (backend *evmQueryMock) CallEVM(_ context.Context, request EVMCallRequest) (EVMCallResult, error) {
	backend.calls = append(backend.calls, request)
	return EVMCallResult{ReturnDataHex: "0x1234", ComputeUnitsConsumed: 123, Commitment: "finalized", Height: 41}, backend.err
}
func (backend *evmQueryMock) GetEVMCode(_ context.Context, request EVMCodeRequest) (EVMCodeResult, error) {
	backend.codes = append(backend.codes, request)
	return EVMCodeResult{BalanceWei: "123456000000000", CodeHex: "0x60016000", Commitment: "finalized", Height: 41}, backend.err
}
func evmQueryResponse(router *Router, method, params string) Response {
	return router.Handle(context.Background(), Request{JSONRPC: "2.0", ID: json.RawMessage(`7`), Method: method, Params: json.RawMessage(params)})
}

func TestEVMQueryRoutesPublicAndDefaultRequestsWithoutChangingInputs(t *testing.T) {
	for _, newRouter := range []func(LedgerBackend) *Router{NewDefaultRouter, NewPublicRouter} {
		backend := &evmQueryMock{}
		router := newRouter(backend)
		realm := evmQueryResponse(router, MethodGetEVMRealm, `[{"program":"program-public-key","state":"state-public-key"}]`)
		if realm.Error != nil || len(backend.realms) != 1 || backend.realms[0] != (EVMRealmRequest{Program: "program-public-key", State: "state-public-key"}) {
			t.Fatalf("realm routing changed request: %+v", realm)
		}
		info, ok := realm.Result.(EVMRealmResult)
		if !ok || info.Commitment != "finalized" || info.Height != 41 || !info.Initialized || info.BackingLamports != "123456" {
			t.Fatal("realm metadata was lost")
		}
		to := "0x" + strings.Repeat("ab", 20)
		params := `[{"program":"p","state":"s","to":"` + to + `","data_hex":"0x12345678","caller":"native-caller","gas_limit":1400000}]`
		call := evmQueryResponse(router, MethodCallEVM, params)
		if call.Error != nil || len(backend.calls) != 1 || backend.calls[0] != (EVMCallRequest{Program: "p", State: "s", To: to, DataHex: "0x12345678", Caller: "native-caller", GasLimit: 1_400_000}) {
			t.Fatalf("call routing changed request: %+v", call)
		}
		result, ok := call.Result.(EVMCallResult)
		if !ok || result.ReturnDataHex != "0x1234" || result.ComputeUnitsConsumed != 123 || result.Commitment != "finalized" || result.Height != 41 {
			t.Fatal("static call result was lost")
		}
		code := evmQueryResponse(router, MethodGetEVMCode, `[{"program":"p","state":"s","to":"`+to+`"}]`)
		if code.Error != nil || len(backend.codes) != 1 || backend.codes[0] != (EVMCodeRequest{Program: "p", State: "s", To: to}) {
			t.Fatalf("code routing changed request: %+v", code)
		}
		bytecode, ok := code.Result.(EVMCodeResult)
		if !ok || bytecode.CodeHex != "0x60016000" || bytecode.BalanceWei != "123456000000000" || bytecode.Height != 41 {
			t.Fatal("code and real backing balance were lost")
		}
	}
}

func TestEVMQueryRejectsMalformedParamsBeforeCallingBackend(t *testing.T) {
	for _, method := range []string{MethodGetEVMRealm, MethodCallEVM, MethodGetEVMCode} {
		for _, params := range []string{`[]`, `null`, `{}`, `[null]`, `["p"]`, `[{"program":"p"},{}]`, `[{"program":"p","unknown":true}]`, `[{"program":12}]`, `[{"program":""}]`, `[{"program":"   "}]`} {
			backend := &evmQueryMock{}
			response := evmQueryResponse(NewPublicRouter(backend), method, params)
			if response.Error == nil || response.Error.Code != CodeInvalidParams {
				t.Fatalf("%s accepted invalid params %s: %+v", method, params, response)
			}
			if len(backend.realms)+len(backend.calls)+len(backend.codes) != 0 {
				t.Fatal("invalid input reached EVM backend")
			}
		}
	}
	for _, params := range []string{`[{"program":"p","gas_limit":1400001}]`, `[{"program":"p","gas_limit":-1}]`, `[{"program":"p","gas_limit":1.5}]`, `[{"program":"p","gas_limit":"12"}]`, `[{"program":"p","data_hex":"0x0"}]`, `[{"program":"p","data_hex":"0xzz"}]`, `[{"program":"p","to":"0x1234"}]`, `[{"program":"p","to":"0x` + strings.Repeat("zz", 20) + `"}]`, `[{"program":"p","data_hex":"` + strings.Repeat("00", 60*1024+1) + `"}]`} {
		backend := &evmQueryMock{}
		response := evmQueryResponse(NewPublicRouter(backend), MethodCallEVM, params)
		if response.Error == nil || response.Error.Code != CodeInvalidParams || len(backend.calls) != 0 {
			t.Fatal("invalid gas, calldata or target reached backend")
		}
	}
	for _, to := range []string{"0x1234", "0x" + strings.Repeat("zz", 20)} {
		backend := &evmQueryMock{}
		response := evmQueryResponse(NewPublicRouter(backend), MethodGetEVMCode, `[{"program":"p","to":"`+to+`"}]`)
		if response.Error == nil || response.Error.Code != CodeInvalidParams || len(backend.codes) != 0 {
			t.Fatal("invalid code target reached backend")
		}
	}
}

func TestEVMQueryBackendUnavailableAndFailuresAreExplicit(t *testing.T) {
	for _, method := range []string{MethodGetEVMRealm, MethodCallEVM, MethodGetEVMCode} {
		response := evmQueryResponse(NewPublicRouter(testLedgerBackend{}), method, `[{"program":"p"}]`)
		if response.Error == nil || response.Error.Code != CodeMethodUnavailable {
			t.Fatalf("%s silently succeeded without backend", method)
		}
		response = evmQueryResponse(NewPublicRouter(&evmQueryMock{err: errors.New("read-only backend failed")}), method, `[{"program":"p"}]`)
		if response.Error == nil || response.Error.Code != CodeInternalError {
			t.Fatalf("%s swallowed backend error", method)
		}
	}
}

func TestEVMTemplateRegistryReturnsPinnedArtifactsWithoutBackend(t *testing.T) {
	router := NewPublicRouter(nil)
	response := evmQueryResponse(router, MethodGetEVMTemplateRegistry, `[]`)
	if response.Error != nil {
		t.Fatal(response.Error)
	}
	data, ok := response.Result.(json.RawMessage)
	if !ok || !bytes.Equal(data, templates.JSON()) {
		t.Fatal("registry differs from pinned contract artifacts")
	}
	var registry templates.Manifest
	if err := json.Unmarshal(data, &registry); err != nil || len(registry.Templates) < 6 || registry.NativeWeiPerLamport == "" {
		t.Fatal("registry is incomplete")
	}
	expected, err := templates.Load()
	if err != nil || !reflect.DeepEqual(registry, expected) {
		t.Fatal("registry schema or artifact list changed in routing")
	}
	data[0] = '!'
	response = evmQueryResponse(router, MethodGetEVMTemplateRegistry, `[]`)
	if response.Error != nil || !bytes.Equal(response.Result.(json.RawMessage), templates.JSON()) {
		t.Fatal("a caller mutated the pinned registry")
	}
	if result := evmQueryResponse(router, MethodGetEVMTemplateRegistry, `[{}]`); result.Error == nil || result.Error.Code != CodeInvalidParams {
		t.Fatal("registry accepted unexpected parameters")
	}
}

type evmForwardMock struct {
	method string
	params json.RawMessage
	result json.RawMessage
	rpcErr *Error
	err    error
}

func (backend *evmForwardMock) ForwardPublicRPC(_ context.Context, method string, params json.RawMessage) (json.RawMessage, *Error, error) {
	backend.method = method
	backend.params = append(json.RawMessage(nil), params...)
	return backend.result, backend.rpcErr, backend.err
}

func TestEVMPublicForwardRoutingPreservesMethodParamsAndError(t *testing.T) {
	for _, method := range []string{MethodGetEVMRealm, MethodCallEVM, MethodGetEVMCode, MethodGetEVMTemplateRegistry} {
		backend := &evmForwardMock{result: json.RawMessage(`{"height":42,"commitment":"finalized"}`)}
		router := NewRouter()
		RegisterPublicForwardHandlers(router, backend)
		params := `[{"program":"p","state":"s"}]`
		if method == MethodGetEVMTemplateRegistry {
			params = `[]`
		}
		response := evmQueryResponse(router, method, params)
		if response.Error != nil || backend.method != method || !bytes.Equal(backend.params, []byte(params)) || !bytes.Equal(response.Result.(json.RawMessage), backend.result) {
			t.Fatal("forwarded query was rewritten")
		}
		backend.rpcErr = invalidParamsError("upstream rejected")
		if response := evmQueryResponse(router, method, params); response.Error != backend.rpcErr {
			t.Fatal("upstream RPC error was swallowed")
		}
		backend.rpcErr = nil
		backend.err = errors.New("upstream unavailable")
		if response := evmQueryResponse(router, method, params); response.Error == nil || response.Error.Code != CodeInternalError {
			t.Fatal("transport error was swallowed")
		}
		if response := evmQueryResponse(router, MethodTreasuryTransfer, `[]`); response.Error == nil || response.Error.Code != CodeMethodNotFound {
			t.Fatal("public forward exposed an unsigned treasury transfer")
		}
	}
}
