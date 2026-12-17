// Package strictjson decodes operator configuration without ambiguous keys.
package strictjson

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"reflect"
)

const MaxConfigBytes = 1 << 20
const maxDepth = 64

// Decode rejects duplicate keys, unknown fields, trailing values and excessive
// nesting. Numbers retain their exact spelling.
func Decode(data []byte, dst any) error {
	return DecodeLimit(data, dst, MaxConfigBytes)
}

// DecodeLimit applies the same ambiguity checks under a caller's byte budget.
func DecodeLimit(data []byte, dst any, limit int64) error {
	if limit <= 0 || int64(len(data)) > limit {
		return fmt.Errorf("json: input exceeds %d bytes", limit)
	}
	scan := json.NewDecoder(bytes.NewReader(data))
	scan.UseNumber()
	if err := value(scan, 0); err != nil {
		return err
	}
	if _, err := scan.Token(); err != io.EOF {
		return fmt.Errorf("json: trailing data")
	}
	if err := exactFields(data, reflect.TypeOf(dst)); err != nil {
		return err
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	return decoder.Decode(dst)
}

func value(decoder *json.Decoder, depth int) error {
	if depth > maxDepth {
		return fmt.Errorf("json: nesting exceeds %d levels", maxDepth)
	}
	t, err := decoder.Token()
	if err != nil {
		return err
	}
	delimiter, ok := t.(json.Delim)
	if !ok {
		return nil
	}
	switch delimiter {
	case '{':
		keys := make(map[string]struct{})
		for decoder.More() {
			keyToken, err := decoder.Token()
			if err != nil {
				return err
			}
			key, ok := keyToken.(string)
			if !ok {
				return fmt.Errorf("json: expected object key")
			}
			if _, exists := keys[key]; exists {
				return fmt.Errorf("json: duplicate key %q", key)
			}
			keys[key] = struct{}{}
			if err := value(decoder, depth+1); err != nil {
				return err
			}
		}
	case '[':
		for decoder.More() {
			if err := value(decoder, depth+1); err != nil {
				return err
			}
		}
	default:
		return fmt.Errorf("json: unexpected delimiter %q", delimiter)
	}
	_, err = decoder.Token()
	return err
}
