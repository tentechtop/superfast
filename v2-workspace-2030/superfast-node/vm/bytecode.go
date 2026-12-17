package vm

import (
	"encoding/binary"
)

const (
	OpReturn               = byte(0x00)
	OpRequireSigner        = byte(0x01)
	OpWriteInstructionData = byte(0x02)
	OpTransferLamports     = byte(0x03)
	OpSyscall              = byte(0x04)
)

// Executor runs a validated EVM program. No historical interpreter is linked.
type Executor interface {
	Execute(context *Context, program Program) error
}

// BuildProgramCode reproduces archived opcode bytes for compatibility fixtures.
// This encoding has no executable backend and cannot be deployed.
func BuildProgramCode(operations ...[]byte) []byte {
	totalLength := 0
	for _, operation := range operations {
		totalLength += len(operation)
	}
	code := make([]byte, 0, totalLength+1)
	for _, operation := range operations {
		code = append(code, operation...)
	}
	code = append(code, OpReturn)
	return code
}

// BuildRequireSignerOp encodes an archived signer opcode; it does not authorize execution.
func BuildRequireSignerOp(accountIndex uint8) []byte {
	return []byte{OpRequireSigner, accountIndex}
}

// BuildWriteInstructionDataOp encodes an archived write opcode for historical fixtures.
func BuildWriteInstructionDataOp(accountIndex uint8, offset uint32) []byte {
	operation := []byte{OpWriteInstructionData, accountIndex}
	operation = binary.LittleEndian.AppendUint32(operation, offset)
	return operation
}

// BuildTransferLamportsOp encodes an archived transfer opcode for historical fixtures.
func BuildTransferLamportsOp(sourceIndex uint8, destinationIndex uint8, lamports uint64) []byte {
	operation := []byte{OpTransferLamports, sourceIndex, destinationIndex}
	operation = binary.LittleEndian.AppendUint64(operation, lamports)
	return operation
}

// BuildSyscallOp encodes an archived syscall reference without a callable registry.
func BuildSyscallOp(syscallID SyscallID, input []byte) []byte {
	operation := []byte{OpSyscall}
	operation = binary.LittleEndian.AppendUint32(operation, uint32(syscallID))
	operation = binary.LittleEndian.AppendUint32(operation, uint32(len(input)))
	operation = append(operation, input...)
	return operation
}
