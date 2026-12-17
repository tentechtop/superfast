package bpfloader

import (
	"reflect"
	"strings"
	"testing"

	"superfast-node/runtime"
	"superfast-node/structure"
	ovm "superfast-node/vm"
)

func TestEVMOnlyDeploymentAndFinalizeRejectNonEVMEnvelopes(t *testing.T) {
	old, err := ovm.EncodeBytecode(ovm.BuildProgramCode())
	if err != nil {
		t.Fatal(err)
	}
	svm := append([]byte(nil), old...)
	copy(svm, "SVM1")
	valid, err := ovm.EncodeEVMBytecode([]byte{0x60, 0, 0x60, 0, 0xf3}, ovm.Address{1})
	if err != nil {
		t.Fatal(err)
	}
	corrupt := append([]byte(nil), valid...)
	corrupt[len(corrupt)-1]++
	for name, data := range map[string][]byte{"OVM1": old, "SVM1": svm, "raw": {0x60, 0, 0}, "checksum": corrupt, "truncated": valid[:len(valid)-1]} {
		for _, finalize := range []bool{false, true} {
			t.Run(name+map[bool]string{false: "/deploy", true: "/finalize"}[finalize], func(t *testing.T) {
				ctx, address := evmOnlyLoaderContext(t, data)
				before := ctx.Accounts[address].Clone()
				program := NewProgram(structure.DefaultBuiltinProgramIDs.BPFLoader)
				var err error
				if finalize {
					err = program.executeFinalize(ctx)
				} else {
					err = program.executeDeploy(Instruction{Type: InstructionDeploy, Data: data}, ctx)
				}
				if err == nil {
					t.Fatal("non-EVM deployment became executable")
				}
				if !reflect.DeepEqual(before, ctx.Accounts[address]) {
					t.Fatal("rejected deployment changed code or executable flag")
				}
			})
		}
	}
	for _, finalize := range []bool{false, true} {
		ctx, address := evmOnlyLoaderContext(t, valid)
		program := NewProgram(structure.DefaultBuiltinProgramIDs.BPFLoader)
		var err error
		if finalize {
			err = program.executeFinalize(ctx)
		} else {
			err = program.executeDeploy(Instruction{Type: InstructionDeploy, Data: valid}, ctx)
		}
		if err != nil || !ctx.Accounts[address].Executable {
			t.Fatalf("valid EVM1 deployment failed: %v", err)
		}
	}
}

func TestEVMOnlyUpgradeRejectsExistingGovernedOVMEvenWithAuthority(t *testing.T) {
	address := structure.PublicKey{2}
	old, err := ovm.EncodeGovernedBytecode(ovm.BuildProgramCode(), ovm.ProgramManifest{ComputeUnitLimit: 100_000, UpgradeAuthority: ovm.Address(address)})
	if err != nil {
		t.Fatal(err)
	}
	next, err := ovm.EncodeEVMBytecode([]byte{0x60, 0, 0x60, 0, 0xf3}, ovm.Address{1})
	if err != nil {
		t.Fatal(err)
	}
	ctx, address := evmOnlyLoaderContext(t, old)
	account := ctx.Accounts[address]
	account.Executable = true
	ctx.Accounts[address] = account
	before := account.Clone()
	if !runtime.IsSignerContextAddress(address, ctx) {
		t.Fatal("fixture authority does not sign")
	}
	err = NewProgramWithPolicy(structure.DefaultBuiltinProgramIDs.BPFLoader, DeploymentPolicy{AllowUpgradeableContracts: true}).executeUpgrade(Instruction{Type: InstructionUpgrade, Data: next}, ctx)
	if err == nil || !strings.Contains(err.Error(), "EVM1") {
		t.Fatalf("old executable accepted into upgrade path: %v", err)
	}
	if !reflect.DeepEqual(before, ctx.Accounts[address]) {
		t.Fatal("rejected old upgrade changed executable account")
	}
}

func evmOnlyLoaderContext(t *testing.T, data []byte) (runtime.InstructionContext, structure.PublicKey) {
	t.Helper()
	address := structure.PublicKey{2}
	keys := []structure.PublicKey{address, structure.DefaultBuiltinProgramIDs.BPFLoader}
	account, err := structure.NewAccount(500_000_000, data, structure.DefaultBuiltinProgramIDs.BPFLoader, false, 0)
	if err != nil {
		t.Fatal(err)
	}
	return runtime.InstructionContext{Instruction: structure.CompiledInstruction{ProgramIDIndex: 1, AccountIndexes: []uint8{0}}, Message: structure.ResolvedMessage{Header: structure.MessageHeader{NumRequiredSignatures: 1, NumReadonlyUnsignedAccounts: 1}, StaticAccountKeys: keys, AccountKeys: keys}, Accounts: map[structure.PublicKey]structure.Account{address: account}, RentConfig: structure.DefaultRentConfig, BuiltinPrograms: structure.DefaultBuiltinProgramIDs}, address
}
