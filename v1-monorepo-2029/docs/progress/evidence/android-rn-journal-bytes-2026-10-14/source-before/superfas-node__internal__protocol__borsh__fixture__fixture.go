// Package fixture adapts controlled offline JSON vectors. It is not a wire decoder.
package fixture

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"os"
	"strconv"
	"strings"

	"superfast.local/node/internal/protocol/borsh"
)

const Version = "0.1.0"
const fileLimit = 1024 * 1024

type Case struct {
	ID        string          `json:"id"`
	Schema    json.RawMessage `json:"schema"`
	Value     json.RawMessage `json:"value"`
	Hex       string          `json:"hex"`
	Limits    json.RawMessage `json:"limits,omitempty"`
	Operation string          `json:"operation,omitempty"`
	ErrorCode string          `json:"errorCode,omitempty"`
}
type document struct {
	Format  string `json:"format"`
	Version string `json:"version,omitempty"`
	Seed    uint32 `json:"seed,omitempty"`
	Valid   []Case `json:"valid,omitempty"`
	Invalid []Case `json:"invalid,omitempty"`
	Cases   []Case `json:"cases,omitempty"`
}
type Row struct {
	ID             string `json:"id"`
	Kind           string `json:"kind"`
	Result         string `json:"result"`
	RejectionClass string `json:"rejectionClass,omitempty"`
	ActualCode     string `json:"actualCode,omitempty"`
	Detail         string `json:"detail,omitempty"`
	ActualHex      string `json:"actualHex,omitempty"`
}
type Counts struct {
	Valid              int `json:"valid"`
	Invalid            int `json:"invalid"`
	Passed             int `json:"passed"`
	Failed             int `json:"failed"`
	NotApplicable      int `json:"notApplicable"`
	CodecRejected      int `json:"codecRejected"`
	AdaptationRejected int `json:"adaptationRejected"`
}
type Report struct {
	Result         string `json:"result"`
	ActualExitCode int    `json:"actualExitCode"`
	Version        string `json:"version"`
	Format         string `json:"format"`
	InputSHA256    string `json:"inputSHA256"`
	Scope          string `json:"scope"`
	Counts         Counts `json:"counts"`
	Rows           []Row  `json:"rows"`
}

func decodeJSON(raw []byte, target any) error {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		return err
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return fmt.Errorf("trailing JSON data")
	}
	return nil
}
func object(value any, keys ...string) (map[string]any, error) {
	items, ok := value.(map[string]any)
	if !ok || len(items) != len(keys) {
		return nil, fmt.Errorf("exact fixture fields required")
	}
	for _, key := range keys {
		if _, ok := items[key]; !ok {
			return nil, fmt.Errorf("missing fixture field %s", key)
		}
	}
	return items, nil
}
func unsigned(value any, bits int) (uint64, error) {
	number, ok := value.(json.Number)
	if !ok {
		return 0, fmt.Errorf("integer fixture required")
	}
	text := number.String()
	if text == "" || (len(text) > 1 && text[0] == '0') {
		return 0, fmt.Errorf("canonical nonnegative integer required")
	}
	for _, c := range text {
		if c < '0' || c > '9' {
			return 0, fmt.Errorf("integer fixture syntax")
		}
	}
	return strconv.ParseUint(text, 10, bits)
}
func schemaFrom(value any, depth int) (borsh.Schema, error) {
	if depth > 1 {
		return borsh.Schema{}, fmt.Errorf("fixture schema depth")
	}
	if kind, ok := value.(string); ok {
		return borsh.Schema{Kind: kind}, nil
	}
	items, ok := value.(map[string]any)
	if !ok {
		return borsh.Schema{}, fmt.Errorf("fixture schema type")
	}
	kind, ok := items["type"].(string)
	if !ok {
		return borsh.Schema{}, fmt.Errorf("fixture schema kind")
	}
	switch kind {
	case "fixedbytes":
		items, err := object(value, "type", "length")
		if err != nil {
			return borsh.Schema{}, err
		}
		length, err := unsigned(items["length"], 32)
		return borsh.Schema{Kind: kind, Length: uint32(length)}, err
	case "option":
		items, err := object(value, "type", "value")
		if err != nil {
			return borsh.Schema{}, err
		}
		child, err := schemaFrom(items["value"], depth+1)
		return borsh.Schema{Kind: kind, Value: &child}, err
	case "enum":
		items, err := object(value, "type", "variants")
		if err != nil {
			return borsh.Schema{}, err
		}
		variants, ok := items["variants"].([]any)
		if !ok || len(variants) > 64 {
			return borsh.Schema{}, fmt.Errorf("fixture enum bounds")
		}
		out := borsh.Schema{Kind: kind, Variants: make([]borsh.Schema, len(variants))}
		for index, item := range variants {
			out.Variants[index], err = schemaFrom(item, depth+1)
			if err != nil {
				return borsh.Schema{}, err
			}
		}
		return out, nil
	default:
		return borsh.Schema{}, fmt.Errorf("unsupported fixture object schema")
	}
}
func limitsFrom(raw json.RawMessage) (borsh.Limits, error) {
	limits := borsh.DefaultLimits()
	if len(raw) == 0 {
		return limits, nil
	}
	var value any
	if err := decodeJSON(raw, &value); err != nil {
		return limits, err
	}
	items, ok := value.(map[string]any)
	if !ok || len(items) > 6 {
		return limits, fmt.Errorf("fixture limits object")
	}
	for key, item := range items {
		n, err := unsigned(item, 32)
		if err != nil {
			return limits, err
		}
		switch key {
		case "maxInputBytes":
			limits.MaxInputBytes = uint32(n)
		case "maxOutputBytes":
			limits.MaxOutputBytes = uint32(n)
		case "maxCollectionBytes":
			limits.MaxCollectionBytes = uint32(n)
		case "maxStringBytes":
			limits.MaxStringBytes = uint32(n)
		case "maxFixedBytes":
			limits.MaxFixedBytes = uint32(n)
		case "maxEnumVariants":
			limits.MaxEnumVariants = uint32(n)
		default:
			return limits, fmt.Errorf("unknown fixture limit")
		}
	}
	return limits, nil
}
func hexBytes(text string, cap int) ([]byte, error) {
	if len(text) > cap*2 || len(text)%2 != 0 || text != strings.ToLower(text) {
		return nil, fmt.Errorf("hex fixture bound or syntax")
	}
	return hex.DecodeString(text)
}
func valueFrom(schema borsh.Schema, value any) (any, error) {
	switch schema.Kind {
	case "u8", "u16", "u32":
		bits := map[string]int{"u8": 8, "u16": 16, "u32": 32}[schema.Kind]
		n, err := unsigned(value, bits)
		if err != nil {
			return nil, err
		}
		switch bits {
		case 8:
			return uint8(n), nil
		case 16:
			return uint16(n), nil
		default:
			return uint32(n), nil
		}
	case "u64", "u128":
		items, err := object(value, "decimal")
		if err != nil {
			return nil, err
		}
		text, ok := items["decimal"].(string)
		if !ok || len(text) == 0 || len(text) > 39 || (len(text) > 1 && text[0] == '0') {
			return nil, fmt.Errorf("decimal fixture syntax/bound")
		}
		for _, c := range text {
			if c < '0' || c > '9' {
				return nil, fmt.Errorf("decimal fixture syntax")
			}
		}
		n, ok := new(big.Int).SetString(text, 10)
		if !ok {
			return nil, fmt.Errorf("decimal fixture parse")
		}
		if schema.Kind == "u64" {
			if n.BitLen() > 64 {
				return nil, fmt.Errorf("u64 fixture range")
			}
			return n.Uint64(), nil
		}
		if n.BitLen() > 128 {
			return nil, fmt.Errorf("u128 fixture range")
		}
		return borsh.UInt128{Lo: n.Uint64(), Hi: new(big.Int).Rsh(new(big.Int).Set(n), 64).Uint64()}, nil
	case "bytes", "fixedbytes":
		items, err := object(value, "hexBytes")
		if err != nil {
			return nil, err
		}
		text, ok := items["hexBytes"].(string)
		if !ok {
			return nil, fmt.Errorf("hex fixture required")
		}
		return hexBytes(text, 16384)
	case "option":
		if value == nil {
			return nil, nil
		}
		items, err := object(value, "some")
		if err != nil {
			return nil, err
		}
		if schema.Value == nil {
			return nil, fmt.Errorf("option schema absent")
		}
		child, err := valueFrom(*schema.Value, items["some"])
		return borsh.Some{Value: child}, err
	case "enum":
		items, err := object(value, "index", "value")
		if err != nil {
			return nil, err
		}
		index, err := unsigned(items["index"], 8)
		if err != nil {
			return nil, err
		}
		if int(index) >= len(schema.Variants) {
			return borsh.EnumValue{Index: uint8(index), Value: nil}, nil
		}
		child, err := valueFrom(schema.Variants[index], items["value"])
		return borsh.EnumValue{Index: uint8(index), Value: child}, err
	default:
		return value, nil
	}
}
func jsonValue(value any) any {
	switch item := value.(type) {
	case uint64:
		return map[string]any{"decimal": strconv.FormatUint(item, 10)}
	case borsh.UInt128:
		n := new(big.Int).Lsh(new(big.Int).SetUint64(item.Hi), 64)
		n.Or(n, new(big.Int).SetUint64(item.Lo))
		return map[string]any{"decimal": n.String()}
	case []byte:
		return map[string]any{"hexBytes": hex.EncodeToString(item)}
	case borsh.Some:
		return map[string]any{"some": jsonValue(item.Value)}
	case borsh.EnumValue:
		return map[string]any{"index": item.Index, "value": jsonValue(item.Value)}
	default:
		return value
	}
}
func sameJSON(a, b any) bool {
	left, e1 := json.Marshal(a)
	right, e2 := json.Marshal(b)
	return e1 == nil && e2 == nil && bytes.Equal(left, right)
}

func evaluate(c Case, invalid bool) Row {
	row := Row{ID: c.ID, Kind: "valid", Result: "failed"}
	if invalid {
		row.Kind = "invalid"
	}
	if (invalid && c.Operation != "encode" && c.Operation != "decode" && c.Operation != "fromJsonValue") || (!invalid && c.Operation != "" && c.Operation != "encode") {
		row.Detail = "unknown vector operation"
		return row
	}
	var surrogateRaw string
	if invalid {
		switch c.ID {
		case "lone-high-surrogate":
			surrogateRaw = `"\ud800"`
		case "lone-low-surrogate":
			surrogateRaw = `"\udc00"`
		case "high-followed-by-ascii":
			surrogateRaw = `"\ud800A"`
		}
	}
	if surrogateRaw != "" {
		if c.Operation != "encode" || c.ErrorCode != "SURROGATE" || !bytes.Equal(bytes.TrimSpace(c.Schema), []byte(`"string"`)) || !bytes.Equal(bytes.TrimSpace(c.Value), []byte(surrogateRaw)) || c.Hex != "" || len(c.Limits) != 0 {
			row.Detail = "surrogate exception requires exact controlled fixture fields"
			return row
		}
		row.Result = "not_applicable"
		row.Detail = "JS lone UTF16 surrogate is not a Go string value; native invalid UTF8 is tested separately"
		return row
	}
	var wireErr error
	adaptError := func(err error) Row {
		row.Detail = err.Error()
		if invalid {
			row.Result = "passed"
			row.RejectionClass = "fixture_adaptation"
		}
		return row
	}
	var schemaJSON any
	if err := decodeJSON(c.Schema, &schemaJSON); err != nil {
		return adaptError(err)
	}
	schema, err := schemaFrom(schemaJSON, 0)
	if err != nil {
		return adaptError(err)
	}
	limits, err := limitsFrom(c.Limits)
	if err != nil {
		return adaptError(err)
	}
	if invalid && c.Operation == "decode" {
		input, err := hexBytes(c.Hex, 65536)
		if err != nil {
			return adaptError(err)
		}
		_, wireErr = borsh.Decode(schema, input, limits)
	} else {
		var expected any
		if err := decodeJSON(c.Value, &expected); err != nil {
			return adaptError(err)
		}
		value, err := valueFrom(schema, expected)
		if err != nil {
			return adaptError(err)
		}
		if invalid && c.Operation == "fromJsonValue" {
			row.Detail = "fixture adapter accepted invalid fixture"
			return row
		}
		encoded, err := borsh.Encode(schema, value, limits)
		wireErr = err
		if !invalid && err == nil {
			row.ActualHex = hex.EncodeToString(encoded)
			input, err := hexBytes(c.Hex, 65536)
			if err != nil {
				return adaptError(err)
			}
			decoded, err := borsh.Decode(schema, input, limits)
			wireErr = err
			if err == nil && row.ActualHex == c.Hex && sameJSON(jsonValue(decoded), expected) {
				row.Result = "passed"
				return row
			}
			if err == nil {
				row.Detail = "expected literal bytes or directly decoded value differ"
				return row
			}
		}
	}
	if wireErr != nil {
		row.Detail = wireErr.Error()
		var codecErr *borsh.Error
		if invalid && errors.As(wireErr, &codecErr) {
			row.Result = "passed"
			row.RejectionClass = "native_codec"
			row.ActualCode = codecErr.Code
		}
	} else {
		row.Detail = "invalid fixture accepted by native codec"
	}
	return row
}

func RunFile(input string) (Report, error) {
	report := Report{Result: "failed", ActualExitCode: 1, Version: Version, Scope: "Offline fixture adaptation and native primitive byte facts; no JSON wire fallback, signature/network/ledger/native compiler/race/mobile acceptance"}
	file, err := os.Open(input)
	if err != nil {
		return report, err
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, fileLimit+1))
	if err != nil {
		return report, err
	}
	if len(raw) > fileLimit {
		return report, fmt.Errorf("fixture file budget")
	}
	report.InputSHA256 = fmt.Sprintf("%x", sha256.Sum256(raw))
	var doc document
	if err := decodeJSON(raw, &doc); err != nil {
		return report, err
	}
	report.Format = doc.Format
	switch doc.Format {
	case "superfast.f2.literal-vectors.v1":
		if doc.Version != Version || len(doc.Valid) == 0 || len(doc.Invalid) == 0 || len(doc.Cases) != 0 {
			return report, fmt.Errorf("literal fixture metadata")
		}
	case "superfast.f2.python-derived.v1":
		if doc.Seed != 20261012 || len(doc.Cases) == 0 || len(doc.Valid)+len(doc.Invalid) != 0 {
			return report, fmt.Errorf("derived fixture metadata")
		}
		doc.Valid = doc.Cases
	default:
		return report, fmt.Errorf("unknown fixture format")
	}
	if len(doc.Valid)+len(doc.Invalid) > 1000 {
		return report, fmt.Errorf("fixture count budget")
	}
	ids := map[string]bool{}
	for _, c := range append(append([]Case(nil), doc.Valid...), doc.Invalid...) {
		if c.ID == "" || ids[c.ID] {
			return report, fmt.Errorf("duplicate/empty vector id")
		}
		ids[c.ID] = true
	}
	report.Counts.Valid = len(doc.Valid)
	report.Counts.Invalid = len(doc.Invalid)
	for _, group := range []struct {
		cases   []Case
		invalid bool
	}{{doc.Valid, false}, {doc.Invalid, true}} {
		for _, c := range group.cases {
			row := evaluate(c, group.invalid)
			report.Rows = append(report.Rows, row)
			switch row.Result {
			case "passed":
				report.Counts.Passed++
			case "not_applicable":
				report.Counts.NotApplicable++
			default:
				report.Counts.Failed++
			}
			switch row.RejectionClass {
			case "native_codec":
				report.Counts.CodecRejected++
			case "fixture_adaptation":
				report.Counts.AdaptationRejected++
			}
		}
	}
	if report.Counts.Failed == 0 && report.Counts.Passed > 0 {
		report.Result = "passed"
		report.ActualExitCode = 0
	}
	return report, nil
}
