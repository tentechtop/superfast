package vm

import (
	"encoding/binary"
	"fmt"
)

// Archived register opcode numbers are metadata, never an executable backend.
const (
	RegOpExit byte = iota
	RegOpMovReg
	RegOpMovImm
	RegOpAddReg
	RegOpAddImm
	RegOpSubReg
	RegOpSubImm
	RegOpMulReg
	RegOpDivReg
	RegOpLoad
	RegOpStore
	RegOpJmp
	RegOpJz
	RegOpJnz
	RegOpSyscall
)

// BuildRegisterInstruction reproduces archived identity bytes, not executable EVM code.
func BuildRegisterInstruction(opcode byte, dst byte, src byte, offset int32, immediate uint64) ([]byte, error) {
	if opcode > RegOpSyscall {
		return nil, fmt.Errorf("%w: unknown register opcode 0x%02x", ErrInvalidProgram, opcode)
	}
	if dst >= RegisterCount {
		return nil, fmt.Errorf("%w: dst register %d out of range", ErrInvalidProgram, dst)
	}
	if src >= RegisterCount {
		return nil, fmt.Errorf("%w: src register %d out of range", ErrInvalidProgram, src)
	}
	instruction := make([]byte, RegisterInstructionSize)
	instruction[0] = opcode
	instruction[1] = dst
	instruction[2] = src
	binary.LittleEndian.PutUint32(instruction[4:8], uint32(offset))
	binary.LittleEndian.PutUint64(instruction[8:16], immediate)
	return instruction, nil
}

// BuildRegisterProgramCode 拼接寄存器指令 + 保证调用方不会遗漏 EXIT。
func BuildRegisterProgramCode(instructions ...[]byte) ([]byte, error) {
	totalLength := RegisterInstructionSize
	for _, instruction := range instructions {
		if len(instruction) != RegisterInstructionSize {
			return nil, fmt.Errorf("%w: invalid instruction length %d", ErrInvalidProgram, len(instruction))
		}
		totalLength += len(instruction)
	}
	code := make([]byte, 0, totalLength)
	for _, instruction := range instructions {
		code = append(code, instruction...)
	}
	exitInstruction, err := BuildRegisterInstruction(RegOpExit, 0, 0, 0, 0)
	if err != nil {
		return nil, err
	}
	return append(code, exitInstruction...), nil
}
