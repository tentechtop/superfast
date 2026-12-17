// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
// Adapts the copy-on-read and batch pattern from
// github.com/tentechtop/solana_golang/database/pebble/engine.go.
package storage

import (
	"errors"
	"fmt"
	"sync"

	"github.com/cockroachdb/pebble"
)

var (
	ErrClosed       = errors.New("storage closed")
	ErrNotFound     = errors.New("key not found")
	ErrInvalidBatch = errors.New("invalid storage batch")
	ErrWriteUnknown = errors.New("storage write outcome unknown; reopen required")
)

// These are local API allocation budgets, not consensus or validator limits.
const MaxKeyBytes = 4096
const MaxValueBytes = 4 << 20
const MaxBatchBytes = 16 << 20
const MaxBatchOperations = 1024

type Mutation struct {
	Key    []byte
	Value  []byte
	Delete bool
}

// Store is not copyable after use. Callers must not mutate request buffers
// concurrently with a method call. Returned values are independent copies.
type Store struct {
	mu           sync.RWMutex
	db           *pebble.DB
	writeUnknown bool
}

// Open opens one embedded database with WAL enabled. Pebble enforces exclusive
// ownership of the directory. It must be a dedicated node-owned directory;
// key custody, authenticated state and rollback resistance are outside this API.
func Open(directory string) (*Store, error) {
	if directory == "" {
		return nil, fmt.Errorf("%w: empty directory", ErrInvalidBatch)
	}
	db, err := pebble.Open(directory, &pebble.Options{DisableWAL: false})
	if err != nil {
		return nil, err
	}
	return &Store{db: db}, nil
}

func (s *Store) usable() error {
	if s.db == nil {
		return ErrClosed
	}
	if s.writeUnknown {
		return ErrWriteUnknown
	}
	return nil
}

func (s *Store) Get(key []byte) ([]byte, error) {
	if len(key) == 0 || len(key) > MaxKeyBytes {
		return nil, ErrInvalidBatch
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if err := s.usable(); err != nil {
		return nil, err
	}
	value, closer, err := s.db.Get(key)
	if errors.Is(err, pebble.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	owned := append([]byte{}, value...)
	if err := closer.Close(); err != nil {
		return nil, err
	}
	return owned, nil
}

// Apply atomically writes one bounded batch and waits for WAL synchronization.
// All validation precedes writes. Any error at the commit boundary stops this
// handle: an error cannot prove that the batch was absent from durable storage.
// There is no caller switch to disable WAL or synchronization.
func (s *Store) Apply(mutations []Mutation) error {
	if len(mutations) == 0 || len(mutations) > MaxBatchOperations {
		return ErrInvalidBatch
	}
	total := 0
	for _, m := range mutations {
		if len(m.Key) == 0 || len(m.Key) > MaxKeyBytes || len(m.Value) > MaxValueBytes || (m.Delete && len(m.Value) != 0) {
			return ErrInvalidBatch
		}
		size := len(m.Key) + len(m.Value)
		if size > MaxBatchBytes-total {
			return ErrInvalidBatch
		}
		total += size
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.usable(); err != nil {
		return err
	}
	batch := s.db.NewBatch()
	defer batch.Close()
	for _, m := range mutations {
		var err error
		if m.Delete {
			err = batch.Delete(m.Key, nil)
		} else {
			err = batch.Set(m.Key, m.Value, nil)
		}
		if err != nil {
			return err
		}
	}
	if err := batch.Commit(pebble.Sync); err != nil {
		s.writeUnknown = true
		return fmt.Errorf("%w: %v", ErrWriteUnknown, err)
	}
	return nil
}

func (s *Store) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil
	}
	db := s.db
	s.db = nil
	return db.Close()
}
