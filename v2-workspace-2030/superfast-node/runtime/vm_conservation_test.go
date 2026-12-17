package runtime_test

import (
	"encoding/binary"
	"strings"
	"testing"

	"superfast-node/structure"
	ovm "superfast-node/vm"
)

func TestRemovedOVMSelfTransfersAndEVMPrefixRejectWithoutMovingPrincipal(t *testing.T) {
	for _, alias := range []bool{false, true} {
		payer, private := newSimulationSigner(t)
		state, program := newTestPublicKey(242), newTestPublicKey(243)
		destinationIndex := uint8(0)
		instructionAccounts := []PublicKey{state}
		if alias {
			destinationIndex = 1
			instructionAccounts = append(instructionAccounts, state)
		}
		code, err := ovm.EncodeBytecode(ovm.BuildProgramCode(ovm.BuildTransferLamportsOp(0, destinationIndex, 10)))
		if err != nil {
			t.Fatal(err)
		}
		data := make([]byte, structure.EVMInstructionHeaderSize)
		copy(data, structure.EVMInstructionMagic)
		data[8] = 0xff // An ordinary OVM application payload, not an EVM operation.
		binary.LittleEndian.PutUint32(data[9:], 1_000_000)
		blockhash := newTestHash(244)
		tx := signedSimulationProgramTransaction(t, program, []AccountMeta{{PublicKey: payer, IsSigner: true, IsWritable: true}, {PublicKey: state, IsWritable: true}, {PublicKey: program}}, instructionAccounts, data, blockhash, map[PublicKey][]byte{payer: private})
		stateBalance := mustMinimumBalance(t, 0) + 100
		result, err := simulateWithVirtualMachine(t, TransactionSimulationInput{Transaction: tx, Accounts: []AddressedAccount{
			newSimulationAccount(t, payer, 10_000_000, DefaultBuiltinProgramIDs.System, false),
			newSimulationDataAccount(t, state, stateBalance, program, false, nil),
			newSimulationDataAccount(t, program, mustMinimumBalance(t, len(code)), DefaultBuiltinProgramIDs.BPFLoader, true, code),
		}, BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 200), CurrentSlot: 200})
		if err != nil || result.Status != TransactionStatusFailed || result.Error == nil || !strings.Contains(result.Error.Error(), "only EVM1") {
			t.Fatalf("alias=%v: %v; result=%+v", alias, err, result)
		}
		if balance := findWrittenAccount(t, result.WrittenAccounts, state).Lamports; balance != stateBalance {
			t.Fatalf("self-transfer minted native currency: got %d want %d", balance, stateBalance)
		}
		if result.FeeDetails.TotalFee != mustTransactionFeeDetails(t, tx).TotalFee {
			t.Fatalf("OVM payload changed historical fee: %d", result.FeeDetails.TotalFee)
		}
		var before, after uint64
		for _, balance := range result.PreBalances {
			before += balance
		}
		for _, balance := range result.PostBalances {
			after += balance
		}
		if after+result.FeeDetails.TotalFee != before {
			t.Fatalf("native supply changed: before=%d after=%d fee=%d", before, after, result.FeeDetails.TotalFee)
		}
	}
}
