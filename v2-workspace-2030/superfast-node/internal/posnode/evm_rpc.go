package posnode

import (
	"context"
	"encoding/hex"
	"fmt"
	"strconv"
	"strings"

	"superfast-node/blockchain"
	"superfast-node/rpc"
	"superfast-node/structure"
	"superfast-node/vm"
)

func (node *posNode) evmFinalizedRealm(ctx context.Context, request rpc.EVMRealmRequest) (rpc.EVMRealmResult, structure.Account, structure.Account, blockchain.Head, error) {
	if err := ctx.Err(); err != nil {
		return rpc.EVMRealmResult{}, structure.Account{}, structure.Account{}, blockchain.Head{}, err
	}
	program, err := decodePublicKey(request.Program, "EVM program")
	if err != nil {
		return rpc.EVMRealmResult{}, structure.Account{}, structure.Account{}, blockchain.Head{}, err
	}
	head := node.ledger.Head()
	state, err := node.ledger.StateAtBlockHash(head.FinalizedHash)
	if err != nil {
		return rpc.EVMRealmResult{}, structure.Account{}, structure.Account{}, head, err
	}
	var programAccount structure.Account
	for _, entry := range state.Accounts {
		if entry.Address == program {
			programAccount = entry.Account
			break
		}
	}
	if _, err = (vm.EVMLoader{}).Load(vm.ProgramAccount{Address: vm.Address(program), Owner: vm.Address(programAccount.Owner), Executable: programAccount.Executable, Data: programAccount.Data}, vm.Address(structure.DefaultBuiltinProgramIDs.BPFLoader)); err != nil {
		return rpc.EVMRealmResult{}, structure.Account{}, structure.Account{}, head, err
	}
	var wanted structure.PublicKey
	if request.State != "" {
		wanted, err = decodePublicKey(request.State, "EVM state")
		if err != nil {
			return rpc.EVMRealmResult{}, structure.Account{}, structure.Account{}, head, err
		}
	}
	var found bool
	var result rpc.EVMRealmResult
	var realm structure.Account
	for _, entry := range state.Accounts {
		if wanted != (structure.PublicKey{}) && entry.Address != wanted {
			continue
		}
		if entry.Account.Owner != program || entry.Account.Executable {
			continue
		}
		info, readErr := vm.InspectEVMRealm(node.config.ChainID, vm.Address(program), vm.Address(entry.Address), entry.Account.Data)
		if readErr != nil || (!info.Initialized && wanted == (structure.PublicKey{})) {
			continue
		}
		if found {
			return rpc.EVMRealmResult{}, structure.Account{}, structure.Account{}, head, fmt.Errorf("EVM program has multiple realms; state must be explicit")
		}
		found = true
		realm = entry.Account
		result = rpc.EVMRealmResult{Program: program.String(), State: entry.Address.String(), Root: info.Root, ChainID: info.ChainID, Initialized: info.Initialized, BackingLamports: strconv.FormatUint(info.BackingLamports, 10), Commitment: "finalized", Height: head.FinalizedHeight}
	}
	if !found {
		return result, realm, programAccount, head, fmt.Errorf("EVM realm not found in finalized state")
	}
	result.TimestampUnix = node.config.GenesisStartMs / 1000
	if head.FinalizedHeight > 0 {
		proposal, available, readErr := node.ledger.BlockByHash(head.FinalizedHash)
		if readErr != nil || !available {
			return result, realm, programAccount, head, fmt.Errorf("finalized EVM block is unavailable")
		}
		result.TimestampUnix = proposal.Header.TimestampUnixMilli / 1000
	}
	return result, realm, programAccount, head, nil
}

func (node *posNode) GetEVMCode(ctx context.Context, request rpc.EVMCodeRequest) (rpc.EVMCodeResult, error) {
	info, realm, _, head, err := node.evmFinalizedRealm(ctx, rpc.EVMRealmRequest{Program: request.Program, State: request.State})
	if err != nil {
		return rpc.EVMCodeResult{}, err
	}
	program, _ := structure.PublicKeyFromBase58(info.Program)
	address, _ := structure.PublicKeyFromBase58(info.State)
	var to [20]byte
	if request.To != "" {
		data, err := hex.DecodeString(strings.TrimPrefix(request.To, "0x"))
		if err != nil || len(data) != 20 {
			return rpc.EVMCodeResult{}, fmt.Errorf("invalid EVM target")
		}
		copy(to[:], data)
	}
	code, err := vm.EVMRealmCode(node.config.ChainID, vm.Address(program), vm.Address(address), realm.Data, to)
	if err != nil {
		return rpc.EVMCodeResult{}, err
	}
	balance, err := vm.EVMRealmBalance(node.config.ChainID, vm.Address(program), vm.Address(address), realm.Data, to)
	return rpc.EVMCodeResult{CodeHex: "0x" + hex.EncodeToString(code), BalanceWei: balance, Commitment: "finalized", Height: head.FinalizedHeight}, err
}
func (node *posNode) GetEVMRealm(ctx context.Context, request rpc.EVMRealmRequest) (rpc.EVMRealmResult, error) {
	result, _, _, _, err := node.evmFinalizedRealm(ctx, request)
	return result, err
}
func (node *posNode) CallEVM(ctx context.Context, request rpc.EVMCallRequest) (rpc.EVMCallResult, error) {
	info, realm, programAccount, head, err := node.evmFinalizedRealm(ctx, rpc.EVMRealmRequest{Program: request.Program, State: request.State})
	if err != nil {
		return rpc.EVMCallResult{}, err
	}
	if !info.Initialized {
		return rpc.EVMCallResult{}, fmt.Errorf("EVM realm is not initialized")
	}
	gas := request.GasLimit
	if gas == 0 {
		gas = 1_400_000
	}
	if gas > 1_400_000 || len(request.DataHex) > 120*1024+2 {
		return rpc.EVMCallResult{}, fmt.Errorf("EVM query resource limit")
	}
	data, err := hex.DecodeString(strings.TrimPrefix(request.DataHex, "0x"))
	if err != nil {
		return rpc.EVMCallResult{}, err
	}
	instruction := structure.EVMInstruction{Operation: structure.EVMOperationCall, GasLimit: gas, Data: data}
	if request.To != "" {
		address, err := hex.DecodeString(strings.TrimPrefix(request.To, "0x"))
		if err != nil || len(address) != 20 {
			return rpc.EVMCallResult{}, fmt.Errorf("invalid EVM target")
		}
		copy(instruction.To[:], address)
	}
	encoded, err := instruction.MarshalBinary()
	if err != nil {
		return rpc.EVMCallResult{}, err
	}
	program, _ := structure.PublicKeyFromBase58(info.Program)
	stateAddress, _ := structure.PublicKeyFromBase58(info.State)
	var caller structure.PublicKey
	if request.Caller != "" {
		caller, err = decodePublicKey(request.Caller, "EVM caller")
		if err != nil {
			return rpc.EVMCallResult{}, err
		}
	}
	if caller == program || caller == stateAddress {
		return rpc.EVMCallResult{}, fmt.Errorf("invalid EVM query caller")
	}
	timestamp := node.config.GenesisStartMs / 1000
	finalizedSlot := uint64(0)
	if head.FinalizedHeight > 0 {
		proposal, found, err := node.ledger.BlockByHash(head.FinalizedHash)
		if err != nil || !found {
			return rpc.EVMCallResult{}, fmt.Errorf("finalized EVM block is unavailable")
		}
		timestamp = proposal.Header.TimestampUnixMilli / 1000
		finalizedSlot = proposal.Header.Slot
	}
	hashes, err := node.evmBlockHashes(head.FinalizedHash)
	if err != nil {
		return rpc.EVMCallResult{}, err
	}
	rent := structure.DefaultRentConfig
	result, err := vm.NewRuntime(vm.Address(structure.DefaultBuiltinProgramIDs.BPFLoader)).Execute(vm.Invocation{
		ReadOnly: true, ChainID: node.config.ChainID, BlockHeight: head.FinalizedHeight, BlockHashes: hashes, CurrentSlot: finalizedSlot,
		ProgramID: vm.Address(program), SystemProgramID: vm.Address(structure.DefaultBuiltinProgramIDs.System),
		ProgramAccount:  vm.ProgramAccount{Address: vm.Address(program), Owner: vm.Address(programAccount.Owner), Executable: true, Data: programAccount.Data},
		Accounts:        []vm.Account{{Address: vm.Address(stateAddress), Owner: vm.Address(program), Lamports: realm.Lamports, Data: realm.Data, IsWritable: true}, {Address: vm.Address(caller), Owner: vm.Address(structure.DefaultBuiltinProgramIDs.System), IsSigner: true}},
		InstructionData: encoded, ComputeLimit: gas, Sysvars: vm.Sysvars{Clock: vm.ClockSysvar{Slot: finalizedSlot, UnixTimestamp: timestamp}, Rent: vm.RentSysvar{LamportsPerByteYear: rent.LamportsPerByteYear, ExemptionThresholdYears: rent.ExemptionThresholdYears, AccountStorageOverheadSize: rent.AccountStorageOverheadSize}},
	})
	if err != nil {
		return rpc.EVMCallResult{}, err
	}
	if err := ctx.Err(); err != nil {
		return rpc.EVMCallResult{}, err
	}
	output := "0x"
	if result.ReturnData != nil {
		output += hex.EncodeToString(result.ReturnData.Data)
	}
	return rpc.EVMCallResult{ReturnDataHex: output, ComputeUnitsConsumed: result.UnitsConsumed, Commitment: "finalized", Height: head.FinalizedHeight}, nil
}
