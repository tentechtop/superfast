package structure

import (
	"encoding/binary"
	"fmt"
)

const (
	EVMInstructionMagic      = "SFEVM001"
	EVMOperationCreate       = byte(0)
	EVMOperationCall         = byte(1)
	EVMOperationWithdraw     = byte(2)
	EVMInstructionHeaderSize = 8 + 1 + 4 + 8 + 20
)

// EVMInstruction travels inside the existing signed native transaction. Gas is
// prepaid by the native fee calculator; no Ethereum transaction is implied.
type EVMInstruction struct {
	Operation     byte
	GasLimit      uint64
	ValueLamports uint64
	To            [20]byte
	Data          []byte
}

func IsEVMInstruction(data []byte) bool {
	return len(data) >= 8 && string(data[:8]) == EVMInstructionMagic
}

func (instruction EVMInstruction) MarshalBinary() ([]byte, error) {
	if instruction.Operation > EVMOperationWithdraw || instruction.GasLimit < 21000 || instruction.GasLimit > MaxComputeUnitsPerTransaction {
		return nil, fmt.Errorf("structure: invalid EVM operation or gas limit")
	}
	if len(instruction.Data) > MaxInstructionDataSize-EVMInstructionHeaderSize {
		return nil, fmt.Errorf("structure: EVM instruction is too large")
	}
	if instruction.Operation != EVMOperationCall && instruction.To != ([20]byte{}) {
		return nil, fmt.Errorf("structure: EVM destination only applies to calls")
	}
	if instruction.Operation == EVMOperationWithdraw && len(instruction.Data) != 0 {
		return nil, fmt.Errorf("structure: EVM withdrawal cannot carry calldata")
	}
	data := make([]byte, EVMInstructionHeaderSize+len(instruction.Data))
	copy(data, EVMInstructionMagic)
	data[8] = instruction.Operation
	binary.LittleEndian.PutUint32(data[9:], uint32(instruction.GasLimit))
	binary.LittleEndian.PutUint64(data[13:], instruction.ValueLamports)
	copy(data[21:41], instruction.To[:])
	copy(data[EVMInstructionHeaderSize:], instruction.Data)
	return data, nil
}

func DecodeEVMInstruction(data []byte) (EVMInstruction, error) {
	if len(data) < EVMInstructionHeaderSize || !IsEVMInstruction(data) {
		return EVMInstruction{}, fmt.Errorf("structure: invalid EVM instruction envelope")
	}
	instruction := EVMInstruction{Operation: data[8], GasLimit: uint64(binary.LittleEndian.Uint32(data[9:])), ValueLamports: binary.LittleEndian.Uint64(data[13:]), Data: append([]byte(nil), data[EVMInstructionHeaderSize:]...)}
	copy(instruction.To[:], data[21:41])
	_, err := instruction.MarshalBinary()
	return instruction, err
}
