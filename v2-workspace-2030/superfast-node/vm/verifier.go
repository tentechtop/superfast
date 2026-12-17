package vm

import "fmt"

// VerifyProgram is an execution boundary, independent of archival envelope decoding.
func VerifyProgram(program Program) error {
	if program.Format != programFormatEVM {
		return fmt.Errorf("%w: only EVM1 execution is supported", ErrInvalidProgram)
	}
	return verifyEVMProgram(program)
}
