// evm-template packs a pinned Solidity template and exact ABI constructor values.
package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"math/big"
	"os"
	"reflect"
	"regexp"
	"strings"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"superfast-node/contracts/templates"
	"superfast-node/structure"
	"superfast-node/vm"
)

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string, output, diagnostics io.Writer) error {
	flags := flag.NewFlagSet("evm-template", flag.ContinueOnError)
	flags.SetOutput(diagnostics)
	list := flags.Bool("list", false, "list pinned EVM templates and ABI constructor fields as JSON")
	id := flags.String("template", "", "pinned template id; use -list to inspect available constructors")
	deployer := flags.String("deployer", "", "native deployer public key (raw base58, not a private key)")
	constructor := flags.String("constructor-json", "[]", "ABI constructor positional JSON array; integers accept exact decimal strings or JSON integers")
	path := flags.String("out", "", "output checksummed EVM1 .evmbin file")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected positional arguments")
	}
	if *list {
		if *id != "" || *deployer != "" || *path != "" || *constructor != "[]" {
			return fmt.Errorf("-list cannot be combined with packing options")
		}
		manifest, err := templates.Load()
		if err != nil {
			return err
		}
		type description struct {
			ID               string               `json:"id"`
			Constructor      []templates.Argument `json:"constructor"`
			ValueRequirement string               `json:"value_requirement"`
		}
		entries := make([]description, 0, len(manifest.Templates))
		for _, entry := range manifest.Templates {
			entries = append(entries, description{entry.ID, entry.Constructor, entry.ValueRequirement})
		}
		encoder := json.NewEncoder(output)
		encoder.SetIndent("", "  ")
		return encoder.Encode(entries)
	}
	if *id == "" || *deployer == "" || *path == "" {
		return fmt.Errorf("-template, -deployer and -out are required; inspect constructors with -list")
	}
	key, err := structure.PublicKeyFromBase58(*deployer)
	if err != nil || key.IsZero() {
		return fmt.Errorf("invalid native deployer public key")
	}
	entry, found, err := templates.Lookup(*id)
	if err != nil {
		return err
	}
	if !found {
		return fmt.Errorf("unknown Solidity template %q; use -list", *id)
	}
	constructorData, err := encodeConstructor(entry, *constructor)
	if err != nil {
		return err
	}
	creation, err := hex.DecodeString(strings.TrimPrefix(entry.CreationBytecode, "0x"))
	if err != nil {
		return err
	}
	envelope, err := vm.EncodeEVMBytecode(append(creation, constructorData...), vm.Address(key))
	if err != nil {
		return err
	}
	if err := os.WriteFile(*path, envelope, 0644); err != nil {
		return err
	}
	_, err = fmt.Fprintf(output, "EVM1/Cancun template %s: %s (%d bytes); native deployer: %s; constructor value requirement: %s\n", entry.ID, *path, len(envelope), key.String(), entry.ValueRequirement)
	return err
}

func encodeConstructor(entry templates.Template, input string) ([]byte, error) {
	parsed, err := abi.JSON(bytes.NewReader(entry.ABI))
	if err != nil {
		return nil, err
	}
	decoder := json.NewDecoder(strings.NewReader(input))
	decoder.UseNumber()
	var values []any
	if err := decoder.Decode(&values); err != nil {
		return nil, fmt.Errorf("constructor must be a JSON array: %w", err)
	}
	if values == nil {
		return nil, fmt.Errorf("constructor must be a JSON array, not null")
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return nil, fmt.Errorf("constructor JSON must contain exactly one array")
	}
	if len(values) != len(parsed.Constructor.Inputs) {
		return nil, fmt.Errorf("%s constructor requires %d arguments, received %d", entry.ID, len(parsed.Constructor.Inputs), len(values))
	}
	arguments := make([]any, len(values))
	for index, argument := range parsed.Constructor.Inputs {
		arguments[index], err = parseABIValue(argument.Type, values[index])
		if err != nil {
			return nil, fmt.Errorf("constructor %s (%s): %w", argument.Name, argument.Type.String(), err)
		}
	}
	return parsed.Pack("", arguments...)
}

var decimalInteger = regexp.MustCompile(`^(0|[1-9][0-9]*)$`)

func parseABIValue(typ abi.Type, value any) (any, error) {
	switch typ.T {
	case abi.StringTy:
		text, ok := value.(string)
		if !ok {
			return nil, fmt.Errorf("expected JSON string")
		}
		return text, nil
	case abi.BoolTy:
		boolean, ok := value.(bool)
		if !ok {
			return nil, fmt.Errorf("expected JSON boolean")
		}
		return boolean, nil
	case abi.AddressTy:
		text, ok := value.(string)
		if !ok {
			return nil, fmt.Errorf("expected 0x-prefixed 20-byte EVM address")
		}
		decoded, err := strictHex(text, 20)
		if err != nil {
			return nil, err
		}
		return common.BytesToAddress(decoded), nil
	case abi.FixedBytesTy:
		text, ok := value.(string)
		if !ok {
			return nil, fmt.Errorf("expected 0x-prefixed %d-byte hex string", typ.Size)
		}
		decoded, err := strictHex(text, typ.Size)
		if err != nil {
			return nil, err
		}
		fixed := reflect.New(typ.GetType()).Elem()
		reflect.Copy(fixed, reflect.ValueOf(decoded))
		return fixed.Interface(), nil
	case abi.UintTy:
		var text string
		switch number := value.(type) {
		case string:
			text = number
		case json.Number:
			text = number.String()
		default:
			return nil, fmt.Errorf("expected exact decimal integer string or JSON integer")
		}
		if !decimalInteger.MatchString(text) {
			return nil, fmt.Errorf("expected unsigned decimal integer without exponent, fraction or sign")
		}
		integer, ok := new(big.Int).SetString(text, 10)
		if !ok || integer.BitLen() > typ.Size {
			return nil, fmt.Errorf("integer exceeds uint%d", typ.Size)
		}
		if typ.Size > 64 {
			return integer, nil
		}
		result := reflect.New(typ.GetType()).Elem()
		result.SetUint(integer.Uint64())
		return result.Interface(), nil
	default:
		return nil, fmt.Errorf("unsupported constructor ABI type %s", typ.String())
	}
}

func strictHex(text string, size int) ([]byte, error) {
	if !strings.HasPrefix(text, "0x") || len(text) != 2+size*2 {
		return nil, fmt.Errorf("expected 0x-prefixed %d-byte hex string", size)
	}
	decoded, err := hex.DecodeString(text[2:])
	if err != nil {
		return nil, fmt.Errorf("invalid hex: %w", err)
	}
	return decoded, nil
}
