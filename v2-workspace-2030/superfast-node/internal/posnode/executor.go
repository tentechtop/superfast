package posnode

import (
	"fmt"
	"log/slog"
	"superfast-node/internal/txverify"
	bpfloader "superfast-node/programs/bpfloader"
	"superfast-node/programs/stake"
	"superfast-node/programs/system"
	tokenprogram "superfast-node/programs/token"
	"superfast-node/programs/treasurybudget"
	vmprogram "superfast-node/programs/vm"
	"superfast-node/runtime"
	"superfast-node/structure"
	ovm "superfast-node/vm"
)

type programRegistration struct {
	spec    runtime.ProgramSpec
	handler runtime.ProgramHandler
}

func newRuntimeExecutor(logger *slog.Logger) (runtime.FixedExecutor, error) {
	return newRuntimeExecutorWithPolicy(bpfloader.DeploymentPolicy{}, logger)
}

func newRuntimeExecutorWithConfig(config nodeConfig, logger *slog.Logger) (runtime.FixedExecutor, error) {
	executor, err := newRuntimeExecutorWithPolicy(deploymentPolicyFromConfig(config.ContractDeploymentPolicy), logger)
	return executor, err
}

func newRuntimeExecutorWithPolicy(deploymentPolicy bpfloader.DeploymentPolicy, logger *slog.Logger) (runtime.FixedExecutor, error) {
	executor := runtime.NewFixedExecutorWithRegistry(runtime.NewProgramHandlerRegistry())
	executor.Logger = logger
	executor.SignatureVerifier = txverify.New(65536)
	programExecutionPolicy, err := runtime.NewDefaultProgramExecutionPolicy(structure.DefaultBuiltinProgramIDs)
	if err != nil {
		return runtime.FixedExecutor{}, fmt.Errorf("posnode: program execution policy: %w", err)
	}
	executor.ProgramExecutionPolicy = programExecutionPolicy
	if err := registerProgramsWithLoaderPolicy(&executor, deploymentPolicy); err != nil {
		return runtime.FixedExecutor{}, err
	}
	virtualMachineProgram := vmprogram.NewProgram(
		structure.DefaultBuiltinProgramIDs.BPFLoader,
		ovm.Runtime{},
	)
	if err := executor.SetFallbackProgramHandler(virtualMachineProgram.Execute); err != nil {
		return runtime.FixedExecutor{}, fmt.Errorf("posnode: register vm fallback: %w", err)
	}
	return executor, nil
}

// registerPrograms 注册链上程序处理器 + 对齐 p2p 协议注册模式降低新增程序改动面。
func registerPrograms(executor *runtime.FixedExecutor) error {
	return registerProgramsWithLoaderPolicy(executor, bpfloader.DeploymentPolicy{})
}

func registerProgramsWithLoaderPolicy(executor *runtime.FixedExecutor, deploymentPolicy bpfloader.DeploymentPolicy) error {
	registrations := []programRegistration{
		{
			spec:    runtime.ProgramSpec{ID: structure.TreasuryBudgetProgramID, Name: "treasury_budget"},
			handler: treasurybudget.NewProgram().Execute,
		},
		{
			spec:    runtime.ProgramSpec{ID: structure.DefaultBuiltinProgramIDs.System, Name: "system"},
			handler: system.NewProgram(structure.DefaultBuiltinProgramIDs.System).Execute,
		},
		{
			spec:    runtime.ProgramSpec{ID: structure.DefaultBuiltinProgramIDs.Token, Name: "token"},
			handler: tokenprogram.NewProgram(structure.DefaultBuiltinProgramIDs.Token).Execute,
		},
		{
			spec:    runtime.ProgramSpec{ID: structure.DefaultBuiltinProgramIDs.Stake, Name: "stake"},
			handler: stake.NewProgram(structure.DefaultBuiltinProgramIDs.Stake).Execute,
		},
		{
			spec:    runtime.ProgramSpec{ID: structure.DefaultBuiltinProgramIDs.BPFLoader, Name: "bpf_loader"},
			handler: bpfloader.NewProgramWithPolicy(structure.DefaultBuiltinProgramIDs.BPFLoader, deploymentPolicy).Execute,
		},
	}
	for _, registration := range registrations {
		if err := executor.RegisterProgramHandler(registration.spec, registration.handler); err != nil {
			return fmt.Errorf("posnode: register program %s: %w", registration.spec.Name, err)
		}
	}
	return nil
}

func deploymentPolicyFromConfig(config contractDeploymentPolicyConfig) bpfloader.DeploymentPolicy {
	policy := bpfloader.DeploymentPolicy{
		AllowedDeployers:             append([]structure.PublicKey(nil), config.ResolvedAllowedDeployers...),
		MinDeploymentDepositLamports: config.MinDeploymentDepositLamports,
	}
	if config.RequireManifest != nil {
		policy.RequireManifest = *config.RequireManifest
	}
	if config.AllowUpgradeableContracts != nil {
		policy.AllowUpgradeableContracts = *config.AllowUpgradeableContracts
	}
	return policy.Normalize()
}
