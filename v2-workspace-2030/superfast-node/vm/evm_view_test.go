package vm

import (
	"bytes"
	"math/big"
	"testing"

	"superfast-node/structure"
)

func TestEVMStaticQueryPreservesStateAndRejectsWrites(t *testing.T) {
	invocation := newEVMTestInvocation(t, "Counter", big.NewInt(42))
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	before := append([]byte(nil), invocation.Accounts[0].Data...)
	invocation.ReadOnly = true
	result, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("value()")})
	if err != nil || result.ReturnData == nil || new(big.Int).SetBytes(result.ReturnData.Data).Uint64() != 42 {
		t.Fatalf("static read: %v", err)
	}
	if !bytes.Equal(before, invocation.Accounts[0].Data) {
		t.Fatal("static read changed state or nonce")
	}
	info, err := InspectEVMRealm(invocation.ChainID, invocation.ProgramID, invocation.Accounts[0].Address, before)
	if err != nil || !info.Initialized || info.Root == "" || info.BackingLamports != 0 {
		t.Fatalf("realm metadata: %+v %v", info, err)
	}
	if _, err := InspectEVMRealm("other-chain", invocation.ProgramID, invocation.Accounts[0].Address, before); err == nil {
		t.Fatal("cross-chain realm accepted")
	}
	if _, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("set(uint256)", big.NewInt(99))}); err == nil {
		t.Fatal("static query permitted write")
	}
	for _, instruction := range []structure.EVMInstruction{{Operation: structure.EVMOperationCreate}, {Operation: structure.EVMOperationWithdraw, ValueLamports: 1}, {Operation: structure.EVMOperationCall, ValueLamports: 1}} {
		if _, err := runEVMTestInstruction(t, &invocation, instruction); err == nil {
			t.Fatal("static query permitted creation/value movement")
		}
	}
	if !bytes.Equal(before, invocation.Accounts[0].Data) {
		t.Fatal("failed static query changed original state")
	}
}

func TestEVMRealmDirectCreationRequiresDeployerButCallsRemainPublic(t *testing.T) {
	invocation := newEVMTestInvocation(t, "Counter", big.NewInt(42))
	mustEVMInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
	invocation.Accounts[1].Address = Address{99}
	before := append([]byte(nil), invocation.Accounts[0].Data...)
	if _, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCreate, Data: solidityCreationCode(t, "Counter")}); err == nil {
		t.Fatal("stranger could fill another user's realm with arbitrary contracts")
	}
	if !bytes.Equal(before, invocation.Accounts[0].Data) {
		t.Fatal("rejected creation mutated realm")
	}
	result, err := runEVMTestInstruction(t, &invocation, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmABI("value()")})
	if err != nil || result.ReturnData == nil || new(big.Int).SetBytes(result.ReturnData.Data).Uint64() != 42 {
		t.Fatalf("ordinary caller lost contract access: %v", err)
	}
}
