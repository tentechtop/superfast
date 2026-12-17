package vm

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"golang.org/x/crypto/ripemd160"
	"superfast-node/structure"
)

type precompileVector struct {
	Name, Input, Expected, ExpectedError string
	Gas                                  uint64
}

func precompileIntrinsic(input []byte) uint64 {
	gas := uint64(21000)
	for _, b := range input {
		if b == 0 {
			gas += 4
		} else {
			gas += 16
		}
	}
	return gas
}

func TestEVMCancunPrecompileUpstreamVectors(t *testing.T) {
	dir := "testdata/evm-integration/precompiles"
	data, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Files []struct {
			File, Sha256 string
			Address      byte
			Failure      bool
		}
	}
	if err := json.Unmarshal(data, &manifest); err != nil {
		t.Fatal(err)
	}
	for _, file := range manifest.Files {
		raw, err := os.ReadFile(filepath.Join(dir, file.File))
		if err != nil {
			t.Fatal(err)
		}
		digest := sha256.Sum256(raw)
		if hex.EncodeToString(digest[:]) != file.Sha256 {
			t.Fatal("modified upstream vector", file.File)
		}
		var vectors []precompileVector
		if err := json.Unmarshal(raw, &vectors); err != nil {
			t.Fatal(err)
		}
		for _, vector := range vectors {
			t.Run(fmt.Sprintf("%02x/%s/%s", file.Address, file.File, vector.Name), func(t *testing.T) {
				inv := newEVMTestInvocation(t, "Counter", big.NewInt(0))
				mustEVMInstruction(t, &inv, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
				before := append([]byte(nil), inv.Accounts[0].Data...)
				input, err := hex.DecodeString(vector.Input)
				if err != nil {
					t.Fatal(err)
				}
				address := common.BytesToAddress([]byte{file.Address})
				instruction := structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(address), Data: input}
				result, err := runEVMTestInstruction(t, &inv, instruction)
				wantGas := uint64(len(before))/16 + 100 + precompileIntrinsic(input) + vector.Gas
				if wantGas > MaxComputeUnitLimit {
					// The upstream eight-million-round BLAKE2 vector exceeds this
					// chain's explicit transaction budget: rejection is the contract.
					if !errors.Is(err, ErrComputeExceeded) || len(result.Accounts) != 0 || result.UnitsConsumed != MaxComputeUnitLimit {
						t.Fatalf("unbounded precompile %v gas=%d", err, result.UnitsConsumed)
					}
					return
				}
				if file.Failure {
					if !errors.Is(err, ErrExecutionFailed) || len(result.Accounts) != 0 || !bytes.Equal(before, inv.Accounts[0].Data) {
						t.Fatalf("invalid input accepted or persisted: %v", err)
					}
					return
				}
				if err != nil || hex.EncodeToString(result.ReturnData.Data) != vector.Expected || result.UnitsConsumed != wantGas {
					t.Fatalf("vector mismatch: %v output=%x gas=%d want=%d", err, result.ReturnData, result.UnitsConsumed, wantGas)
				}
				if len(result.EVMEvents) != 0 {
					t.Fatal("precompile fabricated logs")
				}
				if vector.Gas > 0 {
					instruction.GasLimit = wantGas - 1
					result, err = runEVMTestInstruction(t, &inv, instruction)
					if !errors.Is(err, ErrComputeExceeded) || result.UnitsConsumed != instruction.GasLimit || len(result.Accounts) != 0 {
						t.Fatalf("one-less-gas accepted: %v gas=%d", err, result.UnitsConsumed)
					}
				}
			})
		}
	}
}

func TestEVMCancunHashIdentityAndPrecompileCallBoundaries(t *testing.T) {
	r := newIntegrationRealm(t)
	probe := r.deployFixture("PrecompileProbe")
	a := testAddress(183)
	input := []byte("superfast EVM integration")
	sha := sha256.Sum256(input)
	ripemd := ripemd160.New()
	_, _ = ripemd.Write(input)
	for _, tc := range []struct {
		address byte
		output  []byte
		gas     uint64
	}{
		{2, sha[:], 72}, {3, append(make([]byte, 12), ripemd.Sum(nil)...), 720}, {4, input, 18},
	} {
		r.subtest(fmt.Sprintf("%02x_hash_identity_exact_gas", tc.address), func(t *testing.T) {
			target := common.BytesToAddress([]byte{tc.address})
			values := r.must(a, "PrecompileProbe", probe, "run", 0, target, input, new(big.Int).SetUint64(tc.gas))
			if !values[0].(bool) || !bytes.Equal(values[1].([]byte), tc.output) {
				t.Fatal("Solidity STATICCALL precompile output")
			}
			values = r.must(a, "PrecompileProbe", probe, "run", 0, target, input, new(big.Int).SetUint64(tc.gas-1))
			if values[0].(bool) || len(values[1].([]byte)) != 0 {
				t.Fatal("forwarded gas limit ignored")
			}
		})
	}
	r.subtest("invalid_curve_pairing_and_kzg_inputs_rollback", func(t *testing.T) {
		kzgData, err := os.ReadFile("testdata/evm-integration/precompiles/pointEvaluation.json")
		if err != nil {
			t.Fatal(err)
		}
		var vectors []precompileVector
		if err := json.Unmarshal(kzgData, &vectors); err != nil {
			t.Fatal(err)
		}
		validKZG := common.FromHex(vectors[0].Input)
		values := r.must(a, "PrecompileProbe", probe, "run", 0, common.BytesToAddress([]byte{10}), validKZG, big.NewInt(50000))
		if !values[0].(bool) || !bytes.Equal(values[1].([]byte), common.FromHex(vectors[0].Expected)) {
			t.Fatal("KZG staticcall")
		}
		badKZG := append([]byte(nil), validKZG...)
		badKZG[0] ^= 1
		badProof := append([]byte(nil), validKZG...)
		badProof[len(badProof)-1] ^= 1
		for _, tc := range []struct {
			address byte
			input   []byte
		}{{6, bytes.Repeat([]byte{255}, 128)}, {7, bytes.Repeat([]byte{255}, 96)}, {8, []byte{1}}, {10, badKZG}, {10, badProof}, {10, validKZG[:191]}} {
			target := common.BytesToAddress([]byte{tc.address})
			r.rejectFixture(a, "PrecompileProbe", probe, "mustRun", target, tc.input, big.NewInt(500000))
			requireNumber(t, r.number("PrecompileProbe", probe, "marker"), 0)
		}
	})
	r.subtest("native_return_data_limit_is_atomic", func(t *testing.T) {
		before := append([]byte(nil), r.inv.Accounts[0].Data...)
		result, err := r.execute(a, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(common.BytesToAddress([]byte{4})), Data: make([]byte, MaxReturnDataSize+1)})
		if err == nil || len(result.Accounts) != 0 || !bytes.Equal(before, r.inv.Accounts[0].Data) {
			t.Fatal("native output limit lost atomicity")
		}
	})
}
