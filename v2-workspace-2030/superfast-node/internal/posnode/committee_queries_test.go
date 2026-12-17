package posnode

import (
	"context"
	"reflect"
	"testing"

	"superfast-node/consensus"
	"superfast-node/database"
)

func TestHistoricalLeaderQueryRejectsCurrentCommitteeEpochOrRoot(t *testing.T) {
	for _, differentEpoch := range []bool{false, true} {
		name := "different-root-in-same-epoch"
		if differentEpoch {
			name = "different-epoch"
		}
		t.Run(name, func(t *testing.T) {
			db, err := database.OpenStore(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true, SyncWrites: true})
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			node := newConsensusStatusTestNodeWithDatabase(t, db)
			slot := node.ledger.Head().Slot + 3
			leader := commitScheduledLeaderBlock(t, node, slot, node.ledger.Head().Height+1)
			publication := node.committee.Load()
			validators := publication.Epoch.Validators
			for index := range validators {
				if validators[index].ValidatorID == leader.ValidatorID {
					validators[index].StakeLamports += 123
					validators[index].CommissionBps += 321
				}
			}
			set, err := consensus.NewValidatorSet(validators)
			if err != nil {
				t.Fatal(err)
			}
			epoch, start := publication.Epoch.EpochID, publication.Epoch.StartSlot
			if differentEpoch {
				epoch++
				start = publication.Epoch.EndSlot + 1
			}
			snapshot, err := consensus.NewEpochSnapshot(epoch, start, node.config.EpochSlots, publication.Epoch.RandomSeed, set)
			if err != nil {
				t.Fatal(err)
			}
			schedule, err := consensus.NewLeaderSchedule(snapshot)
			if err != nil {
				t.Fatal(err)
			}
			node.committee.Publish(snapshot, schedule)
			before, head := node.committee.Load(), node.ledger.Head()
			result, err := node.GetBlock(context.Background(), slot)
			if err != nil {
				t.Fatal(err)
			}
			if result.LeaderStakeLamports == nil || *result.LeaderStakeLamports != leader.StakeLamports ||
				result.LeaderCommissionBps == nil || *result.LeaderCommissionBps != leader.CommissionBps {
				t.Fatalf("historical leader used current committee metadata: %+v", result)
			}
			if !reflect.DeepEqual(node.committee.Load(), before) || node.ledger.Head() != head {
				t.Fatal("historical query mutated committee or committed head")
			}
		})
	}
}

func TestNativeTransactionRoutingUsesPublishedViewsBeyondEconomicEpoch(t *testing.T) {
	node := newConsensusStatusTestNode(t)
	node.config.ConsensusProtocol = consensus.HotStuff2Protocol
	forwardValidators := false
	node.config.TransactionForwardValidators = &forwardValidators
	publication := node.committee.Load()
	var id consensus.ValidatorID
	peer := ""
	for _, validator := range publication.Epoch.Validators {
		if validator.P2PPeerID != node.peerKeyPair.peerID {
			id, peer = validator.ValidatorID, validator.P2PPeerID
			break
		}
	}
	if peer == "" {
		t.Fatal("fixture has no remote leader")
	}
	for _, start := range []uint64{publication.Epoch.EndSlot + 1, ^uint64(0)} {
		t.Run(consensusSlotName(start), func(t *testing.T) {
			publication.Schedule.SlotToLeader[start] = id
			// A wrapped lookup would incorrectly include this otherwise valid map entry.
			publication.Schedule.SlotToLeader[0] = publication.Epoch.Validators[0].ValidatorID
			node.committee.Publish(publication.Epoch, publication.Schedule)
			before, head := node.committee.Load(), node.ledger.Head()
			fastPath := node.transactionFastPathForSlotLocked(start, true)
			upcoming := node.upcomingLeadersLocked(start, 3)
			if len(fastPath.LeaderSlots) != 1 || fastPath.LeaderSlots[0].Slot != start ||
				!reflect.DeepEqual(fastPath.PreferredPeerIDs, []string{peer}) {
				t.Fatalf("published native leader missing from fast path: %+v", fastPath)
			}
			if len(upcoming) != 1 || upcoming[0].Slot != start || upcoming[0].PeerID != peer {
				t.Fatalf("upcoming leaders do not follow published native view: %+v", upcoming)
			}
			if !reflect.DeepEqual(node.committee.Load(), before) || node.ledger.Head() != head {
				t.Fatal("routing query mutated committee or committed head")
			}
		})
	}
}

func consensusSlotName(slot uint64) string {
	if slot == ^uint64(0) {
		return "maximum-view-does-not-wrap"
	}
	return "past-economic-slot-end"
}
