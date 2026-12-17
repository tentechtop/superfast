// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"math"
	"strconv"
	"sync"

	storage "superfast.local/node-storage"
)

type Status struct {
	SchemaVersion string `json:"schemaVersion"`
	StorageID     string `json:"storageId"`
	RunID         string `json:"runId"`
	BootSequence  string `json:"bootSequence"`
	Recovery      string `json:"recovery"`
	NetworkID     string `json:"configuredNetworkId"`
	ChainIDLE     string `json:"configuredChainIdLE"`
	GenesisHash   string `json:"configuredGenesisHash"`
}

// Unexported IO seam permits precise unknown-write regression tests. Production
// Open always creates the existing concrete Pebble adapter, never a supplied KV.
type storeIO interface {
	Get([]byte) ([]byte, error)
	Apply([]storage.Mutation) error
	Close() error
}

type core struct {
	mu       sync.Mutex
	db       storeIO
	guard    directoryGuard
	current  record
	status   Status
	closed   bool
	unknown  bool
	halted   bool
	closeErr error
}

// Session copies share ownership and one close transition. IDs are public local
// storage/process identifiers, not peer identities, signing keys or authorities.
type Session struct{ core *core }

// Open synchronously writes the running record before exposing this session.
// Existing KV directories without a valid record are refused, never initialized.
func Open(dataDir string, network Network) (*Session, error) {
	if err := network.Validate(); err != nil {
		return nil, err
	}
	guard, fresh, err := prepareDirectories(dataDir)
	if err != nil {
		return nil, err
	}
	db, err := storage.Open(guard.kv)
	if err != nil {
		return nil, err
	}
	s, err := start(db, guard, fresh, network)
	if err != nil {
		return nil, errors.Join(err, db.Close())
	}
	return s, nil
}

func start(db storeIO, guard directoryGuard, fresh bool, network Network) (*Session, error) {
	if err := guard.check(); err != nil {
		return nil, err
	}
	if err := checkHalt(db); err != nil {
		return nil, err
	}
	raw, err := db.Get([]byte(recordKey))
	var r record
	recovery := "new"
	if errors.Is(err, storage.ErrNotFound) && fresh {
		r.Network = network
		if _, err := rand.Read(r.StorageID[:]); err != nil {
			return nil, err
		}
	} else if err != nil {
		if errors.Is(err, storage.ErrNotFound) {
			return nil, ErrMetadata
		}
		return nil, err
	} else {
		if fresh {
			return nil, ErrMetadata
		}
		r, err = decode(raw)
		if err != nil {
			return nil, err
		}
		if r.Network != network {
			return nil, ErrNetwork
		}
		recovery = "unclean_restart"
		if r.Clean {
			recovery = "clean_restart"
		}
	}
	if r.Boot == math.MaxUint64 {
		return nil, ErrExhausted
	}
	if _, err := rand.Read(r.RunID[:]); err != nil {
		return nil, err
	}
	if r.StorageID == [32]byte{} || r.RunID == [32]byte{} {
		return nil, ErrMetadata
	}
	r.Boot++
	r.Clean = false
	// Construct returned status before the sync write. The post-write directory
	// guard can still fail; no Session is then returned and the write is unknown.
	// This does not guarantee survival of runtime/OOM or physical failure.
	c := &core{db: db, guard: guard, current: r, status: Status{
		SchemaVersion: "superfast.infra.storage.v1",
		StorageID:     hex.EncodeToString(r.StorageID[:]), RunID: hex.EncodeToString(r.RunID[:]),
		BootSequence: strconv.FormatUint(r.Boot, 10), Recovery: recovery,
		NetworkID: hex.EncodeToString(network.NetworkID[:]), ChainIDLE: hex.EncodeToString(network.ChainIDLE[:]),
		GenesisHash: hex.EncodeToString(network.GenesisHash[:]),
	}}
	session := &Session{core: c}
	if err := db.Apply([]storage.Mutation{{Key: []byte(recordKey), Value: encode(r)}}); err != nil {
		return nil, errors.Join(ErrUnknown, err)
	}
	if err := guard.check(); err != nil {
		return nil, errors.Join(ErrUnknown, err)
	}
	return session, nil
}

func (s *Session) Snapshot() (Status, error) {
	if s == nil || s.core == nil {
		return Status{}, ErrClosed
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return Status{}, ErrClosed
	}
	if c.unknown {
		return Status{}, ErrUnknown
	}
	if c.halted {
		return Status{}, ErrHalted
	}
	return c.status, nil
}

// Close records a drained, orderly runtime stop and releases the DB. This fact
// is local and says nothing about chain safety, HALT, finality or antirollback.
func (s *Session) Close() error { return s.finish(true) }

// Abort releases the DB while preserving its last running/unclean record.
func (s *Session) Abort() error { return s.finish(false) }

func (s *Session) finish(clean bool) error {
	if s == nil || s.core == nil {
		return nil
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return c.closeErr
	}
	c.closed = true
	var writeErr error
	if clean && !c.unknown && !c.halted {
		if err := c.guard.check(); err != nil {
			writeErr = err
		} else {
			next := c.current
			next.Clean = true
			if err := c.db.Apply([]storage.Mutation{{Key: []byte(recordKey), Value: encode(next)}}); err != nil {
				c.unknown = true
				writeErr = errors.Join(ErrUnknown, err)
			} else if err := c.guard.check(); err != nil {
				c.unknown = true
				writeErr = errors.Join(ErrUnknown, err)
			}
		}
	}
	c.closeErr = errors.Join(writeErr, c.db.Close())
	return c.closeErr
}
