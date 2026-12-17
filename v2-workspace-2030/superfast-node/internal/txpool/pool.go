// Package txpool owns pending transactions independently of consensus state.
package txpool

import (
	"container/heap"
	"errors"
	"fmt"
	"sort"
	"sync"

	"superfast-node/structure"
)

var ErrFull = errors.New("posnode: mempool is full")

// Store operations must be durable before returning. Delete must be atomic.
type Store interface {
	Put(string, structure.Transaction) error
	Delete([]string) error
}

type entry struct {
	id       string
	tx       structure.Transaction
	bytes    int64
	sequence uint64
	index    int
}
type priority []*entry

func (p priority) Len() int { return len(p) }
func (p priority) Less(i, j int) bool {
	a, b := p[i], p[j]
	if a.tx.Fee != b.tx.Fee {
		return a.tx.Fee > b.tx.Fee
	}
	if a.tx.SubmitTime != b.tx.SubmitTime {
		return a.tx.SubmitTime < b.tx.SubmitTime
	}
	return a.sequence < b.sequence
}
func (p priority) Swap(i, j int) { p[i], p[j] = p[j], p[i]; p[i].index = i; p[j].index = j }
func (p *priority) Push(v any)   { e := v.(*entry); e.index = len(*p); *p = append(*p, e) }
func (p *priority) Pop() any {
	old := *p
	e := old[len(old)-1]
	old[len(old)-1] = nil
	*p = old[:len(old)-1]
	return e
}

// Pool has one authoritative index, a heap, and immutable copies of wire data.
// Its lock never acquires a node, ledger or consensus mutex.
type Pool struct {
	mu       sync.RWMutex
	items    map[string]*entry
	order    priority
	bytes    int64
	sequence uint64
	maxCount int
	maxBytes int64
	store    Store
}

func New(maxCount int, maxBytes int64, store Store) *Pool {
	if maxCount <= 0 {
		maxCount = 5000
	}
	if maxBytes <= 0 {
		maxBytes = 32 << 20
	}
	return &Pool{items: make(map[string]*entry), maxCount: maxCount, maxBytes: maxBytes, store: store}
}

// Add publishes only after the record is persisted; duplicate submissions do
// not write storage or consume capacity. The returned bool reports a new entry.
func (p *Pool) Add(tx structure.Transaction) (bool, error) { return p.insert(tx, true) }

// Restore installs an already validated durable record without rewriting it.
func (p *Pool) Restore(tx structure.Transaction) (bool, error) { return p.insert(tx, false) }
func (p *Pool) insert(tx structure.Transaction, persist bool) (bool, error) {
	id, err := tx.TxIDString()
	if err != nil {
		return false, err
	}
	wire, err := tx.MarshalBinary()
	if err != nil {
		return false, err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if _, exists := p.items[id]; exists {
		return false, nil
	}
	size := int64(len(wire))
	if len(p.items) >= p.maxCount || size > p.maxBytes-p.bytes {
		return false, ErrFull
	}
	copy := tx.Clone()
	if persist && p.store != nil {
		if err := p.store.Put(id, copy.Clone()); err != nil {
			return false, fmt.Errorf("txpool: persist admission: %w", err)
		}
	}
	p.sequence++
	e := &entry{id: id, tx: copy, bytes: size, sequence: p.sequence}
	heap.Push(&p.order, e)
	p.items[id] = e
	p.bytes += size
	return true, nil
}
func (p *Pool) Len() int     { p.mu.RLock(); defer p.mu.RUnlock(); return len(p.items) }
func (p *Pool) Bytes() int64 { p.mu.RLock(); defer p.mu.RUnlock(); return p.bytes }
func (p *Pool) Contains(id string) bool {
	p.mu.RLock()
	defer p.mu.RUnlock()
	_, ok := p.items[id]
	return ok
}

type MaintenanceEntry struct {
	ID              string
	SubmitTime      int64
	RecentBlockhash structure.Blockhash
}

// Maintenance needs no signatures, instruction data or priority sort. Return
// value-only metadata without exposing pool-owned transaction slices.
func (p *Pool) MaintenanceSnapshot() []MaintenanceEntry {
	p.mu.RLock()
	defer p.mu.RUnlock()
	result := make([]MaintenanceEntry, 0, len(p.items))
	for id, e := range p.items {
		result = append(result, MaintenanceEntry{ID: id, SubmitTime: e.tx.SubmitTime, RecentBlockhash: e.tx.RecentBlockhash})
	}
	return result
}
func (p *Pool) Get(id string) (structure.Transaction, bool) {
	p.mu.RLock()
	defer p.mu.RUnlock()
	e, ok := p.items[id]
	if !ok {
		return structure.Transaction{}, false
	}
	return e.tx.Clone(), true
}
func (p *Pool) Snapshot() []structure.Transaction {
	return p.SnapshotLimit(-1)
}

// SnapshotLimit keeps the existing priority order but clones only the requested
// prefix. Negative limits retain the complete maintenance/recovery snapshot.
func (p *Pool) SnapshotLimit(limit int) []structure.Transaction {
	return p.SnapshotExcluding(limit, nil)
}

func (p *Pool) SnapshotExcluding(limit int, excluded map[string]struct{}) []structure.Transaction {
	p.mu.RLock()
	defer p.mu.RUnlock()
	ordered := append(priority(nil), p.order...)
	sort.Slice(ordered, func(i, j int) bool { return ordered.Less(i, j) })
	capacity := len(ordered)
	if limit >= 0 && limit < capacity {
		capacity = limit
	}
	result := make([]structure.Transaction, 0, capacity)
	for _, e := range ordered {
		if limit >= 0 && len(result) >= limit {
			break
		}
		if _, skip := excluded[e.id]; skip {
			continue
		}
		result = append(result, e.tx.Clone())
	}
	return result
}

// Remove persists first, including IDs absent from memory. This cleans stale
// durable records after a block commits or a retry races a finalized lookup.
func (p *Pool) Remove(ids []string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	set := make(map[string]struct{}, len(ids))
	unique := make([]string, 0, len(ids))
	for _, id := range ids {
		if id == "" {
			continue
		}
		if _, ok := set[id]; !ok {
			set[id] = struct{}{}
			unique = append(unique, id)
		}
	}
	if len(unique) == 0 {
		return nil
	}
	if p.store != nil {
		if err := p.store.Delete(unique); err != nil {
			return fmt.Errorf("txpool: persist removal: %w", err)
		}
	}
	for _, id := range unique {
		if e, ok := p.items[id]; ok {
			heap.Remove(&p.order, e.index)
			p.bytes -= e.bytes
			delete(p.items, id)
		}
	}
	return nil
}
