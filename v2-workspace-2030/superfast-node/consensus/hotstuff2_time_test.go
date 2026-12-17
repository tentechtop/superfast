package consensus

import (
	"context"
	"testing"
	"time"
)

func TestHotStuff2TimestampRulesAndHistoricalReplay(t *testing.T) {
	now := time.UnixMilli(1_800_000_000_000)
	genesis, parent := now.Add(-time.Hour).UnixMilli(), now.Add(-time.Second).UnixMilli()
	for _, timestamp := range []int64{-1, genesis - 1, parent - 1} {
		if err := ValidateHotStuff2Timestamp(timestamp, parent, genesis); err == nil {
			t.Fatalf("accepted invalid timestamp %d", timestamp)
		}
	}
	for _, timestamp := range []int64{parent, now.UnixMilli(), now.Add(2 * time.Second).UnixMilli()} {
		if err := ValidateHotStuff2ProposalTime(timestamp, parent, genesis, now, 2*time.Second); err != nil {
			t.Fatal(err)
		}
	}
	future := now.Add(365 * 24 * time.Hour).UnixMilli()
	if err := ValidateHotStuff2ProposalTime(future, parent, genesis, now, 2*time.Second); err == nil {
		t.Fatal("accepted far-future online proposal")
	}
	if err := ValidateHotStuff2Timestamp(future, parent, genesis); err != nil {
		t.Fatal("historical validation used local wall clock")
	}
}

func TestHotStuff2ProposalVerifierRejectsInvalidEVMTimeBeforeExecution(t *testing.T) {
	leaderKey, snapshot, schedule, leader := blockResourceConsensusFixture(t)
	parentHash := parallelTestHash(232)
	executor := &blockResourceTestExecutor{}
	for _, timestamp := range []int64{-1000, 999, 1999} {
		header := BlockHeader{ConsensusProtocol: HotStuff2Protocol, ChainID: "clock-review", Slot: 1, Height: 1, ParentHash: parentHash, LeaderID: leader.ValidatorID, EpochID: snapshot.EpochID, EpochSnapshotRoot: snapshot.SnapshotStateRoot, TimestampUnixMilli: timestamp}
		bytes, err := header.SignBytes()
		if err != nil {
			t.Fatal(err)
		}
		signature, err := leaderKey.Sign(bytes)
		if err != nil {
			t.Fatal(err)
		}
		_, err = (ProposalVerifier{ConsensusProtocol: HotStuff2Protocol, ChainID: "clock-review", Executor: executor}).VerifyProposal(context.Background(), VerifyProposalRequest{Proposal: BlockProposal{Header: header, LeaderSignature: signature}, EpochSnapshot: snapshot, Schedule: schedule, ParentHash: parentHash, Leader: leader, ParentTimestampUnixMilli: 2000, GenesisTimestampUnixMilli: 1000})
		if err == nil {
			t.Fatalf("accepted invalid EVM timestamp %d", timestamp)
		}
	}
	if executor.calls.Load() != 0 {
		t.Fatal("invalid clock executed transactions")
	}
}
