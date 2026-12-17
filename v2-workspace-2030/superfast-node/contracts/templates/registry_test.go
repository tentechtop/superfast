package templates

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
)

func TestPinnedTemplateRegistryContainsValidatedArtifacts(t *testing.T) {
	manifest, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if manifest.Schema != "superfast.evm.templates.v1" || manifest.Compiler != "solc 0.8.37" || manifest.EVMVersion != "cancun" || len(manifest.Templates) != 11 {
		t.Fatal("unexpected compiler, fork or template set")
	}
	var raw struct {
		SourceSHA256 string `json:"source_sha256"`
		ViaIR        bool   `json:"via_ir"`
	}
	if err := json.Unmarshal(JSON(), &raw); err != nil {
		t.Fatal(err)
	}
	source, err := os.ReadFile("SuperfastTemplates.sol")
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256(source)
	if hex.EncodeToString(digest[:]) != raw.SourceSHA256 || !raw.ViaIR {
		t.Fatal("template source changed without a pinned rebuild")
	}
	ids := map[string]bool{}
	for _, entry := range manifest.Templates {
		if ids[entry.ID] || len(entry.Kind) != 66 {
			t.Fatal("duplicate or ambiguous template kind")
		}
		ids[entry.ID] = true
		code, err := hex.DecodeString(strings.TrimPrefix(entry.CreationBytecode, "0x"))
		if err != nil || len(code) == 0 || len(code) > 49152 {
			t.Fatal("invalid creation bytecode")
		}
		digest := sha256.Sum256(code)
		if hex.EncodeToString(digest[:]) != entry.CreationSHA256 {
			t.Fatal("creation checksum mismatch")
		}
		parsed, err := abi.JSON(bytes.NewReader(entry.ABI))
		if err != nil || len(parsed.Constructor.Inputs) != len(entry.Constructor) {
			t.Fatalf("%s constructor schema mismatch: %v", entry.ID, err)
		}
		runtime, err := hex.DecodeString(strings.TrimPrefix(entry.RuntimeBytecode, "0x"))
		if err != nil || len(runtime) != entry.DeployedSizeBytes || len(runtime) > 24576 {
			t.Fatal("invalid runtime artifact")
		}
		end := 0
		for _, reference := range entry.ImmutableReferences {
			if reference.Start < end || reference.Length <= 0 || reference.Start+reference.Length > len(runtime) {
				t.Fatal("invalid trusted immutable mask")
			}
			end = reference.Start + reference.Length
		}
	}
	first := JSON()
	first[0] ^= 1
	if bytes.Equal(first, JSON()) {
		t.Fatal("caller mutated embedded manifest")
	}
}
