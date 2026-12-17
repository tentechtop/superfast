package vm

import (
	"fmt"
	"superfast-node/structure"
)

// Runtime 执行 superfast 原生程序调用 + 将 loader、executor、meter 组合为稳定入口。
type Runtime struct {
	Loader          Loader
	Executor        Executor
	LoaderID        Address
	ComputeLimit    uint64
	MaxDataIncrease int
}

// NewRuntime executes only versioned EVM deployments.
func NewRuntime(loaderID Address) Runtime {
	return Runtime{
		Loader:          EVMLoader{},
		Executor:        EVMExecutor{},
		LoaderID:        loaderID,
		ComputeLimit:    DefaultComputeUnitLimit,
		MaxDataIncrease: DefaultMaxDataIncreasePerCall,
	}
}

// Execute 执行一次程序调用 + 失败时不返回可写账户变更。
func (runtime Runtime) Execute(invocation Invocation) (Result, error) {
	normalizedRuntime := runtime.normalize()
	if invocation.ProgramID == (Address{}) {
		return Result{}, fmt.Errorf("%w: program id is empty", ErrInvalidProgram)
	}
	if !IsEVMBytecode(invocation.ProgramAccount.Data) {
		return Result{}, fmt.Errorf("%w: only EVM1 contract programs are supported", ErrInvalidProgram)
	}
	maxInstructionData := 60 * 1024
	if len(invocation.InstructionData) > maxInstructionData {
		return Result{}, fmt.Errorf("%w: instruction data length %d exceeds %d", ErrExecutionFailed, len(invocation.InstructionData), maxInstructionData)
	}
	program, err := normalizedRuntime.Loader.Load(invocation.ProgramAccount.Clone(), normalizedRuntime.LoaderID)
	if err != nil {
		return Result{}, err
	}
	if program.Format != programFormatEVM {
		return Result{}, fmt.Errorf("%w: only EVM contract execution is supported", ErrInvalidProgram)
	}
	if err := VerifyProgram(program); err != nil {
		return Result{}, err
	}
	accountSet, err := NewAccountSet(invocation.ProgramID, invocation.Accounts, normalizedRuntime.MaxDataIncrease)
	if err != nil {
		return Result{}, err
	}
	meter := NewComputeMeter(effectiveComputeLimit(invocation.ComputeLimit, normalizedRuntime.ComputeLimit, program))
	invocation.Sysvars = normalizeSysvars(invocation.Sysvars, invocation.CurrentSlot)
	context := &Context{
		Invocation: invocation,
		Accounts:   accountSet,
		Meter:      &meter,
	}
	if err := normalizedRuntime.Executor.Execute(context, program); err != nil {
		return Result{UnitsConsumed: meter.Consumed(), ReturnData: context.CloneReturnData()}, err
	}
	return Result{
		EVMEvents:     structure.CloneEVMEvents(context.EVMEvents),
		Accounts:      accountSet.Snapshot(),
		UnitsConsumed: meter.Consumed(),
		Logs:          context.CloneLogs(),
		ReturnData:    context.CloneReturnData(),
	}, nil
}

func (runtime Runtime) normalize() Runtime {
	if runtime.Loader == nil {
		runtime.Loader = EVMLoader{}
	}
	if runtime.Executor == nil {
		runtime.Executor = EVMExecutor{}
	}
	if runtime.ComputeLimit == 0 {
		runtime.ComputeLimit = DefaultComputeUnitLimit
	}
	if runtime.MaxDataIncrease <= 0 {
		runtime.MaxDataIncrease = DefaultMaxDataIncreasePerCall
	}
	return runtime
}

func normalizeSysvars(sysvars Sysvars, currentSlot uint64) Sysvars {
	if sysvars.Clock.Slot == 0 {
		sysvars.Clock.Slot = currentSlot
	}
	return sysvars
}

func firstNonZero(values ...uint64) uint64 {
	for _, value := range values {
		if value != 0 {
			return value
		}
	}
	return 0
}

func effectiveComputeLimit(invocationLimit uint64, runtimeLimit uint64, program Program) uint64 {
	limit := firstNonZero(invocationLimit, runtimeLimit, DefaultComputeUnitLimit)
	if program.Manifest == nil || program.Manifest.ComputeUnitLimit == 0 {
		return limit
	}
	if program.Manifest.ComputeUnitLimit < limit {
		return program.Manifest.ComputeUnitLimit
	}
	return limit
}
