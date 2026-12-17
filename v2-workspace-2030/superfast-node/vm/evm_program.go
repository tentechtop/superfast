package vm

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
)

const (
	programFormatEVM     = uint16(3)
	EVMBytecodeMagic     = "EVM1"
	maxEVMInitCodeSize   = 49152
	evmProgramHeaderSize = 4 + 2 + 32 + 4
)

// IsEVMBytecode identifies the versioned native EVM deployment envelope.
func IsEVMBytecode(data []byte) bool {
	return len(data) >= 4 && string(data[:4]) == EVMBytecodeMagic
}

// EVMLoader is the production contract loader. Historical bytecode decoders
// remain available to offline tooling, but cannot enter contract execution.
type EVMLoader struct{}

func (EVMLoader) Load(account ProgramAccount, loaderID Address) (Program, error) {
	if !account.Executable || account.Owner != loaderID {
		return Program{}, fmt.Errorf("%w: EVM program must be executable and loader-owned", ErrInvalidProgram)
	}
	if !IsEVMBytecode(account.Data) {
		return Program{}, fmt.Errorf("%w: only EVM1 contract programs are supported", ErrInvalidProgram)
	}
	return decodeEVMBytecode(account.Data)
}

// EncodeEVMBytecode packages Solidity creation bytecode, including ABI-encoded
// constructor arguments. Only this native signer can initialise its state.
func EncodeEVMBytecode(creationCode []byte, deployer Address) ([]byte, error) {
	program := Program{Format: programFormatEVM, Code: creationCode, EVMDeployer: deployer}
	if err := verifyEVMProgram(program); err != nil {
		return nil, err
	}
	data := make([]byte, evmProgramHeaderSize+len(creationCode))
	copy(data, EVMBytecodeMagic)
	binary.LittleEndian.PutUint16(data[4:], 1)
	copy(data[6:38], deployer[:])
	binary.LittleEndian.PutUint32(data[38:], uint32(len(creationCode)))
	copy(data[evmProgramHeaderSize:], creationCode)
	hash := sha256.Sum256(data)
	return append(data, hash[:]...), nil
}

func decodeEVMBytecode(data []byte) (Program, error) {
	if len(data) < evmProgramHeaderSize+32 || !IsEVMBytecode(data) || binary.LittleEndian.Uint16(data[4:]) != 1 {
		return Program{}, fmt.Errorf("%w: invalid EVM envelope", ErrInvalidProgram)
	}
	size := binary.LittleEndian.Uint32(data[38:])
	if size > maxEVMInitCodeSize || uint64(len(data)) != uint64(evmProgramHeaderSize)+uint64(size)+32 {
		return Program{}, fmt.Errorf("%w: invalid EVM creation code length", ErrInvalidProgram)
	}
	hash := sha256.Sum256(data[:len(data)-32])
	if !bytes.Equal(hash[:], data[len(data)-32:]) {
		return Program{}, fmt.Errorf("%w: EVM envelope checksum mismatch", ErrInvalidProgram)
	}
	program := Program{Version: 1, Format: programFormatEVM,
		Code:     append([]byte(nil), data[evmProgramHeaderSize:len(data)-32]...),
		Manifest: &ProgramManifest{ComputeUnitLimit: MaxComputeUnitLimit},
	}
	copy(program.EVMDeployer[:], data[6:38])
	return program, verifyEVMProgram(program)
}

func verifyEVMProgram(program Program) error {
	if len(program.Code) == 0 || len(program.Code) > maxEVMInitCodeSize || program.EVMDeployer == (Address{}) {
		return fmt.Errorf("%w: EVM requires creation code (1..%d bytes) and a deployer", ErrInvalidProgram, maxEVMInitCodeSize)
	}
	return nil
}
