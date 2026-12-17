package rpc

import (
	"encoding/json"
	"testing"
)

func TestRemovedPrivacyMethodIsUnknownOnAllRouters(t *testing.T) {
	for name, router := range map[string]*Router{
		"default": NewDefaultRouter(testLedgerBackend{}),
		"public":  NewPublicRouter(testPublicBackend{}),
	} {
		t.Run(name, func(t *testing.T) {
			response := postJSONRPC(t, NewServer(ServerConfig{}, router), `{"jsonrpc":"2.0","id":1,"method":"getShieldedPool","params":[]}`)
			var decoded Response
			if err := json.Unmarshal(response.Body.Bytes(), &decoded); err != nil {
				t.Fatal(err)
			}
			if decoded.Error == nil || decoded.Error.Code != -32601 {
				t.Fatalf("removed method must be unknown, got %+v", decoded)
			}
		})
	}
}
