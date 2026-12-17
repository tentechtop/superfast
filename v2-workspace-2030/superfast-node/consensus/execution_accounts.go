package consensus

import (
	"fmt"

	"superfast-node/structure"
	"superfast-node/vm"
)

func indexExecutionAccounts(state ChainState) (map[structure.PublicKey]int, error) {
	index := make(map[structure.PublicKey]int, len(state.Accounts))
	for i, entry := range state.Accounts {
		if _, exists := index[entry.Address]; exists {
			return nil, fmt.Errorf("consensus: duplicate execution account %d", i)
		}
		if err := entry.Validate(); err != nil {
			return nil, fmt.Errorf("consensus: execution account %d: %w", i, err)
		}
		index[entry.Address] = i
	}
	return index, nil
}

// The block owns its initial deep clone. Workers have joined before writes are
// applied, so cloning the complete state for every transaction is unnecessary.
func applyOwnedExecutionWrites(state ChainState, index map[structure.PublicKey]int, writes []structure.AddressedAccount) ChainState {
	for _, write := range writes {
		i, exists := index[write.Address]
		if !exists && isBuiltinProgramPlaceholder(write) {
			continue
		}
		entry := write.Clone()
		if exists {
			state.Accounts[i] = entry
		} else {
			index[write.Address] = len(state.Accounts)
			state.Accounts = append(state.Accounts, entry)
		}
	}
	return state
}

// Fixed transfers and loaded EVM calls read only their declared native accounts.
// Stake registration, deployment, address tables and unknown programs retain
// their complete global view. Runtime authorization and rollback are unchanged.
func transferExecutionAccounts(tx structure.Transaction, state ChainState, index map[structure.PublicKey]int) []structure.AddressedAccount {
	message, err := tx.SuperfastMessage()
	if err != nil || message.UsesAddressTable || len(message.AddressTableLookups) != 0 || len(message.Instructions) == 0 {
		return state.Accounts
	}
	for _, instruction := range message.Instructions {
		if int(instruction.ProgramIDIndex) >= len(message.AccountKeys) {
			return state.Accounts
		}
		program := message.AccountKeys[instruction.ProgramIDIndex]
		if program == structure.DefaultBuiltinProgramIDs.System {
			decoded, err := structure.UnmarshalSystemInstructionBinary(instruction.Data)
			if err != nil || decoded.Type != structure.SystemInstructionTransfer {
				return state.Accounts
			}
		} else {
			i, ok := index[program]
			if !ok {
				return state.Accounts
			}
			account := state.Accounts[i].Account
			if !account.Executable || account.Owner != structure.DefaultBuiltinProgramIDs.BPFLoader || !vm.IsEVMBytecode(account.Data) {
				return state.Accounts
			}
			decoded, err := structure.DecodeEVMInstruction(instruction.Data)
			if err != nil || decoded.Operation != structure.EVMOperationCall {
				return state.Accounts
			}
		}
	}
	accounts := make([]structure.AddressedAccount, 0, len(message.AccountKeys))
	for _, key := range message.AccountKeys {
		if i, exists := index[key]; exists {
			accounts = append(accounts, state.Accounts[i])
		}
	}
	return accounts
}
