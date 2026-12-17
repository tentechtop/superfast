// Package committeeview publishes the current committee for routing and status.
// It has no history, signing engine, or authority to advance a consensus epoch.
package committeeview

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/structure"
	"sync/atomic"
)

type Snapshot struct {
	Epoch    consensus.EpochSnapshot
	Schedule consensus.LeaderSchedule
}

// View retains exactly one publication, independently owned by its readers.
// Copying a View after first use is forbidden; handoff publishes a new snapshot.
type View struct{ current atomic.Pointer[Snapshot] }

// Reader pins one immutable publication without copying its schedule maps.
// Its methods never return aliases into that publication.
type Reader struct{ value *Snapshot }

type Summary struct {
	EpochID, StartSlot, EndSlot, TotalActiveStake uint64
	ValidatorCount                                int
	StateRoot                                     structure.Hash
}

func (v *View) Read() Reader { return Reader{value: v.current.Load()} }

func (r Reader) Summary() Summary {
	if r.value == nil {
		return Summary{}
	}
	epoch := r.value.Epoch
	return Summary{EpochID: epoch.EpochID, StartSlot: epoch.StartSlot, EndSlot: epoch.EndSlot,
		TotalActiveStake: epoch.TotalActiveStake, ValidatorCount: len(epoch.Validators), StateRoot: epoch.SnapshotStateRoot}
}

func (r Reader) LeaderForSlot(slot uint64) (consensus.ValidatorID, error) {
	if r.value == nil {
		return "", fmt.Errorf("committeeview: no published committee")
	}
	return r.value.Schedule.LeaderForSlot(slot)
}

func (r Reader) ValidatorPeer(id consensus.ValidatorID) (string, bool) {
	if r.value == nil {
		return "", false
	}
	validator, found := r.value.Epoch.ValidatorByID(id)
	return validator.P2PPeerID, found
}

func (r Reader) Validator(id consensus.ValidatorID) (consensus.ValidatorState, bool) {
	if r.value == nil {
		return consensus.ValidatorState{}, false
	}
	validator, found := r.value.Epoch.ValidatorByID(id)
	validator.BLSPublicKey = append([]byte(nil), validator.BLSPublicKey...)
	return validator, found
}

func (r Reader) ValidatorPeers() []string {
	if r.value == nil {
		return nil
	}
	peers := make([]string, 0, len(r.value.Epoch.Validators))
	for _, validator := range r.value.Epoch.Validators {
		if validator.P2PPeerID != "" {
			peers = append(peers, validator.P2PPeerID)
		}
	}
	return peers
}

// Epoch makes an independently owned copy only when a consumer needs the full
// committee (for example, a tree or status response), without copying schedules.
func (r Reader) Epoch() consensus.EpochSnapshot {
	if r.value == nil {
		return consensus.EpochSnapshot{}
	}
	return cloneEpoch(r.value.Epoch)
}

func (v *View) Publish(epoch consensus.EpochSnapshot, schedule consensus.LeaderSchedule) {
	value := clone(Snapshot{Epoch: epoch, Schedule: schedule})
	v.current.Store(&value)
}

func (v *View) Load() Snapshot {
	value := v.current.Load()
	if value == nil {
		return Snapshot{}
	}
	return clone(*value)
}

func clone(value Snapshot) Snapshot {
	value.Epoch = cloneEpoch(value.Epoch)
	leaders := make(map[uint64]consensus.ValidatorID, len(value.Schedule.SlotToLeader))
	for slot, id := range value.Schedule.SlotToLeader {
		leaders[slot] = id
	}
	value.Schedule.SlotToLeader = leaders
	slots := make(map[consensus.ValidatorID][]uint64, len(value.Schedule.LeaderToSlots))
	for id, entries := range value.Schedule.LeaderToSlots {
		slots[id] = append([]uint64(nil), entries...)
	}
	value.Schedule.LeaderToSlots = slots
	return value
}

func cloneEpoch(epoch consensus.EpochSnapshot) consensus.EpochSnapshot {
	epoch.Validators = append([]consensus.ValidatorState(nil), epoch.Validators...)
	for i := range epoch.Validators {
		epoch.Validators[i].BLSPublicKey = append([]byte(nil), epoch.Validators[i].BLSPublicKey...)
	}
	return epoch
}
