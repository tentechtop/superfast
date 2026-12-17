package consensus

import (
	"context"
	"testing"

	"superfast-node/programs/stake"
	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

func TestHotStuff2SignedRegistrationsRejectDuplicateAndInvalidBLS(t *testing.T) {
	fixture := newPoSTestFixture(t)
	fixture.state = prepaidHotStuff2IssuanceForTest(t, fixture.state)
	set := fixture.validatorSetFromIndexes(t, 0)
	snapshot := mustEpochSnapshot(t, 0, 1, 8, mustHashFromText(t, "strict-registration-seed"), set)
	schedule := mustLeaderSchedule(t, snapshot)
	leaderID, _ := schedule.LeaderForSlot(1)
	valid, _ := stake.NewRegisterValidatorInstructionWithBLS(fixture.consensusKeys[1].PublicKey, fixture.blsKeys[1].PublicKey, "valid-peer", 0, stake.MinimumStakeLamports)
	duplicate := valid
	duplicate.P2PPeerID = "duplicate-peer"
	invalid, _ := stake.NewRegisterValidatorInstructionWithBLS(fixture.consensusKeys[3].PublicKey, []byte{0xff}, "invalid-peer", 0, stake.MinimumStakeLamports)
	transactions := []structure.Transaction{fixture.signStakeTransaction(t, 1, valid), fixture.signStakeTransaction(t, 2, duplicate), fixture.signStakeTransaction(t, 3, invalid)}
	executor := newPoSTestExecutor(t)
	parent := mustHashFromText(t, "strict-registration-parent")
	produced, err := (BlockProducer{ConsensusProtocol: HotStuff2Protocol, ChainID: "strict-registration", Executor: executor}).ProduceBlockWithReport(context.Background(), ProduceBlockRequest{TimestampUnixMilli: 1_800_000_000_001, GenesisTimestampUnixMilli: 1_800_000_000_000, ParentTimestampUnixMilli: 1_800_000_000_000, Slot: 1, Height: 1, EpochSnapshot: snapshot, Schedule: schedule, ParentHash: parent, PreviousQCHash: parent, ParentState: fixture.state, Transactions: transactions, BlockhashQueue: fixture.blockhashQueue, LeaderKeyPair: fixture.consensusKeyPairByID(t, leaderID)})
	if err != nil {
		t.Fatal(err)
	}
	if len(produced.Proposal.Transactions) != 1 || len(produced.RejectedTransactions) != 2 || fixture.registeredValidatorCount(t, produced.State) != 1 {
		t.Fatalf("invalid registration entered state: included=%d rejected=%d", len(produced.Proposal.Transactions), len(produced.RejectedTransactions))
	}
	verified, err := (ProposalVerifier{ConsensusProtocol: HotStuff2Protocol, ChainID: "strict-registration", Executor: executor}).VerifyProposal(context.Background(), VerifyProposalRequest{GenesisTimestampUnixMilli: 1_800_000_000_000, ParentTimestampUnixMilli: 1_800_000_000_000, Proposal: produced.Proposal, EpochSnapshot: snapshot, Schedule: schedule, ParentHash: parent, ParentState: fixture.state, BlockhashQueue: fixture.blockhashQueue, Leader: fixture.validatorByID(t, snapshot, leaderID)})
	if err != nil {
		t.Fatal(err)
	}
	assertSameStateRoot(t, produced.State, verified)
	value, err := stake.UnmarshalValidatorStateBinary(mustFindAccount(t, verified, fixture.validatorKeys[1].PublicKey).Account.Data)
	if err != nil || value.ActivationEpoch != 1 {
		t.Fatalf("registered member did not activate at next epoch: %+v %v", value, err)
	}
	if weight, err := stake.EffectiveStakeAtEpoch(value, 1); err != nil || weight != stake.MinimumStakeLamports {
		t.Fatalf("registered weight=%d %v", weight, err)
	}
	// The old profile retains its historical registration interpretation.
	legacy, err := executor.ExecuteTransaction(context.Background(), runtimepkg.TransactionRequest{ChainID: "legacy-registration", Slot: 1, Simulation: runtimepkg.TransactionSimulationInput{Transaction: transactions[2], Accounts: fixture.state.Accounts, BlockhashQueue: fixture.blockhashQueue, CurrentSlot: 1}})
	if err != nil || legacy.Execution.Status != structure.TransactionStatusConfirmed {
		t.Fatalf("legacy profile was changed: %v %+v", err, legacy.Execution.Error)
	}
}

func TestHotStuff2RegistrationRejectsIdentityPointAndDuplicateWithinTransaction(t *testing.T) {
	fixture := newPoSTestFixture(t)
	executor := newPoSTestExecutor(t)
	identity := make([]byte, 96)
	identity[0] = 0xc0
	for _, key := range [][]byte{nil, {0xff}, identity} {
		instruction, _ := stake.NewRegisterValidatorInstructionWithBLS(fixture.consensusKeys[1].PublicKey, key, "invalid-curve", 0, stake.MinimumStakeLamports)
		tx := fixture.signStakeTransaction(t, 1, instruction)
		result, err := executor.ExecuteTransaction(context.Background(), runtimepkg.TransactionRequest{ChainID: "strict-registration", Slot: 1, Simulation: runtimepkg.TransactionSimulationInput{StrictValidatorRegistration: true, Transaction: tx, Accounts: fixture.state.Accounts, BlockhashQueue: fixture.blockhashQueue, CurrentSlot: 1}})
		if err != nil || result.Execution.Status != structure.TransactionStatusFailed {
			t.Fatalf("invalid BLS accepted: %v %+v", err, result.Execution)
		}
	}
	instruction, _ := stake.NewRegisterValidatorInstructionWithBLS(fixture.consensusKeys[1].PublicKey, fixture.blsKeys[1].PublicKey, "valid-curve", 0, stake.MinimumStakeLamports)
	data, _ := instruction.MarshalBinary()
	tx := structure.Transaction{Accounts: []structure.AccountMeta{{PublicKey: fixture.stakerKeys[1].PublicKey, IsSigner: true, IsWritable: true}, {PublicKey: fixture.validatorKeys[1].PublicKey, IsWritable: true}, {PublicKey: fixture.validatorKeys[2].PublicKey, IsWritable: true}, {PublicKey: structure.DefaultBuiltinProgramIDs.Stake}}, Instructions: []structure.CompiledInstruction{{ProgramIDIndex: 3, AccountIndexes: []uint8{0, 1}, Data: data}, {ProgramIDIndex: 3, AccountIndexes: []uint8{0, 2}, Data: data}}, RecentBlockhash: fixture.blockhash}
	tx, err := tx.Sign(map[structure.PublicKey][]byte{fixture.stakerKeys[1].PublicKey: fixture.stakerKeys[1].PrivateKey})
	if err != nil {
		t.Fatal(err)
	}
	result, err := executor.ExecuteTransaction(context.Background(), runtimepkg.TransactionRequest{ChainID: "strict-registration", Slot: 1, Simulation: runtimepkg.TransactionSimulationInput{StrictValidatorRegistration: true, Transaction: tx, Accounts: fixture.state.Accounts, BlockhashQueue: fixture.blockhashQueue, CurrentSlot: 1}})
	if err != nil || result.Execution.Status != structure.TransactionStatusFailed {
		t.Fatalf("same-transaction duplicate accepted: %v", err)
	}
	for _, entry := range result.Execution.WrittenAccounts {
		if entry.Address == fixture.validatorKeys[1].PublicKey && len(entry.Account.Data) != 0 {
			t.Fatal("failed registration transaction leaked writes")
		}
	}
}
