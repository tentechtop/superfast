package consensusapp

import (
	"fmt"
	"maps"
	"math"
	"reflect"
	"testing"
	"time"

	"superfast-node/consensus"
	"superfast-node/structure"
)

// The schedule hot path needs a real committee leader function, but no ledger,
// circuit setup or network. The same fixture serves tests and microbenchmarks.
func newScheduleDriver(tb testing.TB) *Service {
	tb.Helper()
	validators := make([]consensus.ValidatorState, 4)
	for index := range validators {
		pair := mustStructureKeyPair(fmt.Sprintf("schedule-test-validator-%d", index))
		bls := mustBLSKeyPair(fmt.Sprintf("schedule-test-bls-%d", index))
		validators[index] = consensus.ValidatorState{
			ValidatorID: consensus.NewValidatorID(pair.PublicKey), AccountAddress: pair.PublicKey,
			ConsensusPublicKey: pair.PublicKey, BLSPublicKey: bls.PublicKey,
			StakeLamports: 1, Status: consensus.ValidatorStatusActive,
			P2PPeerID: fmt.Sprintf("schedule-test-peer-%d", index),
		}
	}
	set, err := consensus.NewValidatorSet(validators)
	if err != nil {
		tb.Fatal(err)
	}
	anchor := mustHash("schedule-test-anchor")
	snapshot, err := consensus.NewEpochSnapshot(0, 1, 1_000_000, anchor, set)
	if err != nil {
		tb.Fatal(err)
	}
	engine, err := consensus.NewHotStuff2Engine(consensus.HotStuff2Config{
		ChainID: "superfast-schedule-offline", GenesisHash: anchor, Snapshot: snapshot, Observer: true,
		NetworkDelayBound: 50 * time.Millisecond, ViewTimeout: time.Second,
		Persist:     func(consensus.HotStuff2State) error { return nil },
		VerifyBlock: func(consensus.HotStuff2Block) error { return nil },
	}, time.Unix(1_800_000_000, 0))
	if err != nil {
		tb.Fatal(err)
	}
	observer := newTestObserver()
	driver := &Service{ports: Ports{Observer: observer}, engine: engine, epoch: Epoch{Snapshot: snapshot, StartView: 1, AnchorHash: anchor}}
	driver.view.Store(4096)
	return driver
}

func BenchmarkHotStuff2UpdateSchedule(b *testing.B) {
	for _, mode := range []string{"same_view", "advancing_view"} {
		b.Run(mode, func(b *testing.B) {
			driver := newScheduleDriver(b)
			driver.updateSchedule()
			b.ReportAllocs()
			b.ResetTimer()
			for index := 0; index < b.N; index++ {
				if mode == "advancing_view" {
					driver.view.Store(4097 + uint64(index))
				}
				driver.updateSchedule()
			}
		})
	}
}

func TestHotStuff2ScheduleSameViewDoesNotAllocate(t *testing.T) {
	driver := newScheduleDriver(t)
	driver.updateSchedule()
	if allocations := testing.AllocsPerRun(100, driver.updateSchedule); allocations != 0 {
		t.Fatalf("same-view schedule update allocated %.1f objects", allocations)
	}
	if len(driver.schedule.SlotToLeader) != 2048 {
		t.Fatal("same-view update changed the schedule window")
	}
}

func TestHotStuff2ScheduleViewChangePublishesImmutableMaps(t *testing.T) {
	driver := newScheduleDriver(t)
	driver.updateSchedule()
	previous := driver.schedule
	oldLeader := previous.SlotToLeader[3072]
	previousReverse := append([]uint64(nil), previous.LeaderToSlots[oldLeader]...)
	driver.view.Store(4097)
	driver.updateSchedule()
	current := driver.schedule
	if _, exists := current.SlotToLeader[5120]; !exists {
		t.Fatal("view change did not advance the schedule window")
	}
	if _, exists := current.SlotToLeader[3072]; exists {
		t.Fatal("view change retained a slot outside the bounded window")
	}
	if previous.SlotToLeader[3072] != oldLeader || len(previous.SlotToLeader) != 2048 {
		t.Fatal("view change modified the previously published map")
	}
	if _, exists := previous.SlotToLeader[5120]; exists || !reflect.DeepEqual(previous.LeaderToSlots[oldLeader], previousReverse) {
		t.Fatal("view change modified previously published forward or reverse data")
	}
}

func TestHotStuff2ScheduleCacheBindsEpochAndAnchor(t *testing.T) {
	for _, field := range []string{"committee-root", "epoch-id", "start-view", "anchor-hash", "anchor-height"} {
		t.Run(field, func(t *testing.T) {
			driver := newScheduleDriver(t)
			driver.updateSchedule()
			previousKey := driver.scheduleKey
			previous := driver.schedule
			previousCopy := cloneScheduleForTest(previous)
			switch field {
			case "committee-root":
				driver.epoch.Snapshot.SnapshotStateRoot = mustHash("next-schedule-committee")
			case "epoch-id":
				driver.epoch.Snapshot.EpochID++
			case "start-view":
				driver.epoch.StartView = 4095
			case "anchor-hash":
				driver.epoch.AnchorHash = mustHash("next-schedule-anchor")
			case "anchor-height":
				driver.epoch.AnchorHeight++
			}
			driver.updateSchedule()
			if driver.scheduleKey == previousKey {
				t.Fatal("schedule cache ignored a changed epoch/anchor binding")
			}
			if driver.ports.Observer.(*testObserver).epoch.SnapshotStateRoot != driver.epoch.Snapshot.SnapshotStateRoot || driver.schedule.EpochID != driver.epoch.Snapshot.EpochID {
				t.Fatal("epoch metadata was not published with the schedule")
			}
			if _, exists := driver.ports.Observer.(*testObserver).schedules[previous.EpochID]; !exists {
				t.Fatal("schedule update pruned a historical epoch")
			}
			if !reflect.DeepEqual(previous, previousCopy) {
				t.Fatal("epoch/anchor change mutated a previously published schedule")
			}
		})
	}
}

func cloneScheduleForTest(original consensus.LeaderSchedule) consensus.LeaderSchedule {
	copy := original
	copy.SlotToLeader = maps.Clone(original.SlotToLeader)
	copy.LeaderToSlots = make(map[consensus.ValidatorID][]uint64, len(original.LeaderToSlots))
	for leader, slots := range original.LeaderToSlots {
		copy.LeaderToSlots[leader] = append([]uint64(nil), slots...)
	}
	return copy
}

func TestHotStuff2ScheduleWindowAndUint64Boundary(t *testing.T) {
	driver := newScheduleDriver(t)
	for _, test := range []struct {
		view, start  uint64
		lower, upper uint64
		count        int
	}{
		{0, 1, 1, 1023, 1023}, {1, 1, 1, 1024, 1024},
		{1024, 1, 1, 2047, 2047}, {1025, 1, 1, 2048, 2048},
		{4096, 1, 3072, 5119, 2048}, {4096, 4095, 4095, 5119, 1025},
		{4096, 6000, 0, 0, 0},
		{math.MaxUint64 - 1024, 1, math.MaxUint64 - 2048, math.MaxUint64 - 1, 2048},
		{math.MaxUint64 - 1, 1, math.MaxUint64 - 1025, math.MaxUint64, 1026},
		{math.MaxUint64, 1, math.MaxUint64 - 1024, math.MaxUint64, 1025},
		{math.MaxUint64, math.MaxUint64, math.MaxUint64, math.MaxUint64, 1},
	} {
		t.Run(fmt.Sprintf("view_%d_start_%d", test.view, test.start), func(t *testing.T) {
			driver.view.Store(test.view)
			driver.epoch.StartView = test.start
			driver.updateSchedule()
			actual := driver.schedule
			if len(actual.SlotToLeader) != test.count {
				t.Fatalf("schedule window changed: got=%d expected=%d", len(actual.SlotToLeader), test.count)
			}
			for slot, leader := range actual.SlotToLeader {
				if slot < test.lower || slot > test.upper || leader != driver.engine.Leader(slot) {
					t.Fatalf("slot %d has wrong range or leader", slot)
				}
			}
			seen := make(map[uint64]bool)
			for leader, slots := range actual.LeaderToSlots {
				for _, slot := range slots {
					if seen[slot] || actual.SlotToLeader[slot] != leader {
						t.Fatalf("reverse schedule duplicates or misattributes slot %d", slot)
					}
					seen[slot] = true
				}
			}
			if len(seen) != test.count {
				t.Fatal("reverse schedule omitted a slot")
			}
		})
	}
}

func TestHotStuff2ScheduleNewCommitteeReplacesLeadersAtSameView(t *testing.T) {
	driver := newScheduleDriver(t)
	driver.updateSchedule()
	previous := driver.schedule
	previousCopy := cloneScheduleForTest(previous)
	removed := driver.epoch.Snapshot.Validators[0].ValidatorID
	set, err := consensus.NewValidatorSet(driver.epoch.Snapshot.Validators[1:])
	if err != nil {
		t.Fatal(err)
	}
	anchor := structure.Hash{0x84}
	snapshot, err := consensus.NewEpochSnapshot(1, 100, 1000, anchor, set)
	if err != nil {
		t.Fatal(err)
	}
	engine, err := consensus.NewHotStuff2Engine(consensus.HotStuff2Config{
		ChainID: "superfast-schedule-offline", GenesisHash: anchor, Snapshot: snapshot,
		Observer: true, StartView: 100, NetworkDelayBound: 50 * time.Millisecond, ViewTimeout: time.Second,
		Persist:     func(consensus.HotStuff2State) error { return nil },
		VerifyBlock: func(consensus.HotStuff2Block) error { return nil },
	}, time.Unix(1_800_000_001, 0))
	if err != nil {
		t.Fatal(err)
	}
	driver.engine = engine
	driver.epoch = Epoch{Snapshot: snapshot, AnchorHash: anchor, AnchorHeight: 99, StartView: 100}
	driver.updateSchedule()
	current := driver.schedule
	if current.EpochID != 1 || current.SeedHash != anchor || driver.ports.Observer.(*testObserver).epoch.SnapshotStateRoot != snapshot.SnapshotStateRoot {
		t.Fatal("new committee metadata was not published")
	}
	for _, leader := range current.SlotToLeader {
		if leader == removed {
			t.Fatal("new committee schedule retained a removed validator")
		}
	}
	if len(previous.LeaderToSlots[removed]) == 0 || !reflect.DeepEqual(previous, previousCopy) {
		t.Fatal("new committee altered the previously published schedule")
	}
	if !reflect.DeepEqual(driver.ports.Observer.(*testObserver).schedules[0], previous) {
		t.Fatal("new committee pruned or changed the historical schedule")
	}
}
