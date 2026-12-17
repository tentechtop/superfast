package committeeview

import (
	"superfast-node/consensus"
	"sync"
	"testing"
)

func publication(epoch uint64) (consensus.EpochSnapshot, consensus.LeaderSchedule) {
	id := consensus.ValidatorID("validator")
	return consensus.EpochSnapshot{EpochID: epoch, Validators: []consensus.ValidatorState{{ValidatorID: id, BLSPublicKey: []byte{1, 2, 3}}}}, consensus.LeaderSchedule{EpochID: epoch, SlotToLeader: map[uint64]consensus.ValidatorID{1: id}, LeaderToSlots: map[consensus.ValidatorID][]uint64{id: {1}}}
}

func TestQueriesCannotMutateConsensusPublication(t *testing.T) {
	var v View
	epoch, schedule := publication(1)
	v.Publish(epoch, schedule)
	epoch.Validators[0].BLSPublicKey[0] = 9
	schedule.SlotToLeader[1] = "changed"
	schedule.LeaderToSlots["validator"][0] = 8
	first := v.Load()
	if first.Epoch.Validators[0].BLSPublicKey[0] != 1 || first.Schedule.SlotToLeader[1] != "validator" || first.Schedule.LeaderToSlots["validator"][0] != 1 {
		t.Fatal("publisher retained mutable aliases")
	}
	first.Epoch.Validators[0].BLSPublicKey[0] = 8
	first.Schedule.SlotToLeader[1] = "query"
	first.Schedule.LeaderToSlots["validator"][0] = 9
	next := v.Load()
	if next.Epoch.Validators[0].BLSPublicKey[0] != 1 || next.Schedule.SlotToLeader[1] != "validator" || next.Schedule.LeaderToSlots["validator"][0] != 1 {
		t.Fatal("query mutated the current publication")
	}
}

func TestConcurrentQueriesObserveOneCompleteEpoch(t *testing.T) {
	var v View
	var workers sync.WaitGroup
	workers.Add(2)
	go func() {
		defer workers.Done()
		for i := uint64(1); i < 1000; i++ {
			epoch, schedule := publication(i)
			v.Publish(epoch, schedule)
		}
	}()
	go func() {
		defer workers.Done()
		for i := 0; i < 1000; i++ {
			value := v.Load()
			if value.Epoch.EpochID != value.Schedule.EpochID {
				t.Error("torn epoch and schedule")
				return
			}
		}
	}()
	workers.Wait()
}

func TestReaderPinsPublicationAndDoesNotExposeAliases(t *testing.T) {
	var v View
	epoch, schedule := publication(1)
	epoch.Validators[0].P2PPeerID = "peer-original"
	v.Publish(epoch, schedule)
	reader := v.Read()
	epoch.Validators[0].BLSPublicKey[0] = 9
	schedule.SlotToLeader[1] = "publisher-mutation"
	copyEpoch := reader.Epoch()
	copyEpoch.Validators[0].BLSPublicKey[0] = 8
	copyValidator, _ := reader.Validator("validator")
	copyValidator.BLSPublicKey[0] = 7
	peers := reader.ValidatorPeers()
	peers[0] = "reader-mutation"

	nextEpoch, nextSchedule := publication(2)
	nextSchedule.SlotToLeader[1] = "next-validator"
	v.Publish(nextEpoch, nextSchedule)
	if reader.Summary().EpochID != 1 || v.Read().Summary().EpochID != 2 {
		t.Fatal("reader did not pin one complete publication")
	}
	leader, err := reader.LeaderForSlot(1)
	validator, found := reader.Validator("validator")
	peer, peerFound := reader.ValidatorPeer("validator")
	if err != nil || leader != "validator" || !found || validator.BLSPublicKey[0] != 1 || !peerFound || peer != "peer-original" {
		t.Fatal("publisher or consumer mutated pinned publication")
	}
}

func TestReaderScalarHotPathDoesNotAllocate(t *testing.T) {
	v := benchmarkPublication()
	// This covers Read + scalar metadata + successful leader/peer lookup.
	// Explicit Epoch/ValidatorPeers copies and missing-slot error formatting are excluded.
	allocations := testing.AllocsPerRun(100, func() {
		reader := v.Read()
		if reader.Summary().ValidatorCount != 1 {
			panic("missing committee")
		}
		id, err := reader.LeaderForSlot(2048)
		peer, exists := reader.ValidatorPeer(id)
		if err != nil || !exists || peer != "peer" {
			panic("missing leader")
		}
	})
	if allocations != 0 {
		t.Fatalf("Read/Summary/LeaderForSlot/ValidatorPeer allocated %g times", allocations)
	}
}

func benchmarkPublication() *View {
	v := new(View)
	epoch, schedule := publication(1)
	epoch.Validators[0].P2PPeerID = "peer"
	schedule.LeaderToSlots["validator"] = nil
	for slot := uint64(1); slot <= 2048; slot++ {
		schedule.SlotToLeader[slot] = "validator"
		schedule.LeaderToSlots["validator"] = append(schedule.LeaderToSlots["validator"], slot)
	}
	v.Publish(epoch, schedule)
	return v
}

func BenchmarkPublicationReadSummaryLeader(b *testing.B) {
	v := benchmarkPublication()
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		reader := v.Read()
		if reader.Summary().ValidatorCount != 1 {
			b.Fatal("missing committee")
		}
		if _, err := reader.LeaderForSlot(2048); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkPublicationLoadCopy(b *testing.B) {
	v := benchmarkPublication()
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		copy := v.Load()
		if len(copy.Schedule.SlotToLeader) != 2048 {
			b.Fatal("missing schedule")
		}
	}
}
