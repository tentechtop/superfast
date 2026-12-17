package runtime

import (
	"testing"

	"superfast-node/structure"
)

func TestTreasuryGuardRejectsForeignWritesAndCreation(t *testing.T) {
	for _, address := range []structure.PublicKey{structure.TreasuryGovernanceAccountID, structure.TreasuryPurposeAccountID(structure.TreasuryTeam), structure.TreasuryPurposeAccountID(structure.TreasuryAirdrop), structure.TreasuryBudgetProgramID} {
		for _, program := range []structure.PublicKey{structure.DefaultBuiltinProgramIDs.System, structure.DefaultBuiltinProgramIDs.Stake, structure.DefaultBuiltinProgramIDs.Token, structure.DefaultBuiltinProgramIDs.BPFLoader, testPublicKey(230)} {
			keys := []structure.PublicKey{address, program}
			message := structure.ResolvedMessage{AccountKeys: keys, StaticAccountKeys: keys, Header: structure.MessageHeader{NumReadonlyUnsignedAccounts: 1}}
			instruction := structure.CompiledInstruction{ProgramIDIndex: 1, AccountIndexes: []uint8{0}}
			before := map[structure.PublicKey]structure.Account{address: {Lamports: 100_000_000, Owner: structure.TreasuryBudgetProgramID, Data: []byte{1, 2, 3}}}
			for _, mutate := range []func(map[structure.PublicKey]structure.Account){
				func(a map[structure.PublicKey]structure.Account) { s := a[address]; s.Data[0]++; a[address] = s },
				func(a map[structure.PublicKey]structure.Account) { s := a[address]; s.Owner = program; a[address] = s },
				func(a map[structure.PublicKey]structure.Account) { delete(a, address) },
				func(a map[structure.PublicKey]structure.Account) { s := a[address]; s.RentEpoch++; a[address] = s },
			} {
				after := cloneAccountMap(before)
				mutate(after)
				if err := ValidateInstructionWrites(instruction, message, before, after, structure.DefaultBuiltinProgramIDs); err == nil {
					t.Fatal("foreign program modified a locked treasury account")
				}
			}
			if err := ValidateInstructionWrites(instruction, message, before, cloneAccountMap(before), structure.DefaultBuiltinProgramIDs); err != nil {
				t.Fatalf("read-only treasury access rejected: %v", err)
			}
			after := cloneAccountMap(before)
			before = map[structure.PublicKey]structure.Account{}
			if err := ValidateInstructionWrites(instruction, message, before, after, structure.DefaultBuiltinProgramIDs); err == nil {
				t.Fatal("foreign program created a treasury address")
			}
		}
	}
}
