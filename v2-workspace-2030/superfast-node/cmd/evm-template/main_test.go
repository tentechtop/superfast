package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"io"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"superfast-node/contracts/templates"
	"superfast-node/structure"
	"superfast-node/vm"
)

func cliEntry(t *testing.T, id string) templates.Template {
	t.Helper()
	entry, found, err := templates.Lookup(id)
	if err != nil || !found {
		t.Fatalf("template %s: %v", id, err)
	}
	return entry
}

func TestConstructorKeepsExactUint256AndUint64JSONNumbers(t *testing.T) {
	entry := cliEntry(t, "token")
	cap := new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), 256), big.NewInt(1)).String()
	initial := "9007199254740993"
	owner := "0x1122334455667788990011223344556677889900"
	for _, quote := range []bool{false, true} {
		capJSON, initialJSON := cap, initial
		if quote {
			capJSON, initialJSON = `"`+cap+`"`, `"`+initial+`"`
		}
		encoded, err := encodeConstructor(entry, `["Exact","EX",18,`+capJSON+`,`+initialJSON+`,"`+owner+`"]`)
		if err != nil {
			t.Fatal(err)
		}
		parsed, err := abi.JSON(bytes.NewReader(entry.ABI))
		if err != nil {
			t.Fatal(err)
		}
		values, err := parsed.Constructor.Inputs.Unpack(encoded)
		if err != nil {
			t.Fatal(err)
		}
		if values[3].(*big.Int).String() != cap || values[4].(*big.Int).String() != initial || values[2].(uint8) != 18 || values[5].(common.Address) != common.HexToAddress(owner) {
			t.Fatal("constructor rounded or converted an exact ABI value")
		}
	}
	vesting := cliEntry(t, "native_vesting")
	encoded, err := encodeConstructor(vesting, `["`+owner+`",18446744073709551615,"12",36]`)
	if err != nil {
		t.Fatal(err)
	}
	parsed, _ := abi.JSON(bytes.NewReader(vesting.ABI))
	values, err := parsed.Constructor.Inputs.Unpack(encoded)
	if err != nil || values[1].(uint64) != ^uint64(0) {
		t.Fatal("uint64 lost precision")
	}
}

func TestConstructorRejectsWrongTypesBoundsAndTrailingInput(t *testing.T) {
	owner := `"0x1122334455667788990011223344556677889900"`
	for name, input := range map[string]string{
		"fraction":        `["X","X",1,12.5,0,` + owner + `]`,
		"exponent":        `["X","X",1,1e9,0,` + owner + `]`,
		"negative":        `["X","X",1,-1,0,` + owner + `]`,
		"signedString":    `["X","X",1,"+1",0,` + owner + `]`,
		"roundedFloat":    `["X","X",1,"1.0",0,` + owner + `]`,
		"uint8Overflow":   `["X","X",256,100,0,` + owner + `]`,
		"uint256Overflow": `["X","X",1,"` + new(big.Int).Lsh(big.NewInt(1), 256).String() + `",0,` + owner + `]`,
		"addressLength":   `["X","X",1,100,0,"0x1234"]`,
		"addressHex":      `["X","X",1,100,0,"0x11223344556677889900112233445566778899gg"]`,
		"nativeAddress":   `["X","X",1,100,0,"T9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP"]`,
		"notArray":        `{}`, "null": `null`, "count": `[]`,
		"trailing":    `["X","X",1,100,0,` + owner + `] []`,
		"wrongString": `[1,"X",1,100,0,` + owner + `]`,
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := encodeConstructor(cliEntry(t, "token"), input); err == nil {
				t.Fatal("invalid ABI accepted")
			}
		})
	}
	for _, document := range []string{"0x12", "0x" + strings.Repeat("zz", 32)} {
		if _, err := encodeConstructor(cliEntry(t, "rwa_nft"), `["X","X",1,"`+document+`",`+owner+`]`); err == nil {
			t.Fatal("invalid bytes32 accepted")
		}
	}
	if _, err := encodeConstructor(cliEntry(t, "fundraiser"), `["X",`+owner+`,1,99,"true",`+owner+`]`); err == nil {
		t.Fatal("boolean string accepted")
	}
}

func TestCLIListAndEVM1PackingNeverGenerateLegacyCode(t *testing.T) {
	var output bytes.Buffer
	if err := run([]string{"-list"}, &output, io.Discard); err != nil {
		t.Fatal(err)
	}
	var entries []struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(output.Bytes(), &entries); err != nil || len(entries) != 11 {
		t.Fatal("list does not expose current registry")
	}
	var key structure.PublicKey
	for index := range key {
		key[index] = 7
	}
	path := filepath.Join(t.TempDir(), "factory.evmbin")
	if err := run([]string{"-template", "factory", "-deployer", key.String(), "-out", path}, io.Discard, io.Discard); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	program, err := (vm.EVMLoader{}).Load(vm.ProgramAccount{Address: vm.Address(key), Executable: true, Data: data}, vm.Address{})
	if err != nil || program.EVMDeployer != vm.Address(key) {
		t.Fatalf("not a deployer-bound EVM1 program: %v", err)
	}
	code, err := hex.DecodeString(strings.TrimPrefix(cliEntry(t, "factory").CreationBytecode, "0x"))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(program.Code, code) {
		t.Fatal("CLI altered pinned bytecode")
	}
	before := append([]byte(nil), data...)
	for _, args := range [][]string{
		{"-template", "unknown", "-deployer", key.String(), "-out", path},
		{"-template", "factory", "-deployer", "bad", "-out", path},
		{"-template", "token", "-deployer", key.String(), "-constructor-json", "[]", "-out", path},
		{"-list", "-template", "factory"},
		{"-list", "extra"},
	} {
		if err := run(args, io.Discard, io.Discard); err == nil {
			t.Fatalf("invalid CLI accepted: %v", args)
		}
	}
	after, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatal("rejected options rewrote output")
	}
}
