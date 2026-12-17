package txpool

import (
	"container/heap"
	"fmt"

	"superfast-node/structure"
)

// BatchStore acknowledges the whole group durably and atomically. A store
// exposing only Put is deliberately not used for a partial batch fallback.
type BatchStore interface {
	PutBatch([]structure.Transaction) error
}

func (p *Pool) AddBatch(transactions []structure.Transaction) (int, error) {
	type prepared struct {
		id    string
		tx    structure.Transaction
		bytes int64
	}
	entries := make([]prepared, 0, len(transactions))
	for _, tx := range transactions {
		id, err := tx.TxIDString()
		if err != nil {
			return 0, err
		}
		wire, err := tx.MarshalBinary()
		if err != nil {
			return 0, err
		}
		entries = append(entries, prepared{id: id, tx: tx.Clone(), bytes: int64(len(wire))})
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	unique := entries[:0]
	seen := make(map[string]struct{}, len(entries))
	bytes := int64(0)
	for _, entry := range entries {
		if _, exists := p.items[entry.id]; exists {
			continue
		}
		if _, exists := seen[entry.id]; exists {
			continue
		}
		if len(unique) >= p.maxCount-len(p.items) || entry.bytes > p.maxBytes-p.bytes-bytes {
			return 0, ErrFull
		}
		seen[entry.id] = struct{}{}
		bytes += entry.bytes
		unique = append(unique, entry)
	}
	if len(unique) == 0 {
		return 0, nil
	}
	if p.store != nil {
		store, ok := p.store.(BatchStore)
		if !ok {
			return 0, fmt.Errorf("txpool: store does not support atomic batch admission")
		}
		owned := make([]structure.Transaction, len(unique))
		for i, entry := range unique {
			owned[i] = entry.tx.Clone()
		}
		if err := store.PutBatch(owned); err != nil {
			return 0, fmt.Errorf("txpool: persist batch admission: %w", err)
		}
	}
	for _, item := range unique {
		p.sequence++
		entry := &entry{id: item.id, tx: item.tx, bytes: item.bytes, sequence: p.sequence}
		heap.Push(&p.order, entry)
		p.items[item.id] = entry
		p.bytes += item.bytes
	}
	return len(unique), nil
}
