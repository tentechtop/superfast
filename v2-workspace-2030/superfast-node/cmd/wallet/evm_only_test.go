package main

import (
	"os"
	"path/filepath"
	"testing"

	"superfast-node/vm"
)

func TestWalletDeploymentFileRequiresValidEVMEnvelope(t *testing.T) {
	valid, err := vm.EncodeEVMBytecode([]byte{0x60, 0, 0x60, 0, 0xf3}, vm.Address{1})
	if err != nil {
		t.Fatal(err)
	}
	old, err := vm.EncodeBytecode(vm.BuildProgramCode())
	if err != nil {
		t.Fatal(err)
	}
	corrupt := append([]byte(nil), valid...)
	corrupt[len(corrupt)-1]++
	for name, data := range map[string][]byte{"valid": valid, "old": old, "raw": {0x60, 0}, "corrupt": corrupt} {
		path := filepath.Join(t.TempDir(), "program.bin")
		if err := os.WriteFile(path, data, 0600); err != nil {
			t.Fatal(err)
		}
		_, err := readBytecodeFile(path)
		if (err == nil) != (name == "valid") {
			t.Fatalf("%s deployment file classification: %v", name, err)
		}
	}
}
