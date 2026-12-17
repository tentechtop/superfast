package runtime_test

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"

	systemprogram "superfast-node/programs/system"
	runtimepkg "superfast-node/runtime"
)

func TestFixedExecutorWritesAuditLog(t *testing.T) {
	var logOutput bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logOutput, nil))
	executor, err := runtimepkg.NewFixedExecutor(systemprogram.NewProgram(DefaultBuiltinProgramIDs.System))
	if err != nil {
		t.Fatalf("NewFixedExecutor() error = %v", err)
	}
	executor.Logger = logger

	sourceKey, sourcePrivateKey := newSimulationSigner(t)
	destinationKey := newTestPublicKey(201)
	blockhash := newTestHash(202)
	amount := uint64(100)
	sourceLamports := mustMinimumBalance(t, 0) + LamportsPerSignature + amount + 100
	destinationLamports := mustMinimumBalance(t, 0)
	transferInstruction, err := NewTransferInstruction(TransferParams{Lamports: amount})
	instructionData := mustSystemInstructionBytes(t, transferInstruction, err)
	transaction := signedSimulationTransaction(t, []AccountMeta{
		{PublicKey: sourceKey, IsSigner: true, IsWritable: true},
		{PublicKey: destinationKey, IsSigner: false, IsWritable: true},
		{PublicKey: DefaultBuiltinProgramIDs.System, IsSigner: false, IsWritable: false},
	}, []PublicKey{sourceKey, destinationKey}, instructionData, blockhash, map[PublicKey][]byte{
		sourceKey: sourcePrivateKey,
	})

	request := runtimepkg.TransactionRequest{
		ChainID: "audit-chain",
		Slot:    10,
		Mode:    runtimepkg.ExecutionModeFixedInstruction,
		Simulation: TransactionSimulationInput{
			Transaction:    transaction,
			Accounts:       simulationAccounts(t, sourceKey, sourceLamports, destinationKey, destinationLamports),
			BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 10),
			CurrentSlot:    10,
		},
	}
	result, err := executor.ExecuteTransaction(context.Background(), request)
	if err != nil {
		t.Fatalf("ExecuteTransaction() error = %v", err)
	}
	if result.Execution.Status != TransactionStatusConfirmed {
		t.Fatalf("status = %d, want confirmed", result.Execution.Status)
	}

	logLine := logOutput.String()
	for _, expected := range []string{
		`"msg":"runtime transaction executed"`,
		`"chain_id":"audit-chain"`,
		`"tx_id"`,
		`"execution_mode":"fixed_instruction_v1"`,
		`"program_execution_policy"`,
		`"fee_total"`,
		`"balance_changes"`,
	} {
		if !strings.Contains(logLine, expected) {
			t.Fatalf("log output = %q, want %s", logLine, expected)
		}
	}
	// Successful speculative executions remain available at Debug; selecting
	// that host log policy must not alter results, fees or failure visibility.
	logOutput.Reset()
	executor.PreflightLogging = true
	speculative, err := executor.ExecuteTransaction(context.Background(), request)
	if err != nil || speculative.Execution.Status != result.Execution.Status || speculative.Execution.FeeDetails != result.Execution.FeeDetails {
		t.Fatal("preflight logging changed execution", err)
	}
	if strings.Contains(logOutput.String(), "runtime transaction executed") {
		t.Fatal("speculative success flooded info log")
	}
	executor.Logger = slog.New(slog.NewJSONHandler(&logOutput, &slog.HandlerOptions{Level: slog.LevelDebug}))
	if _, err = executor.ExecuteTransaction(context.Background(), request); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(logOutput.String(), `"preflight":true`) || !strings.Contains(logOutput.String(), `"level":"DEBUG"`) {
		t.Fatal("debug trace missing")
	}
	logOutput.Reset()
	executor.Logger = logger
	request.Simulation.Accounts = simulationAccounts(t, sourceKey, 0, destinationKey, destinationLamports)
	failed, err := executor.ExecuteTransaction(context.Background(), request)
	if err == nil && failed.Execution.Status == TransactionStatusConfirmed {
		t.Fatal("invalid debit confirmed")
	}
	if !strings.Contains(logOutput.String(), `"level":"WARN"`) && !strings.Contains(logOutput.String(), `"level":"ERROR"`) {
		t.Fatal("preflight failure log was suppressed")
	}
}

func TestFixedExecutorRunsRegisteredProgramHandler(t *testing.T) {
	executor := runtimepkg.NewFixedExecutorWithRegistry(runtimepkg.NewProgramHandlerRegistry())
	systemProgram := systemprogram.NewProgram(DefaultBuiltinProgramIDs.System)
	if err := executor.RegisterProgramHandler(runtimepkg.ProgramSpec{
		ID:   DefaultBuiltinProgramIDs.System,
		Name: "system",
	}, systemProgram.Execute); err != nil {
		t.Fatalf("RegisterProgramHandler() error = %v", err)
	}

	sourceKey, sourcePrivateKey := newSimulationSigner(t)
	destinationKey := newTestPublicKey(211)
	blockhash := newTestHash(212)
	amount := uint64(120)
	sourceLamports := mustMinimumBalance(t, 0) + LamportsPerSignature + amount + 100
	destinationLamports := mustMinimumBalance(t, 0)
	transferInstruction, err := NewTransferInstruction(TransferParams{Lamports: amount})
	instructionData := mustSystemInstructionBytes(t, transferInstruction, err)
	transaction := signedSimulationTransaction(t, []AccountMeta{
		{PublicKey: sourceKey, IsSigner: true, IsWritable: true},
		{PublicKey: destinationKey, IsSigner: false, IsWritable: true},
		{PublicKey: DefaultBuiltinProgramIDs.System, IsSigner: false, IsWritable: false},
	}, []PublicKey{sourceKey, destinationKey}, instructionData, blockhash, map[PublicKey][]byte{
		sourceKey: sourcePrivateKey,
	})

	result, err := executor.ExecuteTransaction(context.Background(), runtimepkg.TransactionRequest{
		ChainID: "handler-chain",
		Slot:    20,
		Mode:    runtimepkg.ExecutionModeFixedInstruction,
		Simulation: TransactionSimulationInput{
			Transaction:    transaction,
			Accounts:       simulationAccounts(t, sourceKey, sourceLamports, destinationKey, destinationLamports),
			BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 20),
			CurrentSlot:    20,
		},
	})
	if err != nil {
		t.Fatalf("ExecuteTransaction() error = %v", err)
	}
	if result.Execution.Status != TransactionStatusConfirmed {
		t.Fatalf("status = %d, want confirmed", result.Execution.Status)
	}
	if got, want := result.Execution.PostBalances[0], sourceLamports-LamportsPerSignature-amount; got != want {
		t.Fatalf("source balance = %d, want %d", got, want)
	}
	if got, want := result.Execution.PostBalances[1], destinationLamports+amount; got != want {
		t.Fatalf("destination balance = %d, want %d", got, want)
	}
}
