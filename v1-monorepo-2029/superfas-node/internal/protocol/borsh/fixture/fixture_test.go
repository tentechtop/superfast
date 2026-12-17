package fixture

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"superfast.local/node/internal/protocol/borsh"
)

func TestFixtureLargeIntegerNeverUsesFloat(t *testing.T) {
	var value any
	if err := decodeJSON([]byte(`{"decimal":"9007199254740993"}`), &value); err != nil {
		t.Fatal(err)
	}
	converted, err := valueFrom(borsh.Schema{Kind: "u64"}, value)
	if err != nil || converted != uint64(9007199254740993) {
		t.Fatalf("large integer lost precision: %v %v", converted, err)
	}
	for _, raw := range []string{`{"decimal":"01"}`, `{"decimal":"1e3"}`, `{"decimal":"18446744073709551616"}`, `{"decimal":9007199254740993}`} {
		if err := decodeJSON([]byte(raw), &value); err != nil {
			t.Fatal(err)
		}
		if _, err := valueFrom(borsh.Schema{Kind: "u64"}, value); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
}

func TestFixtureRejectionsAreClassified(t *testing.T) {
	for _, item := range []struct {
		row  Case
		want string
	}{
		{Case{ID: "bad-decimal", Schema: json.RawMessage(`"u64"`), Value: json.RawMessage(`{"decimal":"01"}`), Operation: "encode"}, "fixture_adaptation"},
		{Case{ID: "bad-wire-tag", Schema: json.RawMessage(`"bool"`), Hex: "02", Operation: "decode"}, "native_codec"},
	} {
		row := evaluate(item.row, true)
		if row.Result != "passed" || row.RejectionClass != item.want {
			t.Fatalf("wrong rejection class: %+v", row)
		}
	}
	for _, item := range []struct{ id, raw string }{
		{"lone-high-surrogate", `"\ud800"`},
		{"lone-low-surrogate", `"\udc00"`},
		{"high-followed-by-ascii", `"\ud800A"`},
	} {
		row := evaluate(Case{ID: item.id, Schema: json.RawMessage(`"string"`), Value: json.RawMessage(item.raw), Operation: "encode", ErrorCode: "SURROGATE"}, true)
		if row.Result != "not_applicable" {
			t.Fatal(row)
		}
		if row = evaluate(Case{ID: item.id}, true); row.Result != "failed" {
			t.Fatalf("exception accepted missing fields: %+v", row)
		}
	}
	for _, item := range []Case{
		{ID: "unknown", Operation: "surprise", Schema: json.RawMessage(`"unsupported"`)},
		{ID: "lone-high-surrogate", Operation: "encode", Schema: json.RawMessage(`"bool"`), Value: json.RawMessage(`true`), ErrorCode: "SURROGATE"},
	} {
		if row := evaluate(item, true); row.Result != "failed" {
			t.Fatalf("invalid fixture metadata falsely passed: %+v", row)
		}
	}
}

func TestFixtureRejectsFalseMetadataAndTrailingDocument(t *testing.T) {
	for _, raw := range []string{
		`{"format":"superfast.f2.python-derived.v1","seed":20261012,"cases":[]}`,
		`{"format":"superfast.f2.python-derived.v1","seed":20261012,"cases":[{"id":"x","schema":"unit","value":null,"hex":""},{"id":"x","schema":"unit","value":null,"hex":""}]}`,
		`{"format":"superfast.f2.python-derived.v1","seed":20261012,"cases":[{"id":"x","schema":"unit","value":null,"hex":"","unknown":true}]}`,
		`{"format":"unknown"} {}`,
	} {
		file := filepath.Join(t.TempDir(), "fixture.json")
		if err := os.WriteFile(file, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := RunFile(file); err == nil {
			t.Fatalf("accepted invalid document %s", raw)
		}
	}
}

func TestFixtureLiteralBytesAndFailureAreReal(t *testing.T) {
	file := filepath.Join(t.TempDir(), "fixture.json")
	for _, hex := range []string{"0100000000002000", "0200000000002000"} {
		raw := `{"format":"superfast.f2.python-derived.v1","seed":20261012,"cases":[{"id":"x","schema":"u64","value":{"decimal":"9007199254740993"},"hex":"` + hex + `"}]}`
		if err := os.WriteFile(file, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		report, err := RunFile(file)
		if err != nil {
			t.Fatal(err)
		}
		want := "passed"
		if hex[0:2] == "02" {
			want = "failed"
		}
		if report.Result != want || len(report.Rows) != 1 {
			t.Fatalf("false vector outcome %+v", report)
		}
	}
}
