// Package borsh implements the bounded primitive subset in encoding-primitives.md.
// It is a draft codec, not a message protocol or a network/ledger implementation.
package borsh

import (
	"encoding/binary"
	"fmt"
	"unicode/utf8"
)

const Version = "0.1.0"

// Schema selects one supported primitive or one option/enum layer around a leaf.
// Unused fields must be zero/nil. Fixedbytes permits a zero Length.
type Schema struct {
	Kind     string
	Length   uint32
	Value    *Schema
	Variants []Schema
}

// UInt128 is an unsigned integer split into native low and high 64-bit limbs.
type UInt128 struct {
	Lo uint64
	Hi uint64
}

// Some distinguishes a present unit value (Some{nil}) from None (nil).
type Some struct {
	Value any
}

type EnumValue struct {
	Index uint8
	Value any
}

// Limits contains explicit per-call budgets; its zero value is not defaults.
// Every byte budget may be zero. MaxEnumVariants must be in [1, 64].
type Limits struct {
	MaxInputBytes      uint32
	MaxOutputBytes     uint32
	MaxCollectionBytes uint32
	MaxStringBytes     uint32
	MaxFixedBytes      uint32
	MaxEnumVariants    uint32
}

// DefaultLimits returns the reference hard caps by value, with no mutable globals.
// These are codec budgets, not production-chain resource parameters.
func DefaultLimits() Limits {
	return Limits{65536, 65536, 16384, 8192, 16384, 64}
}

// Error provides a stable Code and contextual text without dumping input values.
type Error struct {
	Code   string
	Detail string
}

func (e *Error) Error() string {
	return fmt.Sprintf("borsh %s: %s", e.Code, e.Detail)
}

func failure(code, detail string) error {
	return &Error{Code: code, Detail: detail}
}

func validateLimits(l Limits) error {
	h := DefaultLimits()
	if l.MaxInputBytes > h.MaxInputBytes || l.MaxOutputBytes > h.MaxOutputBytes ||
		l.MaxCollectionBytes > h.MaxCollectionBytes || l.MaxStringBytes > h.MaxStringBytes ||
		l.MaxFixedBytes > h.MaxFixedBytes || l.MaxEnumVariants > h.MaxEnumVariants || l.MaxEnumVariants == 0 {
		return failure("LIMIT_CONFIG", "budgets must not exceed hard caps; enum budget must be positive")
	}
	return nil
}

func validateSchema(s Schema, l Limits, leafOnly bool) error {
	switch s.Kind {
	case "unit", "bool", "u8", "u16", "u32", "u64", "u128", "bytes", "string":
		if s.Length != 0 || s.Value != nil || s.Variants != nil {
			return failure("SCHEMA", "primitive has unused fields")
		}
	case "fixedbytes":
		if s.Length > l.MaxFixedBytes || s.Value != nil || s.Variants != nil {
			return failure("SCHEMA", "fixedbytes length or fields are invalid")
		}
	case "option":
		if leafOnly || s.Length != 0 || s.Value == nil || s.Variants != nil {
			return failure("SCHEMA", "option requires exactly one leaf")
		}
		return validateSchema(*s.Value, l, true)
	case "enum":
		if leafOnly || s.Length != 0 || s.Value != nil || len(s.Variants) == 0 || uint64(len(s.Variants)) > uint64(l.MaxEnumVariants) {
			return failure("SCHEMA", "enum requires a bounded nonempty leaf list")
		}
		for _, variant := range s.Variants {
			if err := validateSchema(variant, l, true); err != nil {
				return err
			}
		}
	default:
		return failure("SCHEMA", "unsupported kind")
	}
	return nil
}

// Encode checks native types, schema and all budgets before allocating its result.
// It never mutates the caller's value, schema or limits.
func Encode(schema Schema, value any, limits Limits) ([]byte, error) {
	if err := validateLimits(limits); err != nil {
		return nil, err
	}
	if err := validateSchema(schema, limits, false); err != nil {
		return nil, err
	}
	size, err := encodedSize(schema, value, limits)
	if err != nil {
		return nil, err
	}
	if size > uint64(limits.MaxOutputBytes) {
		return nil, failure("LIMIT_OUTPUT", "encoded object exceeds output budget")
	}
	out := make([]byte, int(size))
	writeValue(schema, value, out)
	return out, nil
}

func encodedSize(s Schema, value any, l Limits) (uint64, error) {
	switch s.Kind {
	case "unit":
		if value != nil {
			return 0, failure("TYPE", "unit requires nil")
		}
		return 0, nil
	case "bool":
		if _, ok := value.(bool); !ok {
			return 0, failure("TYPE", "bool requires bool")
		}
		return 1, nil
	case "u8":
		if _, ok := value.(uint8); !ok {
			return 0, failure("TYPE", "u8 requires uint8")
		}
		return 1, nil
	case "u16":
		if _, ok := value.(uint16); !ok {
			return 0, failure("TYPE", "u16 requires uint16")
		}
		return 2, nil
	case "u32":
		if _, ok := value.(uint32); !ok {
			return 0, failure("TYPE", "u32 requires uint32")
		}
		return 4, nil
	case "u64":
		if _, ok := value.(uint64); !ok {
			return 0, failure("TYPE", "u64 requires uint64")
		}
		return 8, nil
	case "u128":
		if _, ok := value.(UInt128); !ok {
			return 0, failure("TYPE", "u128 requires UInt128")
		}
		return 16, nil
	case "bytes", "fixedbytes":
		v, ok := value.([]byte)
		if !ok {
			return 0, failure("TYPE", "byte value requires []byte")
		}
		if s.Kind == "fixedbytes" {
			if uint64(len(v)) != uint64(s.Length) {
				return 0, failure("RANGE", "fixedbytes value has the wrong length")
			}
			return uint64(len(v)), nil
		}
		if uint64(len(v)) > uint64(l.MaxCollectionBytes) {
			return 0, failure("LIMIT_COLLECTION", "bytes exceed content budget")
		}
		return 4 + uint64(len(v)), nil
	case "string":
		v, ok := value.(string)
		if !ok {
			return 0, failure("TYPE", "string requires string")
		}
		if uint64(len(v)) > uint64(l.MaxStringBytes) {
			return 0, failure("LIMIT_STRING", "string exceeds UTF-8 byte budget")
		}
		if !utf8.ValidString(v) {
			return 0, failure("UTF8", "string is not valid UTF-8")
		}
		return 4 + uint64(len(v)), nil
	case "option":
		if value == nil {
			return 1, nil
		}
		v, ok := value.(Some)
		if !ok {
			return 0, failure("TYPE", "option requires nil or Some")
		}
		size, err := encodedSize(*s.Value, v.Value, l)
		return 1 + size, err
	case "enum":
		v, ok := value.(EnumValue)
		if !ok {
			return 0, failure("TYPE", "enum requires EnumValue")
		}
		if int(v.Index) >= len(s.Variants) {
			return 0, failure("TAG", "enum index is outside its schema")
		}
		size, err := encodedSize(s.Variants[v.Index], v.Value, l)
		return 1 + size, err
	}
	panic("borsh: encodedSize reached an unvalidated schema")
}

// writeValue runs only after the entire value has passed encodedSize.
func writeValue(s Schema, value any, out []byte) {
	switch s.Kind {
	case "unit":
	case "bool":
		if value.(bool) {
			out[0] = 1
		}
	case "u8":
		out[0] = value.(uint8)
	case "u16":
		binary.LittleEndian.PutUint16(out, value.(uint16))
	case "u32":
		binary.LittleEndian.PutUint32(out, value.(uint32))
	case "u64":
		binary.LittleEndian.PutUint64(out, value.(uint64))
	case "u128":
		v := value.(UInt128)
		binary.LittleEndian.PutUint64(out[:8], v.Lo)
		binary.LittleEndian.PutUint64(out[8:], v.Hi)
	case "bytes":
		v := value.([]byte)
		binary.LittleEndian.PutUint32(out, uint32(len(v)))
		copy(out[4:], v)
	case "fixedbytes":
		copy(out, value.([]byte))
	case "string":
		v := value.(string)
		binary.LittleEndian.PutUint32(out, uint32(len(v)))
		copy(out[4:], v)
	case "option":
		if value != nil {
			out[0] = 1
			writeValue(*s.Value, value.(Some).Value, out[1:])
		}
	case "enum":
		v := value.(EnumValue)
		out[0] = v.Index
		writeValue(s.Variants[v.Index], v.Value, out[1:])
	}
}

// Decode requires exactly one complete object. Returned bytes do not alias input.
// Payload length and validity are checked before allocating returned byte/string values.
func Decode(schema Schema, input []byte, limits Limits) (any, error) {
	if err := validateLimits(limits); err != nil {
		return nil, err
	}
	if err := validateSchema(schema, limits, false); err != nil {
		return nil, err
	}
	if uint64(len(input)) > uint64(limits.MaxInputBytes) {
		return nil, failure("LIMIT_INPUT", "complete input exceeds input budget")
	}
	r := reader{input: input}
	v, err := r.readValue(schema, limits)
	if err != nil {
		return nil, err
	}
	if r.offset != len(input) {
		return nil, failure("TRAILING", "data remains after the complete object")
	}
	return materialize(v), nil
}

type reader struct {
	input  []byte
	offset int
}

func (r *reader) take(size uint32) ([]byte, error) {
	if uint64(size) > uint64(len(r.input)-r.offset) {
		return nil, failure("TRUNCATED", "field or payload is incomplete")
	}
	start := r.offset
	r.offset += int(size)
	return r.input[start:r.offset], nil
}

// rawString delays conversion/allocation until successful complete consumption.
type rawString []byte

func (r *reader) readValue(s Schema, l Limits) (any, error) {
	switch s.Kind {
	case "unit":
		return nil, nil
	case "bool", "u8":
		b, err := r.take(1)
		if err != nil {
			return nil, err
		}
		if s.Kind == "u8" {
			return uint8(b[0]), nil
		}
		if b[0] > 1 {
			return nil, failure("TAG", "bool tag must be zero or one")
		}
		return b[0] == 1, nil
	case "u16":
		b, err := r.take(2)
		if err != nil {
			return nil, err
		}
		return binary.LittleEndian.Uint16(b), nil
	case "u32":
		b, err := r.take(4)
		if err != nil {
			return nil, err
		}
		return binary.LittleEndian.Uint32(b), nil
	case "u64":
		b, err := r.take(8)
		if err != nil {
			return nil, err
		}
		return binary.LittleEndian.Uint64(b), nil
	case "u128":
		b, err := r.take(16)
		if err != nil {
			return nil, err
		}
		return UInt128{Lo: binary.LittleEndian.Uint64(b[:8]), Hi: binary.LittleEndian.Uint64(b[8:])}, nil
	case "bytes", "string":
		prefix, err := r.take(4)
		if err != nil {
			return nil, err
		}
		size := binary.LittleEndian.Uint32(prefix)
		cap := l.MaxCollectionBytes
		code := "LIMIT_COLLECTION"
		if s.Kind == "string" {
			cap, code = l.MaxStringBytes, "LIMIT_STRING"
		}
		if size > cap {
			return nil, failure(code, "declared payload exceeds content budget")
		}
		b, err := r.take(size)
		if err != nil {
			return nil, err
		}
		if s.Kind == "string" {
			if !utf8.Valid(b) {
				return nil, failure("UTF8", "payload is not valid UTF-8")
			}
			return rawString(b), nil
		}
		return b, nil
	case "fixedbytes":
		return r.take(s.Length)
	case "option", "enum":
		b, err := r.take(1)
		if err != nil {
			return nil, err
		}
		if s.Kind == "option" {
			if b[0] == 0 {
				return nil, nil
			}
			if b[0] != 1 {
				return nil, failure("TAG", "option tag must be zero or one")
			}
			v, err := r.readValue(*s.Value, l)
			if err != nil {
				return nil, err
			}
			return Some{Value: v}, nil
		}
		if int(b[0]) >= len(s.Variants) {
			return nil, failure("TAG", "enum tag is outside its schema")
		}
		v, err := r.readValue(s.Variants[b[0]], l)
		if err != nil {
			return nil, err
		}
		return EnumValue{Index: b[0], Value: v}, nil
	}
	panic("borsh: readValue reached an unvalidated schema")
}

func materialize(value any) any {
	switch v := value.(type) {
	case []byte:
		out := make([]byte, len(v))
		copy(out, v)
		return out
	case rawString:
		return string(v)
	case Some:
		return Some{Value: materialize(v.Value)}
	case EnumValue:
		return EnumValue{Index: v.Index, Value: materialize(v.Value)}
	default:
		return value
	}
}
