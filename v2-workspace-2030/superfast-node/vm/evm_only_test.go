package vm

import (
	"errors"
	"reflect"
	"testing"
)

func TestEVMOnlyRuntimeRejectsLegacyAndRawPrograms(t *testing.T) {
	legacy, err := EncodeBytecode(BuildProgramCode())
	if err != nil {
		t.Fatal(err)
	}
	register, err := EncodeRegisterBytecode(make([]byte, RegisterInstructionSize), nil)
	if err != nil {
		t.Fatal(err)
	}
	governed, err := EncodeGovernedBytecode(BuildProgramCode(), ProgramManifest{ComputeUnitLimit: 100_000})
	if err != nil {
		t.Fatal(err)
	}
	svm := append([]byte(nil), legacy...)
	copy(svm, "SVM1")
	for name, data := range map[string][]byte{"ovm": legacy, "svm": svm, "register": register, "manifest": governed, "raw_evm": {0x60, 0x00, 0x00}, "empty": nil} {
		t.Run(name, func(t *testing.T) {
			account := ProgramAccount{Owner: testAddress(211), Executable: true, Data: data}
			if _, err := (EVMLoader{}).Load(account, account.Owner); !errors.Is(err, ErrInvalidProgram) {
				t.Fatalf("production loader accepted non-EVM1 data: %v", err)
			}
			for _, runtime := range []Runtime{NewRuntime(account.Owner), {LoaderID: account.Owner, Loader: BytecodeLoader{}, Executor: EVMExecutor{}}} {
				result, err := runtime.Execute(Invocation{ProgramID: testAddress(212), ProgramAccount: account})
				if !errors.Is(err, ErrInvalidProgram) || len(result.Accounts) != 0 {
					t.Fatalf("production runtime accepted old or raw bytecode: %v", err)
				}
			}
		})
	}
}

func TestEVMOnlyExecutorsRejectOtherFormats(t *testing.T) {
	if err := (EVMExecutor{}).Execute(nil, Program{Format: programFormatLegacy, Code: BuildProgramCode()}); !errors.Is(err, ErrInvalidProgram) {
		t.Fatalf("EVM executor fell back to old interpreter: %v", err)
	}
}

type boundaryLoader struct {
	called  *bool
	program Program
}

func (loader boundaryLoader) Load(ProgramAccount, Address) (Program, error) {
	*loader.called = true
	return loader.program, nil
}

type boundaryExecutor struct{ called *bool }

func (executor boundaryExecutor) Execute(*Context, Program) error {
	*executor.called = true
	return nil
}

func TestEVMOnlyRuntimeRejectsBeforeCallingInjectedComponents(t *testing.T) {
	loaderCalled, executorCalled := false, false
	account := Account{Address: testAddress(217), Lamports: 99, Data: []byte("historical account"), IsWritable: true}
	before := account.Clone()
	runtime := Runtime{Loader: boundaryLoader{called: &loaderCalled}, Executor: boundaryExecutor{called: &executorCalled}}
	result, err := runtime.Execute(Invocation{ProgramID: testAddress(216), ProgramAccount: ProgramAccount{Data: []byte("OVM1")}, Accounts: []Account{account}})
	if !errors.Is(err, ErrInvalidProgram) || loaderCalled || executorCalled || len(result.Accounts) != 0 || !reflect.DeepEqual(account, before) {
		t.Fatalf("non-EVM envelope crossed execution boundary: err=%v loader=%v executor=%v result=%+v", err, loaderCalled, executorCalled, result)
	}
}

func TestEVMOnlyRuntimeRejectsInjectedArchivedProgram(t *testing.T) {
	data, err := EncodeEVMBytecode([]byte{0x00}, testAddress(218))
	if err != nil {
		t.Fatal(err)
	}
	loaderCalled, executorCalled := false, false
	runtime := Runtime{Loader: boundaryLoader{called: &loaderCalled, program: Program{Format: programFormatLegacy, Code: BuildProgramCode()}}, Executor: boundaryExecutor{called: &executorCalled}}
	result, err := runtime.Execute(Invocation{ProgramID: testAddress(219), ProgramAccount: ProgramAccount{Data: data}})
	if !errors.Is(err, ErrInvalidProgram) || !loaderCalled || executorCalled || len(result.Accounts) != 0 {
		t.Fatalf("injected decoder crossed execution boundary: err=%v loader=%v executor=%v result=%+v", err, loaderCalled, executorCalled, result)
	}
}

func TestEVMOnlyVerifierRejectsSuccessfullyDecodedArchives(t *testing.T) {
	legacy, err := EncodeBytecode(BuildProgramCode())
	if err != nil {
		t.Fatal(err)
	}
	register, err := EncodeRegisterBytecode(make([]byte, RegisterInstructionSize), []byte("metadata"))
	if err != nil {
		t.Fatal(err)
	}
	governed, err := EncodeGovernedRegisterBytecode(make([]byte, RegisterInstructionSize), nil, ProgramManifest{ComputeUnitLimit: 100_000, RequiredSyscalls: []SyscallID{SyscallAssetExecute}})
	if err != nil {
		t.Fatal(err)
	}
	for name, data := range map[string][]byte{"legacy": legacy, "register": register, "manifest": governed} {
		t.Run(name, func(t *testing.T) {
			program, err := (BytecodeLoader{}).Load(ProgramAccount{Executable: true, Data: data}, Address{})
			if err != nil {
				t.Fatalf("archived bytes no longer decode: %v", err)
			}
			if err := VerifyProgram(program); !errors.Is(err, ErrInvalidProgram) {
				t.Fatalf("decoded archive became executable: %v", err)
			}
		})
	}
}

func TestEVMOnlyLoaderRequiresCompleteEnvelope(t *testing.T) {
	data, err := EncodeEVMBytecode([]byte{0x60, 0, 0x60, 0, 0xf3}, testAddress(213))
	if err != nil {
		t.Fatal(err)
	}
	owner := testAddress(214)
	valid := ProgramAccount{Owner: owner, Executable: true, Data: data}
	if program, err := (EVMLoader{}).Load(valid, owner); err != nil || program.Format != programFormatEVM {
		t.Fatalf("valid EVM1 envelope rejected: %v", err)
	}
	for name, alter := range map[string]func(*ProgramAccount){
		"not_executable": func(account *ProgramAccount) { account.Executable = false },
		"wrong_owner":    func(account *ProgramAccount) { account.Owner = testAddress(215) },
		"version":        func(account *ProgramAccount) { account.Data[4]++ },
		"checksum":       func(account *ProgramAccount) { account.Data[len(account.Data)-1]++ },
		"truncated":      func(account *ProgramAccount) { account.Data = account.Data[:len(account.Data)-1] },
		"trailing":       func(account *ProgramAccount) { account.Data = append(account.Data, 0) },
	} {
		t.Run(name, func(t *testing.T) {
			account := valid.Clone()
			alter(&account)
			if _, err := (EVMLoader{}).Load(account, owner); !errors.Is(err, ErrInvalidProgram) {
				t.Fatalf("malformed deployment accepted: %v", err)
			}
		})
	}
}
