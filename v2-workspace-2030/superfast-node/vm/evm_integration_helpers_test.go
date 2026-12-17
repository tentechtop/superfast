package vm

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"os"
	"path/filepath"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"superfast-node/structure"
)

type integrationArtifact struct {
	ABI json.RawMessage `json:"abi"`
	EVM struct{ Bytecode struct{ Object string } }
}

type integrationRealm struct {
	*templateRealm
	artifacts map[string]integrationArtifact
}

func (r *integrationRealm) subtest(name string, run func(*testing.T)) {
	r.t.Helper()
	parent := r.t
	parent.Run(name, func(t *testing.T) {
		r.t = t
		defer func() { r.t = parent }()
		run(t)
	})
}

func newIntegrationRealm(t *testing.T) *integrationRealm {
	t.Helper()
	data, err := os.ReadFile("testdata/evm-integration/artifacts.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Contracts map[string]integrationArtifact
	}
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	r := &integrationRealm{templateRealm: newTemplateRealm(t), artifacts: fixture.Contracts}
	for name, artifact := range r.artifacts {
		parsed, err := abi.JSON(bytes.NewReader(artifact.ABI))
		if err != nil {
			t.Fatal(err)
		}
		r.abis[name] = parsed
	}
	return r
}

func (r *integrationRealm) code(name string, args ...any) []byte {
	r.t.Helper()
	artifact, ok := r.artifacts[name]
	if !ok {
		r.t.Fatalf("missing integration artifact %s", name)
	}
	code, err := hex.DecodeString(artifact.EVM.Bytecode.Object)
	if err != nil || len(code) == 0 {
		r.t.Fatalf("empty/invalid bytecode %s: %v", name, err)
	}
	constructor, err := r.abis[name].Pack("", args...)
	if err != nil {
		r.t.Fatalf("%s constructor: %v", name, err)
	}
	return append(code, constructor...)
}

func (r *integrationRealm) deployFixture(name string, args ...any) common.Address {
	r.t.Helper()
	result, err := r.execute(testAddress(183), structure.EVMInstruction{Operation: structure.EVMOperationCreate, Data: r.code(name, args...)})
	if err != nil {
		r.t.Fatalf("deploy %s: %v gas=%d", name, err, result.UnitsConsumed)
	}
	if len(result.ReturnData.Data) != 20 {
		r.t.Fatalf("%s missing created address", name)
	}
	return common.BytesToAddress(result.ReturnData.Data)
}

func (r *integrationRealm) pack(name, method string, args ...any) []byte {
	r.t.Helper()
	data, err := r.abis[name].Pack(method, args...)
	if err != nil {
		r.t.Fatal(err)
	}
	return data
}

// Verify the returned native writes too: a helper retaining its previous input
// on failure alone would hide a runtime returning partial writes or events.
func (r *integrationRealm) rejectFixture(actor Address, name string, target common.Address, method string, args ...any) {
	r.t.Helper()
	before := append([]byte(nil), r.inv.Accounts[0].Data...)
	_, result, err := r.call(actor, name, target, method, 0, args...)
	if err == nil {
		r.t.Fatalf("%s.%s unexpectedly succeeded", name, method)
	}
	if len(result.Accounts) != 0 || len(result.EVMEvents) != 0 || !bytes.Equal(before, r.inv.Accounts[0].Data) {
		r.t.Fatalf("failed %s.%s exposed state/events", name, method)
	}
}

func (r *integrationRealm) number(name string, target common.Address, method string, args ...any) *big.Int {
	r.t.Helper()
	return r.must(testAddress(183), name, target, method, 0, args...)[0].(*big.Int)
}

func requireNumber(t *testing.T, actual *big.Int, expected int64) {
	t.Helper()
	if actual.Cmp(big.NewInt(expected)) != 0 {
		t.Fatalf("got %s want %d", actual, expected)
	}
}

func TestEVMIntegrationFixtureProvenance(t *testing.T) {
	data, err := os.ReadFile("testdata/evm-integration/artifacts.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Compiler, EVMVersion, Openzeppelin, LockSha256 string
		SourceHashes                                   map[string]string
	}
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	if fixture.Compiler != "0.8.37+commit.f401782d.Emscripten.clang" || fixture.EVMVersion != "cancun" || fixture.Openzeppelin != "5.4.0" {
		t.Fatalf("unexpected compiler/dependency pins: %+v", fixture)
	}
	for _, name := range []string{"Standards.sol", "DeFi.sol", "package-lock.json"} {
		raw, err := os.ReadFile(filepath.Join("testdata/evm-integration", name))
		if err != nil {
			t.Fatal(err)
		}
		digest := sha256.Sum256(raw)
		want := fixture.SourceHashes[name]
		if name == "package-lock.json" {
			want = fixture.LockSha256
		}
		if hex.EncodeToString(digest[:]) != want {
			t.Fatalf("stale compiled fixture: %s; run npm ci and npm run build", name)
		}
	}
}
