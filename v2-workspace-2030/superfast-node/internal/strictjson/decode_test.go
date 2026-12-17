package strictjson

import (
	"strings"
	"testing"
)

func TestDecodeAmbiguousConfiguration(t *testing.T) {
	type config struct {
		Supply uint64 `json:"supply"`
		Child  *struct {
			Enabled bool `json:"enabled"`
		} `json:"child"`
	}
	for _, input := range []string{
		`{"supply":1,"supply":2}`, `{"supply":1,"\u0073upply":2}`,
		`{"supply":1,"child":{"enabled":true,"enabled":false}}`,
		`{"suply":1}`, `{"child":{"enable":true}}`, `{} {}`,
		strings.Repeat("[", 70) + strings.Repeat("]", 70), strings.Repeat(" ", MaxConfigBytes+1),
	} {
		var dst config
		if err := Decode([]byte(input), &dst); err == nil {
			t.Fatalf("accepted %.100s", input)
		}
	}
	var dst config
	if err := Decode([]byte(`{"supply":10000000000000000000,"child":{"enabled":true}}`), &dst); err != nil {
		t.Fatal(err)
	}
	if dst.Supply != 10_000_000_000_000_000_000 || !dst.Child.Enabled {
		t.Fatal("lost exact configuration values")
	}
}
