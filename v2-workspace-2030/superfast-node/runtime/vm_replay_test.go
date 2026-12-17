package runtime_test

import (
	"reflect"
	"superfast-node/structure"
	"testing"

	ovm "superfast-node/vm"
)

func TestVirtualMachineReplayIsDeterministicAcrossNodes(t *testing.T) {
	f := newEVMRegressionFixture(t, 42)
	next := uint64(99)
	tx := f.transaction(t, structure.EVMInstruction{Operation: structure.EVMOperationCall, Data: evmRegressionCallData("set(uint256)", &next)})
	input := f.input(t, tx)
	firstResult, err := simulateWithVirtualMachine(t, input)
	if err != nil {
		t.Fatal(err)
	}
	secondResult, err := simulateWithVirtualMachine(t, input)
	if err != nil {
		t.Fatal(err)
	}
	if firstResult.Status != TransactionStatusConfirmed || secondResult.Status != TransactionStatusConfirmed {
		t.Fatalf("real EVM replay failed: %v / %v", firstResult.Error, secondResult.Error)
	}
	if firstResult.ComputeUnitsConsumed == 0 || firstResult.ComputeUnitsConsumed != secondResult.ComputeUnitsConsumed || firstResult.CostUnits != secondResult.CostUnits {
		t.Fatal("EVM replay metering differs")
	}
	if !reflect.DeepEqual(firstResult.PostBalances, secondResult.PostBalances) || !reflect.DeepEqual(firstResult.WrittenAccounts, secondResult.WrittenAccounts) || !reflect.DeepEqual(firstResult.LogMessages, secondResult.LogMessages) {
		t.Fatal("EVM replay state, fees, or events differ across independent runs")
	}
}

func mustGovernedWriteInstructionDataProgram(t *testing.T) []byte {
	t.Helper()
	programData, err := ovm.EncodeGovernedBytecode(
		ovm.BuildProgramCode(ovm.BuildWriteInstructionDataOp(0, 0)),
		ovm.ProgramManifest{ComputeUnitLimit: ovm.DefaultComputeUnitLimit},
	)
	if err != nil {
		t.Fatalf("EncodeGovernedBytecode() error = %v", err)
	}
	return programData
}
