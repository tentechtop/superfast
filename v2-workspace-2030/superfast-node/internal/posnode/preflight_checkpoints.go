package posnode

import (
	"crypto/sha256"
	"encoding/binary"
	"maps"
	"slices"
	"sync"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

const preflightCheckpointStep = 256
const maxPreflightCheckpoints = 16
const maxPreflightCheckpointBytes = 32 << 20

type preflightCheckpointContext struct {
	ledger        *blockchain.Ledger
	view          preflightExecutionContext
	queue         structure.BlockhashQueue
	programs      runtimepkg.ProgramRegistry
	policy        string
	minimumUnbond uint64
}
type preflightCheckpoint struct {
	end       int
	state     consensus.ChainState
	processed map[string]struct{}
	bytes     int
}

// Only successfully simulated PENDING prefixes are memoized. Context and every
// ordered signed wire (including its host fee) must match. Incoming groups are
// never cached before admission. Checkpoints and returned views own all slices.
type pendingPreflightCheckpoints struct {
	mu         sync.Mutex
	context    preflightCheckpointContext
	keys       [][32]byte
	points     []preflightCheckpoint
	bytes      int
	lastReused int
}

func preflightWireKeys(txs []structure.Transaction) ([][32]byte, error) {
	keys := make([][32]byte, len(txs))
	for i, tx := range txs {
		wire, err := tx.MarshalBinary()
		if err != nil {
			return nil, err
		}
		var fee [8]byte
		binary.LittleEndian.PutUint64(fee[:], tx.Fee)
		keys[i] = sha256.Sum256(append(wire, fee[:]...))
	}
	return keys, nil
}

func samePreflightContext(a, b preflightCheckpointContext) bool {
	return a.ledger == b.ledger && a.view.head == b.view.head &&
		a.view.timestamp == b.view.timestamp && a.view.epoch == b.view.epoch &&
		a.view.strictRegistration == b.view.strictRegistration && maps.Equal(a.view.hashes, b.view.hashes) &&
		a.queue.MaxAgeSlots == b.queue.MaxAgeSlots && slices.Equal(a.queue.Entries, b.queue.Entries) &&
		a.programs == b.programs && a.policy == b.policy && a.minimumUnbond == b.minimumUnbond
}

func clonePreflightState(state consensus.ChainState) consensus.ChainState {
	copy := consensus.ChainState{Accounts: make([]structure.AddressedAccount, len(state.Accounts))}
	for i, account := range state.Accounts {
		copy.Accounts[i] = structure.AddressedAccount{Address: account.Address, Account: account.Account.Clone()}
	}
	return copy
}

// Caller holds mu through preparation/execution, so cancellation, concurrent
// direct callers and a failed incoming group cannot mutate another view.
func (cache *pendingPreflightCheckpoints) resume(context preflightCheckpointContext, keys [][32]byte) (int, consensus.ChainState, map[string]struct{}) {
	cache.lastReused = 0
	if !samePreflightContext(cache.context, context) {
		context.queue = context.queue.Clone()
		context.view.hashes = maps.Clone(context.view.hashes)
		cache.context, cache.keys, cache.points, cache.bytes = context, nil, nil, 0
	}
	common := 0
	for common < len(keys) && common < len(cache.keys) && keys[common] == cache.keys[common] {
		common++
	}
	kept := 0
	for _, point := range cache.points {
		if point.end <= common {
			cache.points[kept] = point
			kept++
		}
	}
	clear(cache.points[kept:])
	cache.points = cache.points[:kept]
	if len(keys)*32+65536 > maxPreflightCheckpointBytes {
		cache.keys, cache.points, cache.bytes = nil, nil, 0
		return 0, consensus.ChainState{}, nil
	}
	cache.keys = slices.Clone(keys)
	cache.bytes = len(cache.keys)*32 + 65536 // bounded context/queue/map allowance
	for _, point := range cache.points {
		cache.bytes += point.bytes
	}
	for len(cache.points) > 0 && cache.bytes > maxPreflightCheckpointBytes {
		cache.bytes -= cache.points[0].bytes
		cache.points[0] = preflightCheckpoint{}
		cache.points = cache.points[1:]
	}
	if len(cache.points) == 0 {
		return 0, consensus.ChainState{}, nil
	}
	last := cache.points[len(cache.points)-1]
	cache.lastReused = last.end
	return last.end, clonePreflightState(last.state), maps.Clone(last.processed)
}

func (cache *pendingPreflightCheckpoints) save(end int, state consensus.ChainState, processed map[string]struct{}) {
	if end == 0 || end%preflightCheckpointStep != 0 || end > len(cache.keys) {
		return
	}
	if len(cache.points) > 0 && cache.points[len(cache.points)-1].end >= end {
		return
	}
	cost := len(state.Accounts) * 160
	for _, account := range state.Accounts {
		cost += len(account.Account.Data)
	}
	for id := range processed {
		cost += 128 + len(id)
	}
	if cost+len(cache.keys)*32+65536 > maxPreflightCheckpointBytes {
		return
	}
	for len(cache.points) > 0 && (len(cache.points) >= maxPreflightCheckpoints || cache.bytes+cost > maxPreflightCheckpointBytes) {
		cache.bytes -= cache.points[0].bytes
		cache.points[0] = preflightCheckpoint{}
		cache.points = cache.points[1:]
	}
	cache.points = append(cache.points, preflightCheckpoint{end: end, state: clonePreflightState(state), processed: maps.Clone(processed), bytes: cost})
	cache.bytes += cost
}
