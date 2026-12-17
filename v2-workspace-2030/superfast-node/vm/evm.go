package vm

import (
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/tracing"
	gethvm "github.com/ethereum/go-ethereum/core/vm"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/params"
	"github.com/holiman/uint256"
	"superfast-node/structure"
)

// EVMExecutor accepts only Solidity/EVM deployments.
type EVMExecutor struct{}

func EVMCallerAddress(native Address) common.Address {
	return common.BytesToAddress(crypto.Keccak256([]byte("superfast.evm.caller.v1"), native[:])[12:])
}

func EVMChainID(chainID string, program, realm Address) *big.Int {
	return new(big.Int).SetBytes(crypto.Keccak256([]byte("superfast.evm.chain.v1\x00"), []byte(chainID), program[:], realm[:]))
}

func evmChainConfig(chainID *big.Int) *params.ChainConfig {
	zero := uint64(0)
	return &params.ChainConfig{ChainID: new(big.Int).Set(chainID),
		HomesteadBlock: new(big.Int), EIP150Block: new(big.Int), EIP155Block: new(big.Int), EIP158Block: new(big.Int),
		ByzantiumBlock: new(big.Int), ConstantinopleBlock: new(big.Int), PetersburgBlock: new(big.Int), IstanbulBlock: new(big.Int),
		BerlinBlock: new(big.Int), LondonBlock: new(big.Int), TerminalTotalDifficulty: new(big.Int), ShanghaiTime: &zero, CancunTime: &zero,
	}
}

func (EVMExecutor) Execute(context *Context, program Program) error {
	if program.Format != programFormatEVM {
		return fmt.Errorf("%w: EVM executor rejects non-EVM programs", ErrInvalidProgram)
	}
	instruction, err := structure.DecodeEVMInstruction(context.Invocation.InstructionData)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrExecutionFailed, err)
	}
	if context.Invocation.ReadOnly && (instruction.Operation != structure.EVMOperationCall || instruction.ValueLamports != 0) {
		return fmt.Errorf("%w: static queries require a zero-value call", ErrPermissionDenied)
	}
	if len(context.Accounts.accounts) != 2 {
		return fmt.Errorf("%w: EVM requires state and native caller accounts, in that order", ErrInvalidAccount)
	}
	stateAccount, err := context.Accounts.mutableAccount(0)
	if err != nil {
		return err
	}
	caller, err := context.Accounts.account(1)
	if err != nil {
		return err
	}
	if stateAccount.Owner != context.Invocation.ProgramID || stateAccount.Executable || stateAccount.Address == caller.Address || !caller.IsSigner || caller.Executable {
		return fmt.Errorf("%w: invalid EVM state owner or caller authorization", ErrPermissionDenied)
	}
	if context.Invocation.ChainID == "" {
		return fmt.Errorf("%w: EVM requires the native chain ID", ErrInvalidAccount)
	}
	if instruction.Operation == structure.EVMOperationCreate && caller.Address != program.EVMDeployer {
		return fmt.Errorf("%w: direct EVM creation requires the configured realm deployer", ErrPermissionDenied)
	}
	world, initialized, err := decodeEVMWorld(stateAccount.Data)
	if err != nil {
		return err
	}
	chainID := EVMChainID(context.Invocation.ChainID, context.Invocation.ProgramID, stateAccount.Address)
	var chainIDBytes [32]byte
	chainID.FillBytes(chainIDBytes[:])
	if initialized {
		if world.Program != context.Invocation.ProgramID || world.Realm != stateAccount.Address || world.ChainID != chainIDBytes {
			return fmt.Errorf("%w: EVM state identity mismatch", ErrInvalidAccount)
		}
	} else {
		if instruction.Operation != structure.EVMOperationCreate || caller.Address != program.EVMDeployer || len(instruction.Data) != 0 {
			return fmt.Errorf("%w: only the configured deployer may run the initial constructor", ErrPermissionDenied)
		}
		world = evmWorld{Program: context.Invocation.ProgramID, Realm: stateAccount.Address, ChainID: chainIDBytes}
	}
	minimumRent, err := evmMinimumRent(context.Invocation.Sysvars.Rent, len(stateAccount.Data))
	if err != nil {
		return err
	}
	if world.BackingLamports > stateAccount.Lamports || minimumRent > stateAccount.Lamports-world.BackingLamports {
		return fmt.Errorf("%w: EVM native backing or rent deficit", ErrInvalidAccount)
	}
	available := context.Meter.limit - context.Meter.consumed
	if instruction.GasLimit > available {
		return fmt.Errorf("%w: EVM gas exceeds remaining transaction budget", ErrComputeExceeded)
	}
	// Charge bounded decoding/encoding work in addition to Ethereum opcode gas.
	stateCost := uint64(len(stateAccount.Data))/16 + 100
	if stateCost >= instruction.GasLimit {
		_ = context.Meter.Consume(instruction.GasLimit)
		return ErrComputeExceeded
	}
	if err := context.Meter.Consume(stateCost); err != nil {
		return err
	}
	database, err := newEVMStateDB(world)
	if err != nil {
		return err
	}
	origin := EVMCallerAddress(caller.Address)
	value := new(uint256.Int).Mul(uint256.NewInt(instruction.ValueLamports), uint256.NewInt(1_000_000_000))
	if instruction.ValueLamports > 0 {
		if !caller.IsWritable || caller.Owner != context.Invocation.SystemProgramID || len(caller.Data) != 0 {
			return fmt.Errorf("%w: native value requires a writable signed system wallet", ErrPermissionDenied)
		}
		if instruction.Operation == structure.EVMOperationWithdraw {
			if database.GetBalance(origin).Cmp(value) < 0 || instruction.ValueLamports > world.BackingLamports || caller.Lamports > ^uint64(0)-instruction.ValueLamports {
				return fmt.Errorf("%w: invalid EVM withdrawal", ErrInvalidAccount)
			}
			database.SubBalance(origin, value, tracing.BalanceChangeTransfer)
			world.BackingLamports -= instruction.ValueLamports
			stateAccount.Lamports -= instruction.ValueLamports
			caller.Lamports += instruction.ValueLamports
		} else {
			if caller.Lamports < instruction.ValueLamports || stateAccount.Lamports > ^uint64(0)-instruction.ValueLamports || world.BackingLamports > ^uint64(0)-instruction.ValueLamports {
				return fmt.Errorf("%w: insufficient native value or overflow", ErrInvalidAccount)
			}
			caller.Lamports -= instruction.ValueLamports
			stateAccount.Lamports += instruction.ValueLamports
			world.BackingLamports += instruction.ValueLamports
			database.AddBalance(origin, value, tracing.BalanceChangeTransfer)
		}
	}
	if instruction.Operation != structure.EVMOperationWithdraw {
		if err := executeEVMMessage(context, program, instruction, database, &world, origin, value, chainID, initialized, instruction.GasLimit-stateCost); err != nil {
			return err
		}
	} else {
		if instruction.GasLimit-stateCost < 21000 {
			_ = context.Meter.Consume(instruction.GasLimit - stateCost)
			return ErrComputeExceeded
		}
		if err := context.Meter.Consume(21000); err != nil {
			return err
		}
	}
	world = database.export(world)
	data, err := world.encode(len(stateAccount.Data))
	if err != nil {
		return err
	}
	stateAccount.Data = data
	if err := context.Accounts.SetAccount(0, stateAccount); err != nil {
		return err
	}
	return context.Accounts.SetAccount(1, caller)
}

func executeEVMMessage(context *Context, program Program, instruction structure.EVMInstruction, database *evmStateDB, world *evmWorld, origin common.Address, value *uint256.Int, chainID *big.Int, initialized bool, gas uint64) error {
	creation := instruction.Operation == structure.EVMOperationCreate
	data := instruction.Data
	if creation && !initialized {
		data = program.Code
	}
	if creation && (len(data) == 0 || len(data) > maxEVMInitCodeSize) {
		return fmt.Errorf("%w: EVM creation code length", ErrInvalidProgram)
	}
	intrinsic := uint64(21000)
	if creation {
		intrinsic = 53000 + 2*uint64((len(data)+31)/32)
	}
	for _, value := range data {
		if value == 0 {
			intrinsic += 4
		} else {
			intrinsic += 16
		}
	}
	if intrinsic > gas {
		_ = context.Meter.Consume(gas)
		return ErrComputeExceeded
	}
	if err := context.Meter.Consume(intrinsic); err != nil {
		return err
	}
	gas -= intrinsic
	config := evmChainConfig(chainID)
	block := new(big.Int).SetUint64(context.Invocation.BlockHeight)
	timestamp := uint64(0)
	if context.Invocation.Sysvars.Clock.UnixTimestamp > 0 {
		timestamp = uint64(context.Invocation.Sysvars.Clock.UnixTimestamp)
	}
	rules := config.Rules(block, true, timestamp)
	random := common.Hash{}
	environment := gethvm.NewEVM(gethvm.BlockContext{
		CanTransfer: func(state gethvm.StateDB, address common.Address, amount *uint256.Int) bool {
			return state.GetBalance(address).Cmp(amount) >= 0
		},
		Transfer: func(state gethvm.StateDB, from, to common.Address, amount *uint256.Int, _ *params.Rules) {
			state.SubBalance(from, amount, tracing.BalanceChangeTransfer)
			state.AddBalance(to, amount, tracing.BalanceChangeTransfer)
		},
		GetHash: func(height uint64) common.Hash {
			if height >= context.Invocation.BlockHeight || context.Invocation.BlockHeight-height > 256 {
				return common.Hash{}
			}
			return common.Hash(context.Invocation.BlockHashes[height])
		},
		BlockNumber: block, Time: timestamp, GasLimit: MaxComputeUnitLimit, Difficulty: new(big.Int), BaseFee: new(big.Int), BlobBaseFee: big.NewInt(1), Random: &random,
	}, database, config, gethvm.Config{NoBaseFee: true})
	environment.SetTxContext(gethvm.TxContext{Origin: origin, GasPrice: new(uint256.Int)})
	destination := common.Address(instruction.To)
	if destination == (common.Address{}) {
		destination = world.Root
	}
	var to *common.Address
	if !creation {
		to = &destination
	}
	database.Prepare(rules, origin, common.Address{}, to, gethvm.ActivePrecompiles(rules), nil)
	var output []byte
	var left gethvm.GasBudget
	var err error
	if creation {
		var address common.Address
		output, address, left, err = environment.Create(origin, data, gethvm.NewGasBudget(gas, 0), value)
		if err == nil {
			if !initialized {
				world.Root = address
			}
			output = address.Bytes()
		}
	} else if context.Invocation.ReadOnly {
		output, left, err = environment.StaticCall(origin, destination, data, gethvm.NewGasBudget(gas, 0))
	} else {
		nonce := database.GetNonce(origin)
		if nonce == ^uint64(0) {
			return fmt.Errorf("%w: EVM nonce overflow", ErrExecutionFailed)
		}
		database.SetNonce(origin, nonce+1, tracing.NonceChangeUnspecified)
		output, left, err = environment.Call(origin, destination, data, gethvm.NewGasBudget(gas, 0), value)
	}
	if consumeErr := context.Meter.Consume(gas - left.ExecutionGas); consumeErr != nil {
		return consumeErr
	}
	if len(output) <= MaxReturnDataSize {
		_ = context.SetReturnData(output)
	}
	if err != nil {
		if errors.Is(err, gethvm.ErrOutOfGas) {
			return fmt.Errorf("%w: EVM out of gas", ErrComputeExceeded)
		}
		return fmt.Errorf("%w: EVM: %v", ErrExecutionFailed, err)
	}
	if err := context.SetReturnData(output); err != nil {
		return err
	}
	database.Finalise(rules)
	for _, log := range database.Logs() {
		stateAccount, err := context.Accounts.account(0)
		if err != nil {
			return err
		}
		event := structure.EVMEvent{Program: structure.PublicKey(context.Invocation.ProgramID), Realm: structure.PublicKey(stateAccount.Address), Address: [20]byte(log.Address), Data: append([]byte(nil), log.Data...)}
		for _, topic := range log.Topics {
			event.Topics = append(event.Topics, [32]byte(topic))
		}
		context.EVMEvents = append(context.EVMEvents, event)
		topics := make([]string, len(log.Topics))
		for index, topic := range log.Topics {
			topics[index] = topic.Hex()
		}
		// Chunk large event payloads rather than truncating ABI data.
		for offset := 0; offset < len(log.Data) || offset == 0; offset += 256 {
			end := offset + 256
			if end > len(log.Data) {
				end = len(log.Data)
			}
			encoded, _ := json.Marshal(map[string]any{"address": log.Address.Hex(), "topics": topics, "data": "0x" + hex.EncodeToString(log.Data[offset:end]), "offset": offset, "length": len(log.Data)})
			if err := context.Log("evm:" + string(encoded)); err != nil {
				return err
			}
		}
	}
	return nil
}

func evmMinimumRent(rent RentSysvar, size int) (uint64, error) {
	config := structure.RentConfig{LamportsPerByteYear: rent.LamportsPerByteYear, ExemptionThresholdYears: rent.ExemptionThresholdYears, AccountStorageOverheadSize: rent.AccountStorageOverheadSize}
	return config.MinimumBalance(size)
}
