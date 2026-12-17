package strictjson

import (
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
)

var unmarshalType = reflect.TypeOf((*json.Unmarshaler)(nil)).Elem()

// encoding/json accepts case variants of struct fields. Operator and protocol
// input must use exact declared names, otherwise Chain_ID and chain_id could
// overwrite the same field while evading duplicate-key detection.
func exactFields(data []byte, t reflect.Type) error {
	if t == nil {
		return nil
	}
	if reflect.PointerTo(t).Implements(unmarshalType) || t.Implements(unmarshalType) {
		return nil
	}
	for t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	switch t.Kind() {
	case reflect.Struct:
		var object map[string]json.RawMessage
		if err := json.Unmarshal(data, &object); err != nil {
			return err
		}
		fields := make(map[string]reflect.Type)
		collectJSONFields(t, fields)
		for key, value := range object {
			field, ok := fields[key]
			if !ok {
				return fmt.Errorf("json: unknown or noncanonical field %q", key)
			}
			if err := exactFields(value, field); err != nil {
				return fmt.Errorf("json field %s: %w", key, err)
			}
		}
	case reflect.Slice, reflect.Array:
		if t.Elem().Kind() == reflect.Uint8 {
			return nil
		}
		var values []json.RawMessage
		if err := json.Unmarshal(data, &values); err != nil {
			return err
		}
		for _, value := range values {
			if err := exactFields(value, t.Elem()); err != nil {
				return err
			}
		}
	case reflect.Map:
		var object map[string]json.RawMessage
		if err := json.Unmarshal(data, &object); err != nil {
			return err
		}
		for _, value := range object {
			if err := exactFields(value, t.Elem()); err != nil {
				return err
			}
		}
	}
	return nil
}
func collectJSONFields(t reflect.Type, fields map[string]reflect.Type) {
	for i := 0; i < t.NumField(); i++ {
		f := t.Field(i)
		if !f.IsExported() {
			continue
		}
		name := strings.Split(f.Tag.Get("json"), ",")[0]
		if name == "-" {
			continue
		}
		if f.Anonymous && name == "" {
			base := f.Type
			for base.Kind() == reflect.Pointer {
				base = base.Elem()
			}
			if base.Kind() == reflect.Struct {
				collectJSONFields(base, fields)
				continue
			}
		}
		if name == "" {
			name = f.Name
		}
		fields[name] = f.Type
	}
}
