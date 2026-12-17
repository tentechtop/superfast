package main

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"testing"

	"superfast-node/contracts/airdrop"
)

func TestCLIWritesOnlyNewPublicManifestAndRefusesOverwrite(t *testing.T) {
	data, err := os.ReadFile("../../contracts/airdrop/testdata/wallet-merkle-vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors struct {
		Cases []struct {
			Request airdrop.Request           `json:"request"`
			Inputs  []airdrop.InputAllocation `json:"inputs"`
		}
	}
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	v := vectors.Cases[1]
	directory := t.TempDir()
	input := filepath.Join(directory, "public-allocations.json")
	out := filepath.Join(directory, "manifest.json")
	inputData, _ := json.Marshal(v.Inputs)
	if err := os.WriteFile(input, inputData, 0644); err != nil {
		t.Fatal(err)
	}
	args := []string{"-input", input, "-out", out, "-chain-id", v.Request.NativeChainID, "-program", v.Request.Program, "-state", v.Request.State, "-expected-contract", v.Request.ExpectedContract, "-campaign", v.Request.Campaign, "-expiry", v.Request.Expiry}
	if err := run(args, io.Discard, io.Discard); err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	var manifest airdrop.Manifest
	if err := json.Unmarshal(before, &manifest); err != nil {
		t.Fatal(err)
	}
	if len(manifest.Allocations) != 3 || manifest.BudgetLamports != "60" || manifest.Schema != airdrop.Schema {
		t.Fatal("CLI output does not contain public proof metadata")
	}
	if err := run(args, io.Discard, io.Discard); err == nil {
		t.Fatal("CLI overwrote existing manifest")
	}
	after, _ := os.ReadFile(out)
	if !bytes.Equal(before, after) {
		t.Fatal("existing proof file changed")
	}
	if err := run(append(args, "unexpected"), io.Discard, io.Discard); err == nil {
		t.Fatal("positional input accepted")
	}
	if err := os.WriteFile(input, []byte(`[{"owner":"x","amountLamports":"1","privateKey":"forbidden"}]`), 0644); err != nil {
		t.Fatal(err)
	}
	args[3] = filepath.Join(directory, "invalid.json")
	if err := run(args, io.Discard, io.Discard); err == nil {
		t.Fatal("secret/unknown field accepted")
	}
	if _, err := os.Stat(args[3]); !os.IsNotExist(err) {
		t.Fatal("invalid input created output")
	}
}
