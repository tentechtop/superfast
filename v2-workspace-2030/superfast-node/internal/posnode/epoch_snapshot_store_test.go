package posnode

import (
	"encoding/json"
	"testing"

	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func TestLoadPersistedHistoricalSnapshotWithoutLedger(t *testing.T) {
	db, err := database.NewDatabase(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true})
	if err != nil {
		t.Fatalf("NewDatabase() error = %v", err)
	}
	defer db.Close()
	node := newConsensusStatusTestNodeWithDatabase(t, db)
	validatorSet, err := node.ledger.ValidatorSetFromFinalizedStateAtEpoch(0)
	if err != nil {
		t.Fatalf("ValidatorSetFromFinalizedStateAtEpoch() error = %v", err)
	}
	snapshot, err := consensus.NewEpochSnapshot(0, 1, node.config.EpochSlots, node.epochSeed(0), validatorSet)
	if err != nil {
		t.Fatalf("NewEpochSnapshot() error = %v", err)
	}
	if err := node.persistEpochSnapshot(snapshot); err != nil {
		t.Fatalf("persistEpochSnapshot() error = %v", err)
	}

	node.ledger = nil
	loaded, found, err := node.loadEpochSnapshot(snapshot.EpochID, snapshot.StartSlot, node.config.EpochSlots, snapshot.RandomSeed)
	if err != nil || !found {
		t.Fatalf("loadEpochSnapshot() found=%v error=%v", found, err)
	}
	if loaded.SnapshotStateRoot != snapshot.SnapshotStateRoot {
		t.Fatal("persisted historical snapshot changed root")
	}

}

func TestLoadEpochSnapshotRejectsTamperedRoot(t *testing.T) {
	db, err := database.NewDatabase(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true})
	if err != nil {
		t.Fatalf("NewDatabase() error = %v", err)
	}
	defer db.Close()
	node := newConsensusStatusTestNodeWithDatabase(t, db)
	validatorSet, err := node.ledger.ValidatorSetFromFinalizedStateAtEpoch(0)
	if err != nil {
		t.Fatalf("ValidatorSetFromFinalizedStateAtEpoch() error = %v", err)
	}
	snapshot, err := consensus.NewEpochSnapshot(0, 1, node.config.EpochSlots, node.epochSeed(0), validatorSet)
	if err != nil {
		t.Fatalf("NewEpochSnapshot() error = %v", err)
	}
	persisted := persistedEpochSnapshot{Version: persistedEpochSnapshotVersion, Snapshot: snapshot}
	persisted.Snapshot.SnapshotStateRoot = structure.Hash{}
	data, err := json.Marshal(persisted)
	if err != nil {
		t.Fatalf("json.Marshal() error = %v", err)
	}
	if err := db.Put(database.TableCheckpoint, epochSnapshotStateKey(0), data); err != nil {
		t.Fatalf("Put() error = %v", err)
	}

	if _, _, err := node.loadEpochSnapshot(0, 1, node.config.EpochSlots, node.epochSeed(0)); err == nil {
		t.Fatal("loadEpochSnapshot() error = nil, want tampered root rejection")
	}
}

func TestPersistEpochTreatsRuntimeCountersAsSameConsensusSnapshot(t *testing.T) {
	db, err := database.NewDatabase(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true})
	if err != nil {
		t.Fatalf("NewDatabase() error = %v", err)
	}
	defer db.Close()
	node := newConsensusStatusTestNodeWithDatabase(t, db)
	seed := node.epochSeed(0)
	validatorSet, err := node.ledger.ValidatorSetFromFinalizedStateAtEpoch(0)
	if err != nil {
		t.Fatalf("ValidatorSetFromFinalizedStateAtEpoch() error = %v", err)
	}
	validators := validatorSet.Validators()
	// This fixture models a multi-validator snapshot; declare its threshold so
	// the mode reconciler does not interpret it as a malformed elder snapshot.
	node.config.ConsensusPolicy.MultiValidatorThreshold = len(validators)
	validators[0].MissedVoteCount++
	persistedSet, err := consensus.NewValidatorSet(validators)
	if err != nil {
		t.Fatalf("NewValidatorSet() error = %v", err)
	}
	persistedSnapshot, err := consensus.NewEpochSnapshot(0, 1, node.config.EpochSlots, seed, persistedSet)
	if err != nil {
		t.Fatalf("NewEpochSnapshot() error = %v", err)
	}
	if err := node.persistEpochSnapshot(persistedSnapshot); err != nil {
		t.Fatalf("persistEpochSnapshot() error = %v", err)
	}

	ledgerSnapshot, err := consensus.NewEpochSnapshot(0, 1, node.config.EpochSlots, seed, validatorSet)
	if err != nil {
		t.Fatalf("NewEpochSnapshot(ledger) error = %v", err)
	}
	if persistedSnapshot.SnapshotStateRoot != ledgerSnapshot.SnapshotStateRoot {
		t.Fatalf("runtime counters changed persisted root from %s to %s", ledgerSnapshot.SnapshotStateRoot.String(), persistedSnapshot.SnapshotStateRoot.String())
	}
	if err := node.persistEpochSnapshot(ledgerSnapshot); err != nil {
		t.Fatalf("persistEpochSnapshot(same consensus inputs) error = %v", err)
	}
	loaded, found, err := node.loadEpochSnapshot(0, 1, node.config.EpochSlots, seed)
	if err != nil || !found {
		t.Fatalf("loadEpochSnapshot() found=%v error=%v", found, err)
	}
	if loaded.SnapshotStateRoot != persistedSnapshot.SnapshotStateRoot {
		t.Fatal("persisted runtime counters changed consensus snapshot")
	}

}
