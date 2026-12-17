package structure

// ProgramBudgetKind is selected from the actual executable program account,
// never from user-controlled instruction bytes.
type ProgramBudgetKind uint8

const (
	UnknownProgramBudget ProgramBudgetKind = iota
	LegacyProgramBudget
	EVMProgramBudget
)

type ProgramBudgetResolver func(PublicKey) ProgramBudgetKind

func NewProgramBudgetResolver(accounts []AddressedAccount) ProgramBudgetResolver {
	kinds := make(map[PublicKey]ProgramBudgetKind, len(accounts))
	for _, account := range accounts {
		kind := UnknownProgramBudget
		if account.Account.Executable {
			kind = LegacyProgramBudget
		}
		if account.Account.Executable && len(account.Account.Data) >= 4 && string(account.Account.Data[:4]) == "EVM1" {
			kind = EVMProgramBudget
		}
		kinds[account.Address] = kind
	}
	return func(address PublicKey) ProgramBudgetKind { return kinds[address] }
}

// NewAdmissionProgramBudgetResolver treats every program changed by a loader
// instruction in this candidate block as unresolved. This covers deployment,
// finalization and legacy-to-EVM upgrades before subsequent calls. Admission
// reserves capacity; each transaction's actual fee uses its execution state.
func NewAdmissionProgramBudgetResolver(accounts []AddressedAccount, transactions []Transaction, programIDs BuiltinProgramIDs) ProgramBudgetResolver {
	if programIDs == (BuiltinProgramIDs{}) {
		programIDs = DefaultBuiltinProgramIDs
	}
	base := NewProgramBudgetResolver(accounts)
	changed := make(map[PublicKey]struct{})
	for _, transaction := range transactions {
		message, err := transaction.SuperfastMessage()
		if err != nil {
			continue // The estimator independently validates each message.
		}
		for _, instruction := range message.Instructions {
			if int(instruction.ProgramIDIndex) >= len(message.AccountKeys) || message.AccountKeys[instruction.ProgramIDIndex] != programIDs.BPFLoader || len(instruction.AccountIndexes) == 0 {
				continue
			}
			if index := int(instruction.AccountIndexes[0]); index < len(message.AccountKeys) {
				changed[message.AccountKeys[index]] = struct{}{}
			}
		}
	}
	return func(address PublicKey) ProgramBudgetKind {
		if _, exists := changed[address]; exists {
			return UnknownProgramBudget
		}
		return base(address)
	}
}
