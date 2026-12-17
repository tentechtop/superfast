package rpc

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

type rewardTemplateTestBackend struct{ testLedgerBackend }

func (rewardTemplateTestBackend) GetRewardState(_ context.Context, program, owner string) (map[string]any, error) {
	return map[string]any{"program": program, "owner": owner, "total_claimed": "9007199254740993"}, nil
}

func TestLegacyTemplateRPCsRejectDeploymentButValidateParametersFirst(t *testing.T) {
	backends := []LedgerBackend{testLedgerBackend{}, stablecoinTestBackend{}, rwaTestBackend{}, marketTestBackend{}, rewardTemplateTestBackend{}}
	for _, backend := range backends {
		for _, router := range []*Router{NewDefaultRouter(backend), NewPublicRouter(backend)} {
			for _, method := range []string{MethodGetStablecoinCapabilities, MethodGetRWACapabilities, MethodGetRewardCapabilities, "getMarketCapabilities"} {
				response := router.Handle(context.Background(), Request{JSONRPC: "2.0", ID: json.RawMessage(`1`), Method: method, Params: json.RawMessage(`[]`)})
				if response.Error == nil || response.Error.Code != CodeMethodUnavailable || !strings.Contains(response.Error.Message, "OVM") || !strings.Contains(response.Error.Message, "Solidity/EVM") {
					t.Fatalf("%s advertised a retired template: %+v", method, response)
				}
				if response.Result != nil {
					t.Fatalf("%s returned deployment bytecode with an unavailable error", method)
				}
				for _, params := range []string{`[1]`, `[null]`, `{}`, `null`, `"wrong"`, `[`} {
					response := router.Handle(context.Background(), Request{JSONRPC: "2.0", ID: json.RawMessage(`2`), Method: method, Params: json.RawMessage(params)})
					if response.Error == nil || response.Error.Code != CodeInvalidParams {
						t.Fatalf("%s %s bypassed original parameter validation: %+v", method, params, response.Error)
					}
				}
			}
		}
	}
}

func TestLegacyRewardStateRemainsReadableWithExactAmounts(t *testing.T) {
	for _, router := range []*Router{NewDefaultRouter(rewardTemplateTestBackend{}), NewPublicRouter(rewardTemplateTestBackend{})} {
		response := router.Handle(context.Background(), Request{JSONRPC: "2.0", ID: json.RawMessage(`1`), Method: MethodGetRewardState, Params: json.RawMessage(`["program","owner"]`)})
		if response.Error != nil {
			t.Fatal(response.Error)
		}
		result, ok := response.Result.(map[string]any)
		if !ok || result["program"] != "program" || result["owner"] != "owner" || result["total_claimed"] != "9007199254740993" {
			t.Fatalf("historical state read changed: %+v", response.Result)
		}
	}
}
