package treasurybudget

import (
	"encoding/binary"
	"fmt"
	"math"

	"superfast-node/runtime"
	"superfast-node/structure"
)

const (
	ConfigureGovernance uint8 = iota + 1
	AssignBeneficiary
	ReleaseBudget
	ClaimVested
)

type Instruction struct {
	Type        uint8
	Purpose     structure.TreasuryPurpose
	Nonce       uint64
	Amount      uint64
	Beneficiary structure.PublicKey
	Threshold   uint8
	Governors   []structure.PublicKey
}

func (instruction Instruction) MarshalBinary() ([]byte, error) {
	if len(instruction.Governors) > structure.MaxTreasuryGovernors {
		return nil, fmt.Errorf("treasury: too many governors")
	}
	data := []byte{1, instruction.Type, byte(instruction.Purpose)}
	data = binary.LittleEndian.AppendUint64(data, instruction.Nonce)
	data = binary.LittleEndian.AppendUint64(data, instruction.Amount)
	data = append(data, instruction.Beneficiary[:]...)
	data = append(data, instruction.Threshold, byte(len(instruction.Governors)))
	for _, governor := range instruction.Governors {
		data = append(data, governor[:]...)
	}
	return data, nil
}

func UnmarshalInstruction(data []byte) (Instruction, error) {
	var instruction Instruction
	if len(data) < 53 || data[0] != 1 || len(data) != 53+32*int(data[52]) || data[52] > structure.MaxTreasuryGovernors {
		return instruction, fmt.Errorf("treasury: malformed instruction")
	}
	instruction.Type, instruction.Purpose = data[1], structure.TreasuryPurpose(data[2])
	instruction.Nonce, instruction.Amount = binary.LittleEndian.Uint64(data[3:11]), binary.LittleEndian.Uint64(data[11:19])
	copy(instruction.Beneficiary[:], data[19:51])
	instruction.Threshold = data[51]
	for offset := 53; offset < len(data); offset += 32 {
		var key structure.PublicKey
		copy(key[:], data[offset:offset+32])
		instruction.Governors = append(instruction.Governors, key)
	}
	return instruction, nil
}

type Program struct{}

func NewProgram() Program                      { return Program{} }
func (Program) ProgramID() structure.PublicKey { return structure.TreasuryBudgetProgramID }

func (Program) Execute(context runtime.InstructionContext) error {
	instruction, err := UnmarshalInstruction(context.Instruction.Data)
	if err != nil {
		return err
	}
	addressAt := func(index int) (structure.PublicKey, error) {
		if index >= len(context.Instruction.AccountIndexes) {
			return structure.PublicKey{}, fmt.Errorf("treasury: missing instruction account")
		}
		keyIndex := int(context.Instruction.AccountIndexes[index])
		if keyIndex >= len(context.Message.AccountKeys) {
			return structure.PublicKey{}, fmt.Errorf("treasury: invalid account index")
		}
		return context.Message.AccountKeys[keyIndex], nil
	}
	governanceAddress, err := addressAt(0)
	if err != nil || governanceAddress != structure.TreasuryGovernanceAccountID {
		return fmt.Errorf("treasury: wrong governance account")
	}
	governanceAccount, exists := context.Accounts[governanceAddress]
	if !exists || governanceAccount.Owner != structure.TreasuryBudgetProgramID || governanceAccount.Executable {
		return fmt.Errorf("treasury: invalid governance owner")
	}
	governance, err := UnmarshalGovernance(governanceAccount.Data)
	if err != nil {
		return err
	}
	if context.ChainID == "" || governance.ChainHash != ChainHash(context.ChainID) {
		return fmt.Errorf("treasury: wrong chain")
	}
	if instruction.Type == ConfigureGovernance {
		if len(governance.Governors) != 0 {
			return fmt.Errorf("treasury: governance is already configured")
		}
		if !runtime.IsSignerAddress(governance.Authority, context.Message) {
			return fmt.Errorf("treasury: original treasury authority must sign governance initialization")
		}
		governance.Threshold, governance.Governors = instruction.Threshold, instruction.Governors
		if governance.Threshold == 0 {
			return fmt.Errorf("treasury: an empty governance configuration cannot unlock budgets")
		}
		data, err := governance.MarshalBinary()
		if err != nil {
			return err
		}
		governanceAccount.Data = data
		context.Accounts[governanceAddress] = governanceAccount
		return nil
	}
	if len(governance.Governors) == 0 {
		return fmt.Errorf("treasury: budgets are locked until multisig governance is configured")
	}
	budgetAddress, err := addressAt(1)
	if err != nil || budgetAddress != structure.TreasuryPurposeAccountID(instruction.Purpose) {
		return fmt.Errorf("treasury: wrong purpose account")
	}
	account, exists := context.Accounts[budgetAddress]
	if !exists || account.Owner != structure.TreasuryBudgetProgramID || account.Executable {
		return fmt.Errorf("treasury: invalid budget owner")
	}
	state, err := UnmarshalBudget(account.Data)
	if err != nil {
		return err
	}
	if state.Purpose != instruction.Purpose || state.ChainHash != governance.ChainHash || state.Policy.Hash() != governance.PolicyHash {
		return fmt.Errorf("treasury: budget identity or policy mismatch")
	}
	if instruction.Nonce != state.Nonce || state.Nonce == math.MaxUint64 {
		return fmt.Errorf("treasury: invalid or exhausted budget nonce")
	}
	if context.BlockTimestampUnix <= 0 || context.BlockTimestampUnix > math.MaxInt64/1000 {
		return fmt.Errorf("treasury: explicit signed block time required")
	}
	timestamp := context.BlockTimestampUnix * 1000
	if timestamp < state.LastActionUnixMilli {
		return fmt.Errorf("treasury: block time moved backwards")
	}
	if instruction.Type == AssignBeneficiary {
		if err := requireQuorum(governance, context); err != nil {
			return err
		}
		if !state.Purpose.IsVested() || !state.Beneficiary.IsZero() || instruction.Beneficiary.IsZero() || structure.IsTreasuryBudgetAddress(instruction.Beneficiary) || structure.IsConsensusReservedAddress(instruction.Beneficiary) {
			return fmt.Errorf("treasury: beneficiary must be configured once for a vested budget")
		}
		state.Beneficiary = instruction.Beneficiary
	} else {
		recipient, err := addressAt(2)
		if err != nil {
			return err
		}
		if recipient == budgetAddress || structure.IsTreasuryBudgetAddress(recipient) || structure.IsConsensusReservedAddress(recipient) {
			return fmt.Errorf("treasury: invalid recipient")
		}
		recipientAccount, exists := context.Accounts[recipient]
		if !exists || recipientAccount.Owner != structure.DefaultBuiltinProgramIDs.System || recipientAccount.Executable || len(recipientAccount.Data) != 0 {
			return fmt.Errorf("treasury: recipient must be a native system wallet; EVM funding uses its normal backed value transfer")
		}
		if instruction.Amount == 0 || instruction.Amount > state.Allocation-state.Spent {
			return fmt.Errorf("treasury: amount exceeds remaining purpose budget")
		}
		switch instruction.Type {
		case ReleaseBudget:
			if state.Purpose.IsVested() {
				return fmt.Errorf("treasury: vested budget cannot bypass its time lock")
			}
			if err := requireQuorum(governance, context); err != nil {
				return err
			}
		case ClaimVested:
			if !state.Purpose.IsVested() || state.Beneficiary.IsZero() || recipient != state.Beneficiary || !runtime.IsSignerAddress(state.Beneficiary, context.Message) {
				return fmt.Errorf("treasury: designated beneficiary must sign and receive its claim")
			}
			vested := state.Vested(timestamp)
			if vested < state.Spent || instruction.Amount > vested-state.Spent {
				return fmt.Errorf("treasury: claim exceeds vested entitlement")
			}
		default:
			return fmt.Errorf("treasury: unsupported instruction")
		}
		remaining := state.Allocation - state.Spent
		if state.RentReserve > math.MaxUint64-remaining || account.Lamports < state.RentReserve+remaining {
			return fmt.Errorf("treasury: purpose budget is not fully funded")
		}
		if err := runtime.TransferLamports(budgetAddress, recipient, instruction.Amount, context.Accounts, context.RentConfig); err != nil {
			return err
		}
		state.Spent += instruction.Amount
		account = context.Accounts[budgetAddress]
	}
	state.Nonce++
	state.LastActionUnixMilli = timestamp
	data, err := state.MarshalBinary()
	if err != nil {
		return err
	}
	account.Data = data
	context.Accounts[budgetAddress] = account
	return nil
}

func requireQuorum(governance GovernanceState, context runtime.InstructionContext) error {
	count := uint8(0)
	for _, governor := range governance.Governors {
		if runtime.IsSignerAddress(governor, context.Message) {
			count++
		}
	}
	if count < governance.Threshold {
		return fmt.Errorf("treasury: insufficient multisig signatures")
	}
	return nil
}
