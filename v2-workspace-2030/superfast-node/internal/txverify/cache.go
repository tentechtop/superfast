// Package txverify caches only successful, exact-wire Ed25519 verification.
// Account authority, recent hash, replay, resource, fee and execution checks
// remain the responsibility of every admission/execution context.
package txverify

import (
	"crypto/sha256"
	"superfast-node/structure"
	"sync"
	"sync/atomic"
)

type Cache struct {
	mu       sync.Mutex
	capacity int
	valid    map[[32]byte]struct{}
	order    [][32]byte
	next     int
	hits     atomic.Uint64
	misses   atomic.Uint64
}

func New(capacity int) *Cache {
	if capacity < 1 {
		capacity = 1
	}
	if capacity > 262144 {
		capacity = 262144
	}
	return &Cache{capacity: capacity, valid: make(map[[32]byte]struct{}, capacity)}
}

func (cache *Cache) VerifySignatures(tx structure.Transaction) (bool, error) {
	if err := tx.Validate(); err != nil {
		return false, err
	}
	wire, err := tx.MarshalBinary()
	if err != nil {
		return false, err
	}
	key := sha256.Sum256(wire)
	cache.mu.Lock()
	_, hit := cache.valid[key]
	cache.mu.Unlock()
	if hit {
		cache.hits.Add(1)
		return true, nil
	}
	cache.misses.Add(1)
	// Verify the same immutable byte snapshot whose digest will be remembered,
	// never a caller-owned slice after a cache key has already been calculated.
	snapshot, err := structure.UnmarshalTransactionBinary(wire)
	if err != nil {
		return false, err
	}
	good, err := snapshot.HasValidSignatures()
	if err != nil || !good {
		return good, err
	}
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if _, exists := cache.valid[key]; exists {
		return true, nil
	}
	if len(cache.order) < cache.capacity {
		cache.order = append(cache.order, key)
	} else {
		delete(cache.valid, cache.order[cache.next])
		cache.order[cache.next] = key
		cache.next = (cache.next + 1) % cache.capacity
	}
	cache.valid[key] = struct{}{}
	return true, nil
}

func (cache *Cache) SignatureVerificationStats() (uint64, uint64) {
	return cache.hits.Load(), cache.misses.Load()
}
