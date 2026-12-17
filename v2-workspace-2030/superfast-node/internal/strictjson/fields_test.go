package strictjson

import (
	"encoding/json"
	"testing"
)

func TestCaseAliasesCannotOverrideFormalFields(t *testing.T) {
	var config struct {
		ChainID    string                     `json:"chain_id"`
		Extensions map[string]json.RawMessage `json:"extensions"`
	}
	for _, input := range []string{`{"CHAIN_ID":"x"}`, `{"chain_id":"x","CHAIN_ID":"y"}`} {
		if err := Decode([]byte(input), &config); err == nil {
			t.Fatal("accepted field alias", input)
		}
	}
	if err := Decode([]byte(`{"chain_id":"x","extensions":{"A":1,"a":2}}`), &config); err != nil {
		t.Fatal("metadata keys must retain case", err)
	}
}
