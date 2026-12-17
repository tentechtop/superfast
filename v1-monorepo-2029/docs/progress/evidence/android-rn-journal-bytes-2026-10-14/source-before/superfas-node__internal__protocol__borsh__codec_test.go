package borsh_test

import (
	"bytes"
	"encoding/hex"
	"errors"
	"reflect"
	"strings"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/borsh"
)

func leaf(kind string) borsh.Schema { return borsh.Schema{Kind: kind} }

func option(kind string) borsh.Schema {
	v := leaf(kind)
	return borsh.Schema{Kind: "option", Value: &v}
}

func literal(t *testing.T, text string) []byte {
	t.Helper()
	b, err := hex.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func requireCode(t *testing.T, err error, want string) {
	t.Helper()
	var got *borsh.Error
	if !errors.As(err, &got) || got.Code != want {
		t.Fatalf("error = %v, want code %s", err, want)
	}
}

func TestLiteralBytesAndNativeTypes(t *testing.T) {
	e := borsh.Schema{Kind: "enum", Variants: []borsh.Schema{leaf("unit"), leaf("string"), leaf("u128")}}
	cases := []struct {
		name   string
		schema borsh.Schema
		value  any
		hex    string
	}{
		{"unit", leaf("unit"), nil, ""},
		{"bool-false", leaf("bool"), false, "00"},
		{"bool-true", leaf("bool"), true, "01"},
		{"u8-zero", leaf("u8"), uint8(0), "00"},
		{"u8-max", leaf("u8"), uint8(255), "ff"},
		{"u16-zero", leaf("u16"), uint16(0), "0000"},
		{"u16-little", leaf("u16"), uint16(0x1234), "3412"},
		{"u16-max", leaf("u16"), uint16(65535), "ffff"},
		{"u32-zero", leaf("u32"), uint32(0), "00000000"},
		{"u32-little", leaf("u32"), uint32(0x12345678), "78563412"},
		{"u32-max", leaf("u32"), ^uint32(0), "ffffffff"},
		{"u64-zero", leaf("u64"), uint64(0), "0000000000000000"},
		{"u64-little", leaf("u64"), uint64(0x0123456789abcdef), "efcdab8967452301"},
		{"u64-above-js-safe", leaf("u64"), uint64(9007199254740993), "0100000000002000"},
		{"u64-max", leaf("u64"), ^uint64(0), "ffffffffffffffff"},
		{"u128-zero", leaf("u128"), borsh.UInt128{}, "00000000000000000000000000000000"},
		{"u128-limbs", leaf("u128"), borsh.UInt128{Lo: 0x0123456789abcdef, Hi: 0xfedcba9876543210}, "efcdab89674523011032547698badcfe"},
		{"u128-high-bit", leaf("u128"), borsh.UInt128{Hi: 1 << 63}, "00000000000000000000000000000080"},
		{"u128-max", leaf("u128"), borsh.UInt128{Lo: ^uint64(0), Hi: ^uint64(0)}, "ffffffffffffffffffffffffffffffff"},
		{"bytes-empty", leaf("bytes"), []byte{}, "00000000"},
		{"bytes", leaf("bytes"), []byte{0, 255, 1}, "0300000000ff01"},
		{"fixed-empty", borsh.Schema{Kind: "fixedbytes"}, []byte{}, ""},
		{"fixed", borsh.Schema{Kind: "fixedbytes", Length: 3}, []byte{0, 255, 1}, "00ff01"},
		{"string-empty", leaf("string"), "", "00000000"},
		{"string-ascii", leaf("string"), "A", "0100000041"},
		{"string-nul", leaf("string"), "\x00", "0100000000"},
		{"string-chinese", leaf("string"), "中", "03000000e4b8ad"},
		{"string-non-bmp", leaf("string"), "😀", "04000000f09f9880"},
		{"string-bom", leaf("string"), "\ufeffA", "04000000efbbbf41"},
		{"string-fffd", leaf("string"), "\ufffd", "03000000efbfbd"},
		{"string-nfc", leaf("string"), "é", "02000000c3a9"},
		{"string-nfd", leaf("string"), "e\u0301", "0300000065cc81"},
		{"option-none", option("u16"), nil, "00"},
		{"option-some-u16", option("u16"), borsh.Some{Value: uint16(0x1234)}, "013412"},
		{"option-some-unit", option("unit"), borsh.Some{Value: nil}, "01"},
		{"option-some-bytes", option("bytes"), borsh.Some{Value: []byte{255}}, "0101000000ff"},
		{"enum-unit", e, borsh.EnumValue{Index: 0, Value: nil}, "00"},
		{"enum-string", e, borsh.EnumValue{Index: 1, Value: "中"}, "0103000000e4b8ad"},
		{"enum-u128", e, borsh.EnumValue{Index: 2, Value: borsh.UInt128{Hi: 1}}, "0200000000000000000100000000000000"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			want := literal(t, c.hex)
			got, err := borsh.Encode(c.schema, c.value, borsh.DefaultLimits())
			if err != nil || !bytes.Equal(got, want) {
				t.Fatalf("encode = %x, %v; want literal %x", got, err, want)
			}
			decoded, err := borsh.Decode(c.schema, want, borsh.DefaultLimits())
			if err != nil || !reflect.DeepEqual(decoded, c.value) {
				t.Fatalf("decode literal = %#v (%T), %v; want %#v (%T)", decoded, decoded, err, c.value, c.value)
			}
		})
	}
}

func TestNativeTypeRejection(t *testing.T) {
	type namedU64 uint64
	type namedBytes []byte
	type namedString string
	var pointer *uint8
	var some *borsh.Some
	cases := []struct {
		name   string
		schema borsh.Schema
		value  any
		code   string
	}{
		{"unit-typed-nil", leaf("unit"), pointer, "TYPE"},
		{"bool-number", leaf("bool"), uint8(1), "TYPE"},
		{"u8-int", leaf("u8"), 1, "TYPE"},
		{"u8-negative", leaf("u8"), int8(-1), "TYPE"},
		{"u8-wider", leaf("u8"), uint16(256), "TYPE"},
		{"u16-wider", leaf("u16"), uint32(65536), "TYPE"},
		{"u32-wider", leaf("u32"), uint64(1 << 32), "TYPE"},
		{"u64-float", leaf("u64"), float64(9007199254740992), "TYPE"},
		{"u64-named", leaf("u64"), namedU64(1), "TYPE"},
		{"u128-u64", leaf("u128"), uint64(1), "TYPE"},
		{"u128-pointer", leaf("u128"), &borsh.UInt128{}, "TYPE"},
		{"bytes-nil-interface", leaf("bytes"), nil, "TYPE"},
		{"bytes-string", leaf("bytes"), "00", "TYPE"},
		{"bytes-named", leaf("bytes"), namedBytes{1}, "TYPE"},
		{"string-bytes", leaf("string"), []byte{'A'}, "TYPE"},
		{"string-named", leaf("string"), namedString("A"), "TYPE"},
		{"fixed-wrong-length", borsh.Schema{Kind: "fixedbytes", Length: 2}, []byte{1}, "RANGE"},
		{"option-unwrapped", option("u8"), uint8(1), "TYPE"},
		{"option-typed-nil", option("unit"), some, "TYPE"},
		{"option-bad-leaf", option("bool"), borsh.Some{Value: uint8(1)}, "TYPE"},
		{"enum-index", borsh.Schema{Kind: "enum", Variants: []borsh.Schema{leaf("unit")}}, borsh.EnumValue{Index: 1}, "TAG"},
		{"enum-value", borsh.Schema{Kind: "enum", Variants: []borsh.Schema{leaf("unit")}}, borsh.EnumValue{Value: false}, "TYPE"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			out, err := borsh.Encode(c.schema, c.value, borsh.DefaultLimits())
			requireCode(t, err, c.code)
			if out != nil {
				t.Fatal("rejected encoding returned partial data")
			}
		})
	}
}

func TestSchemaRejection(t *testing.T) {
	u8 := leaf("u8")
	nested := option("u8")
	cyclic := borsh.Schema{Kind: "option"}
	cyclic.Value = &cyclic
	cases := []struct {
		name   string
		schema borsh.Schema
	}{
		{"unknown", leaf("u256")},
		{"empty-kind", borsh.Schema{}},
		{"primitive-length", borsh.Schema{Kind: "u8", Length: 1}},
		{"primitive-value", borsh.Schema{Kind: "u8", Value: &u8}},
		{"primitive-empty-variants", borsh.Schema{Kind: "u8", Variants: []borsh.Schema{}}},
		{"fixed-over-cap", borsh.Schema{Kind: "fixedbytes", Length: 16385}},
		{"fixed-value", borsh.Schema{Kind: "fixedbytes", Value: &u8}},
		{"fixed-variants", borsh.Schema{Kind: "fixedbytes", Variants: []borsh.Schema{}}},
		{"option-missing", borsh.Schema{Kind: "option"}},
		{"option-length", borsh.Schema{Kind: "option", Length: 1, Value: &u8}},
		{"option-variants", borsh.Schema{Kind: "option", Value: &u8, Variants: []borsh.Schema{}}},
		{"option-nested", borsh.Schema{Kind: "option", Value: &nested}},
		{"option-cyclic", cyclic},
		{"enum-empty", borsh.Schema{Kind: "enum"}},
		{"enum-over-cap", borsh.Schema{Kind: "enum", Variants: make([]borsh.Schema, 65)}},
		{"enum-value", borsh.Schema{Kind: "enum", Value: &u8, Variants: []borsh.Schema{u8}}},
		{"enum-length", borsh.Schema{Kind: "enum", Length: 1, Variants: []borsh.Schema{u8}}},
		{"enum-nested", borsh.Schema{Kind: "enum", Variants: []borsh.Schema{nested}}},
		{"enum-invalid-later-leaf", borsh.Schema{Kind: "enum", Variants: []borsh.Schema{leaf("unit"), leaf("unknown")}}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := borsh.Encode(c.schema, nil, borsh.DefaultLimits())
			requireCode(t, err, "SCHEMA")
			_, err = borsh.Decode(c.schema, nil, borsh.DefaultLimits())
			requireCode(t, err, "SCHEMA")
		})
	}
}

func TestDecodeRejection(t *testing.T) {
	cases := []struct {
		name   string
		schema borsh.Schema
		hex    string
		code   string
	}{
		{"unit-trailing", leaf("unit"), "00", "TRAILING"},
		{"bool-tag", leaf("bool"), "02", "TAG"},
		{"bool-tag-ff", leaf("bool"), "ff", "TAG"},
		{"option-tag", option("u8"), "02", "TAG"},
		{"option-none-trailing", option("u8"), "0000", "TRAILING"},
		{"option-some-missing", option("u8"), "01", "TRUNCATED"},
		{"enum-tag", borsh.Schema{Kind: "enum", Variants: []borsh.Schema{leaf("unit")}}, "01", "TAG"},
		{"enum-leaf-missing", borsh.Schema{Kind: "enum", Variants: []borsh.Schema{leaf("u16")}}, "0034", "TRUNCATED"},
		{"bytes-prefix", leaf("bytes"), "000000", "TRUNCATED"},
		{"bytes-payload", leaf("bytes"), "0200000000", "TRUNCATED"},
		{"bytes-trailing", leaf("bytes"), "010000000000", "TRAILING"},
		{"bytes-huge-declaration", leaf("bytes"), "ffffffff", "LIMIT_COLLECTION"},
		{"string-huge-declaration", leaf("string"), "ffffffff", "LIMIT_STRING"},
		{"string-continuation", leaf("string"), "0100000080", "UTF8"},
		{"string-overlong", leaf("string"), "02000000c0af", "UTF8"},
		{"string-surrogate", leaf("string"), "03000000eda080", "UTF8"},
		{"string-over-unicode", leaf("string"), "04000000f4908080", "UTF8"},
		{"string-short-utf8", leaf("string"), "02000000e4b8", "UTF8"},
		{"string-payload", leaf("string"), "03000000e4b8", "TRUNCATED"},
		{"string-trailing", leaf("string"), "0000000000", "TRAILING"},
		{"fixed-short", borsh.Schema{Kind: "fixedbytes", Length: 2}, "00", "TRUNCATED"},
		{"fixed-trailing", borsh.Schema{Kind: "fixedbytes", Length: 1}, "0000", "TRAILING"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			value, err := borsh.Decode(c.schema, literal(t, c.hex), borsh.DefaultLimits())
			requireCode(t, err, c.code)
			if value != nil {
				t.Fatal("rejected decoding returned a partial value")
			}
		})
	}
	for _, c := range []struct {
		kind string
		size int
	}{{"u8", 1}, {"u16", 2}, {"u32", 4}, {"u64", 8}, {"u128", 16}} {
		t.Run("all-truncation-boundaries-"+c.kind, func(t *testing.T) {
			for n := 0; n < c.size; n++ {
				_, err := borsh.Decode(leaf(c.kind), make([]byte, n), borsh.DefaultLimits())
				requireCode(t, err, "TRUNCATED")
			}
			_, err := borsh.Decode(leaf(c.kind), make([]byte, c.size+1), borsh.DefaultLimits())
			requireCode(t, err, "TRAILING")
		})
	}
}

func TestGoStringMustBeUTF8(t *testing.T) {
	for _, value := range []string{"\xff", "\xc0\xaf", "\xed\xa0\x80", "\xed\xbf\xbf", "\xf4\x90\x80\x80", "\xe4\xb8"} {
		_, err := borsh.Encode(leaf("string"), value, borsh.DefaultLimits())
		requireCode(t, err, "UTF8")
	}
}

func TestExplicitBudgets(t *testing.T) {
	t.Run("limits-invalid", func(t *testing.T) {
		cases := []borsh.Limits{
			{MaxInputBytes: 65537, MaxEnumVariants: 1},
			{MaxOutputBytes: 65537, MaxEnumVariants: 1},
			{MaxCollectionBytes: 16385, MaxEnumVariants: 1},
			{MaxStringBytes: 8193, MaxEnumVariants: 1},
			{MaxFixedBytes: 16385, MaxEnumVariants: 1},
			{MaxEnumVariants: 65},
			{},
		}
		for _, limits := range cases {
			_, err := borsh.Encode(leaf("unit"), nil, limits)
			requireCode(t, err, "LIMIT_CONFIG")
			_, err = borsh.Decode(leaf("unit"), nil, limits)
			requireCode(t, err, "LIMIT_CONFIG")
		}
	})
	t.Run("all-byte-budgets-zero", func(t *testing.T) {
		limits := borsh.Limits{MaxEnumVariants: 1}
		out, err := borsh.Encode(leaf("unit"), nil, limits)
		if err != nil || len(out) != 0 {
			t.Fatalf("unit zero output: %x, %v", out, err)
		}
		_, err = borsh.Decode(leaf("unit"), nil, limits)
		if err != nil {
			t.Fatal(err)
		}
		_, err = borsh.Encode(leaf("bool"), false, limits)
		requireCode(t, err, "LIMIT_OUTPUT")
		_, err = borsh.Decode(leaf("bool"), []byte{0}, limits)
		requireCode(t, err, "LIMIT_INPUT")
	})
	t.Run("prefix-output-and-content-separate", func(t *testing.T) {
		limits := borsh.DefaultLimits()
		limits.MaxCollectionBytes, limits.MaxOutputBytes = 2, 5
		_, err := borsh.Encode(leaf("bytes"), []byte{1, 2}, limits)
		requireCode(t, err, "LIMIT_OUTPUT")
		limits.MaxOutputBytes = 6
		out, err := borsh.Encode(leaf("bytes"), []byte{1, 2}, limits)
		if err != nil || !bytes.Equal(out, literal(t, "020000000102")) {
			t.Fatalf("exact total budget: %x, %v", out, err)
		}
		_, err = borsh.Encode(leaf("bytes"), []byte{1, 2, 3}, limits)
		requireCode(t, err, "LIMIT_COLLECTION")
		_, err = borsh.Decode(leaf("bytes"), literal(t, "03000000010203"), limits)
		requireCode(t, err, "LIMIT_COLLECTION")
	})
	t.Run("empty-content-zero", func(t *testing.T) {
		limits := borsh.DefaultLimits()
		limits.MaxCollectionBytes, limits.MaxStringBytes, limits.MaxOutputBytes = 0, 0, 4
		for _, value := range []struct {
			kind string
			data any
		}{{"bytes", []byte(nil)}, {"string", ""}} {
			out, err := borsh.Encode(leaf(value.kind), value.data, limits)
			if err != nil || !bytes.Equal(out, []byte{0, 0, 0, 0}) {
				t.Fatalf("empty %s: %x, %v", value.kind, out, err)
			}
			if _, err = borsh.Decode(leaf(value.kind), out, limits); err != nil {
				t.Fatal(err)
			}
		}
	})
	t.Run("string-byte-not-rune-budget", func(t *testing.T) {
		limits := borsh.DefaultLimits()
		limits.MaxStringBytes = 2
		_, err := borsh.Encode(leaf("string"), "中", limits)
		requireCode(t, err, "LIMIT_STRING")
		_, err = borsh.Decode(leaf("string"), literal(t, "03000000e4b8ad"), limits)
		requireCode(t, err, "LIMIT_STRING")
		limits.MaxStringBytes, limits.MaxOutputBytes = 3, 7
		if _, err = borsh.Encode(leaf("string"), "中", limits); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("fixed-schema-budget", func(t *testing.T) {
		limits := borsh.DefaultLimits()
		limits.MaxFixedBytes = 0
		_, err := borsh.Encode(borsh.Schema{Kind: "fixedbytes", Length: 1}, []byte{0}, limits)
		requireCode(t, err, "SCHEMA")
		if _, err = borsh.Encode(borsh.Schema{Kind: "fixedbytes"}, []byte(nil), limits); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("enum-schema-and-tag-budgets", func(t *testing.T) {
		limits := borsh.DefaultLimits()
		limits.MaxEnumVariants = 1
		schema := borsh.Schema{Kind: "enum", Variants: []borsh.Schema{leaf("unit"), leaf("unit")}}
		_, err := borsh.Decode(schema, []byte{0}, limits)
		requireCode(t, err, "SCHEMA")
		schema.Variants = schema.Variants[:1]
		limits.MaxOutputBytes = 0
		_, err = borsh.Encode(schema, borsh.EnumValue{}, limits)
		requireCode(t, err, "LIMIT_OUTPUT")
	})
	t.Run("input-cap-first-before-payload", func(t *testing.T) {
		limits := borsh.DefaultLimits()
		limits.MaxInputBytes = 3
		_, err := borsh.Decode(leaf("bytes"), literal(t, "ffffffff"), limits)
		requireCode(t, err, "LIMIT_INPUT")
	})
	t.Run("hard-boundaries", func(t *testing.T) {
		limits := borsh.DefaultLimits()
		if _, err := borsh.Encode(leaf("bytes"), make([]byte, 16384), limits); err != nil {
			t.Fatal(err)
		}
		_, err := borsh.Encode(leaf("bytes"), make([]byte, 16385), limits)
		requireCode(t, err, "LIMIT_COLLECTION")
		if _, err = borsh.Encode(leaf("string"), strings.Repeat("A", 8192), limits); err != nil {
			t.Fatal(err)
		}
		_, err = borsh.Encode(leaf("string"), strings.Repeat("A", 8193), limits)
		requireCode(t, err, "LIMIT_STRING")
		variants := make([]borsh.Schema, 64)
		for i := range variants {
			variants[i] = leaf("unit")
		}
		out, err := borsh.Encode(borsh.Schema{Kind: "enum", Variants: variants}, borsh.EnumValue{Index: 63}, limits)
		if err != nil || !bytes.Equal(out, []byte{63}) {
			t.Fatalf("64-variant boundary: %x, %v", out, err)
		}
	})
}

func TestOutputOwnership(t *testing.T) {
	for _, schema := range []borsh.Schema{leaf("bytes"), {Kind: "fixedbytes", Length: 2}, option("bytes"), {Kind: "enum", Variants: []borsh.Schema{leaf("bytes")}}} {
		t.Run(schema.Kind, func(t *testing.T) {
			input := []byte{1, 2}
			var value any = input
			if schema.Kind == "option" {
				value = borsh.Some{Value: input}
			} else if schema.Kind == "enum" {
				value = borsh.EnumValue{Value: input}
			}
			encoded, err := borsh.Encode(schema, value, borsh.DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			input[0] = 255
			if encoded[len(encoded)-2] != 1 {
				t.Fatal("encoding aliases caller bytes")
			}
			decoded, err := borsh.Decode(schema, encoded, borsh.DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			var result []byte
			switch v := decoded.(type) {
			case []byte:
				result = v
			case borsh.Some:
				result = v.Value.([]byte)
			case borsh.EnumValue:
				result = v.Value.([]byte)
			}
			encoded[len(encoded)-2] = 254
			if !bytes.Equal(result, []byte{1, 2}) {
				t.Fatal("decoding aliases encoded input")
			}
			result[1] = 253
			if encoded[len(encoded)-1] != 2 {
				t.Fatal("mutating decoded bytes modifies encoded input")
			}
		})
	}
	t.Run("string-copy", func(t *testing.T) {
		input := literal(t, "04000000efbbbf41")
		decoded, err := borsh.Decode(leaf("string"), input, borsh.DefaultLimits())
		if err != nil {
			t.Fatal(err)
		}
		input[7] = 'B'
		if decoded != "\ufeffA" {
			t.Fatal("string aliases caller bytes")
		}
	})
}

func TestReadOnlyConcurrentReuse(t *testing.T) {
	schema := option("u128")
	limits := borsh.DefaultLimits()
	value := borsh.Some{Value: borsh.UInt128{Lo: 0x0123456789abcdef, Hi: 0xfedcba9876543210}}
	want := literal(t, "01efcdab89674523011032547698badcfe")
	var workers sync.WaitGroup
	for i := 0; i < 16; i++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for j := 0; j < 32; j++ {
				encoded, err := borsh.Encode(schema, value, limits)
				if err != nil || !bytes.Equal(encoded, want) {
					t.Errorf("shared read-only encode: %x, %v", encoded, err)
					return
				}
				decoded, err := borsh.Decode(schema, want, limits)
				if err != nil || !reflect.DeepEqual(decoded, value) {
					t.Errorf("shared read-only decode: %#v, %v", decoded, err)
					return
				}
			}
		}()
	}
	workers.Wait()
	if limits != borsh.DefaultLimits() || schema.Value.Kind != "u128" || !bytes.Equal(want, literal(t, "01efcdab89674523011032547698badcfe")) {
		t.Fatal("codec mutated shared read-only inputs")
	}
}
