package runtime

import (
	"reflect"
	"strings"
	"testing"

	"superfast-node/structure"
)

func TestIssuanceGuardRejectsEveryReservedAccountMutation(t *testing.T) {
	mutations := []struct {
		name  string
		apply func(map[structure.PublicKey]structure.Account, structure.PublicKey)
	}{
		{"data", func(accounts map[structure.PublicKey]structure.Account, address structure.PublicKey) {
			account := accounts[address]
			account.Data[0]++
			accounts[address] = account
		}},
		{"owner", func(accounts map[structure.PublicKey]structure.Account, address structure.PublicKey) {
			account := accounts[address]
			account.Owner = testPublicKey(200)
			accounts[address] = account
		}},
		{"executable", func(accounts map[structure.PublicKey]structure.Account, address structure.PublicKey) {
			account := accounts[address]
			account.Executable = !account.Executable
			accounts[address] = account
		}},
		{"rent_epoch", func(accounts map[structure.PublicKey]structure.Account, address structure.PublicKey) {
			account := accounts[address]
			account.RentEpoch++
			accounts[address] = account
		}},
		{"delete", func(accounts map[structure.PublicKey]structure.Account, address structure.PublicKey) {
			delete(accounts, address)
		}},
	}
	programs := []structure.PublicKey{structure.DefaultBuiltinProgramIDs.System, structure.DefaultBuiltinProgramIDs.Stake, structure.DefaultBuiltinProgramIDs.Token, structure.HotStuff2IssuanceOwnerID, testPublicKey(201)}
	for _, address := range []structure.PublicKey{structure.HotStuff2IssuanceAccountID, structure.HotStuff2IssuanceOwnerID} {
		for programIndex, program := range programs {
			for _, mutation := range mutations {
				t.Run(address.String()+"/program_"+string(rune('0'+programIndex))+"/"+mutation.name, func(t *testing.T) {
					before, message, instruction := issuanceGuardFixture(address, program)
					after := cloneAccountMap(before)
					mutation.apply(after, address)
					err := ValidateInstructionWrites(instruction, message, before, after, structure.DefaultBuiltinProgramIDs)
					if err == nil || !strings.Contains(err.Error(), "issuance account is read-only") {
						t.Fatalf("reserved account mutation was not rejected by its guard: %v", err)
					}
				})
			}
			t.Run(address.String()+"/create_"+string(rune('0'+programIndex)), func(t *testing.T) {
				before, message, instruction := issuanceGuardFixture(address, program)
				delete(before, address)
				after := cloneAccountMap(before)
				// A zero-balance creation keeps aggregate lamports unchanged, so the
				// reserved-address rule must reject it independently of conservation.
				after[address] = structure.Account{Owner: structure.HotStuff2IssuanceOwnerID}
				err := ValidateInstructionWrites(instruction, message, before, after, structure.DefaultBuiltinProgramIDs)
				if err == nil || !strings.Contains(err.Error(), "issuance account is read-only") {
					t.Fatalf("reserved address creation was accepted: %v", err)
				}
			})
		}
	}
}

func TestIssuanceGuardAllowsReadOnlyObservation(t *testing.T) {
	for _, address := range []structure.PublicKey{structure.HotStuff2IssuanceAccountID, structure.HotStuff2IssuanceOwnerID} {
		before, message, instruction := issuanceGuardFixture(address, testPublicKey(202))
		message.Header.NumReadonlyUnsignedAccounts = uint8(len(message.AccountKeys))
		if err := ValidateInstructionWrites(instruction, message, before, cloneAccountMap(before), structure.DefaultBuiltinProgramIDs); err != nil {
			t.Fatal(err)
		}
		// Mentioning an absent reserved address is also harmless when the program
		// merely reads it and creates no account.
		delete(before, address)
		if err := ValidateInstructionWrites(instruction, message, before, cloneAccountMap(before), structure.DefaultBuiltinProgramIDs); err != nil {
			t.Fatal(err)
		}
	}
}

type issuanceGuardNestedProgram struct {
	id       structure.PublicKey
	reserved structure.PublicKey
	invoke   ProgramHandler
}

func (program issuanceGuardNestedProgram) ProgramID() structure.PublicKey { return program.id }
func (program issuanceGuardNestedProgram) Execute(context InstructionContext) error {
	// Model the shared-account write made by a nested handler. The outer sandbox
	// must check consensus-reserved state even if the nested call returns success.
	nested := context
	nested.InvocationDepth++
	nested.Instruction.ProgramIDIndex = 3
	nested.SignerOverrides = map[structure.PublicKey]struct{}{program.reserved: {}}
	return program.invoke(nested)
}

type issuanceGuardWriterProgram struct {
	id, reserved structure.PublicKey
}

func (program issuanceGuardWriterProgram) ProgramID() structure.PublicKey { return program.id }
func (program issuanceGuardWriterProgram) Execute(context InstructionContext) error {
	account := context.Accounts[program.reserved]
	account.Data[0]++
	context.Accounts[program.reserved] = account
	return nil
}

func TestIssuanceGuardRejectsNestedProgramWritesWithoutLeakingState(t *testing.T) {
	for _, address := range []structure.PublicKey{structure.HotStuff2IssuanceAccountID, structure.HotStuff2IssuanceOwnerID} {
		programID := testPublicKey(203)
		accounts, message, instruction := issuanceGuardFixture(address, programID)
		before := cloneAccountMap(accounts)
		innerProgramID := testPublicKey(205)
		message.AccountKeys = append(message.AccountKeys, innerProgramID)
		message.StaticAccountKeys = append([]structure.PublicKey(nil), message.AccountKeys...)
		message.Header.NumReadonlyUnsignedAccounts = 2
		innerRegistry, err := NewProgramRegistry(issuanceGuardWriterProgram{id: innerProgramID, reserved: address})
		if err != nil {
			t.Fatal(err)
		}
		registry, err := NewProgramRegistry(issuanceGuardNestedProgram{id: programID, reserved: address, invoke: innerRegistry.Execute})
		if err != nil {
			t.Fatal(err)
		}
		_, _, err = ExecuteInstructionSandbox(0, instruction, message, accounts, TransactionSimulationInput{
			BuiltinPrograms: structure.DefaultBuiltinProgramIDs, ComputeBudget: structure.ComputeBudgetLimits{MaxComputeUnits: 100_000},
		}, registry)
		if err == nil || !strings.Contains(err.Error(), "issuance account is read-only") {
			t.Fatalf("nested write was accepted: %v", err)
		}
		if !reflect.DeepEqual(accounts, before) {
			t.Fatal("rejected nested write leaked into the outer account set")
		}
	}
}

func issuanceGuardFixture(address, program structure.PublicKey) (map[structure.PublicKey]structure.Account, structure.ResolvedMessage, structure.CompiledInstruction) {
	keys := []structure.PublicKey{address, testPublicKey(204), program}
	return map[structure.PublicKey]structure.Account{address: {Lamports: 100_000_000, Owner: structure.HotStuff2IssuanceOwnerID, Data: make([]byte, structure.HotStuff2IssuanceAccountDataSize)}},
		structure.ResolvedMessage{Header: structure.MessageHeader{NumReadonlyUnsignedAccounts: 1}, AccountKeys: keys, StaticAccountKeys: keys},
		structure.CompiledInstruction{ProgramIDIndex: 2, AccountIndexes: []uint8{0, 1}}
}
