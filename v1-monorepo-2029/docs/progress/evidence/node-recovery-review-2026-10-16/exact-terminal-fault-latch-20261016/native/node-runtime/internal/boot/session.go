// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"bytes"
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
	mu             sync.Mutex
	db             storeIO
	guard          directoryGuard
	current        record
	status         Status
	closed         bool
	unknown        bool
	halted         bool
	closeErr       error
	terminalErr    error
	faultIO        *faultLatchIO
	faultObserver  stageObserver
	writes         *replayWrites
	replayObserver stageObserver
}

// Session copies share ownership and one close transition. IDs are public local
// storage/process identifiers, not peer identities, signing keys or authorities.
type Session struct{ core *core }

// Open synchronously writes the running record before exposing this session.
// Independent initialization identity, owned root lease and completion are
// required before exposing a Session. Legacy directories are refused.
func Open(dataDir string, network Network) (*Session, error) {
	return openObserved(dataDir, network, nil)
}

func openObserved(dataDir string, network Network, observer stageObserver) (session *Session, result error) {
	if err := network.Validate(); err != nil {
		return nil, err
	}
	guard, pending, err := prepareDirectories(dataDir, network, observer)
	if err != nil {
		return nil, err
	}
	defer func() {
		if session == nil {
			result = errors.Join(result, guard.release())
		}
	}()
	db, err := storage.Open(guard.kv)
	if err != nil {
		return nil, err
	}
	s, err := startObserved(db, guard, pending, network, observer)
	if err != nil {
		return nil, errors.Join(err, db.Close())
	}
	return s, nil
}

func start(db storeIO, guard directoryGuard, fresh bool, network Network) (*Session, error) {
	return startObserved(db, guard, fresh, network, nil)
}

func startObserved(db storeIO, guard directoryGuard, pending bool, network Network, observer stageObserver) (session *Session, result error) {
	return startFaultObserved(db, guard, pending, network, observer, nil, nil)
}

func startFaultObserved(db storeIO, guard directoryGuard, pending bool, network Network, observer stageObserver, faultIO *faultLatchIO, faultObserver stageObserver) (session *Session, result error) {
	if err := guard.check(); err != nil {
		return nil, err
	}
	if err := checkHalt(db); err != nil {
		return nil, err
	}
	if err := checkFaultLatch(guard); err != nil {
		return nil, err
	}
	identity, identityErr := db.Get([]byte(identityKey))
	raw, err := db.Get([]byte(recordKey))
	var r record
	recovery := "new"
	if pending {
		_, replayErr := db.Get([]byte(replayKey))
		if !errors.Is(replayErr, storage.ErrNotFound) {
			return nil, errors.Join(ErrIdentity, replayErr)
		}
		absent := errors.Is(err, storage.ErrNotFound) && errors.Is(identityErr, storage.ErrNotFound)
		complete := err == nil && identityErr == nil && bytes.Equal(raw, encode(guard.first)) && bytes.Equal(identity, encode(guard.first))
		if !(absent && guard.emptyKV) && !complete {
			return nil, errors.Join(ErrIdentity, err, identityErr)
		}
		r = guard.first
		if guard.resumed {
			recovery = "initialization_recovered"
		}
	} else {
		if identityErr != nil || !bytes.Equal(identity, encode(guard.first)) {
			return nil, errors.Join(ErrIdentity, identityErr)
		}
		if err != nil {
			return nil, errors.Join(ErrMetadata, err)
		}
		r, err = decode(raw)
		if err != nil {
			return nil, err
		}
		if r.Network != network || r.StorageID != guard.first.StorageID {
			return nil, ErrIdentity
		}
		recovery = "unclean_restart"
		if r.Clean {
			recovery = "clean_restart"
		}
	}
	writes, err := loadReplayWrites(guard, db, r, pending, false, observer)
	if err != nil {
		return nil, err
	}
	defer func() {
		if session == nil && writes != nil {
			result = errors.Join(result, writes.Close())
		}
	}()
	if !pending {
		if r.Boot == math.MaxUint64 {
			return nil, ErrExhausted
		}
		if _, err := rand.Read(r.RunID[:]); err != nil {
			return nil, err
		}
		r.Boot++
	}
	if r.StorageID == [32]byte{} || r.RunID == [32]byte{} {
		return nil, ErrMetadata
	}
	r.Clean = false
	if err := atStage(observer, "boot_before_write"); err != nil {
		return nil, err
	}
	mutations := []storage.Mutation{{Key: []byte(recordKey), Value: encode(r)}}
	if pending {
		mutations = append(mutations, storage.Mutation{Key: []byte(identityKey), Value: encode(guard.first)})
	}
	if writes != nil {
		if err := writes.checkAnchor(); err != nil {
			return nil, err
		}
	}
	if err := db.Apply(mutations); err != nil {
		return nil, saveTerminalFault(guard, r, faultBoot, err, faultIO, faultObserver)
	}
	if err := atStage(observer, "boot_synced"); err != nil {
		return nil, saveTerminalFault(guard, r, faultBoot, err, faultIO, faultObserver)
	}
	if err := guard.check(); err != nil {
		return nil, saveTerminalFault(guard, r, faultBoot, err, faultIO, faultObserver)
	}
	if err := guard.complete(observer); err != nil {
		return nil, saveTerminalFault(guard, r, faultBoot, err, faultIO, faultObserver)
	}
	// Both durable boundaries and guards precede exposing any Session. Runtime
	// allocation/OOM and physical failure remain outside this process contract.
	c := &core{db: db, guard: guard, current: r, writes: writes, faultIO: faultIO, faultObserver: faultObserver, status: Status{
		SchemaVersion: "superfast.infra.storage.v1",
		StorageID:     hex.EncodeToString(r.StorageID[:]), RunID: hex.EncodeToString(r.RunID[:]),
		BootSequence: strconv.FormatUint(r.Boot, 10), Recovery: recovery,
		NetworkID: hex.EncodeToString(network.NetworkID[:]), ChainIDLE: hex.EncodeToString(network.ChainIDLE[:]),
		GenesisHash: hex.EncodeToString(network.GenesisHash[:]),
	}}
	session = &Session{core: c}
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
	writeErr := c.terminalErr
	if clean && !c.unknown && !c.halted && c.writes != nil {
		if err := c.writes.verifyPoint(c.db); err != nil {
			c.unknown = true
			writeErr = errors.Join(ErrUnknown, err)
		}
	}
	var intentCloseErr error
	if c.writes != nil {
		intentCloseErr = c.writes.Close()
		if intentCloseErr != nil {
			c.unknown = true
		}
	}
	if clean && !c.unknown && !c.halted {
		guardErr := c.guard.check()
		if c.writes != nil {
			guardErr = errors.Join(guardErr, c.writes.checkAnchor())
		}
		if err := guardErr; err != nil {
			writeErr = err
		} else {
			next := c.current
			next.Clean = true
			if err := c.db.Apply([]storage.Mutation{{Key: []byte(recordKey), Value: encode(next)}}); err != nil {
				writeErr = c.stopPersistence(faultClean, next, err)
			} else if err := c.guard.check(); err != nil {
				writeErr = c.stopPersistence(faultClean, next, err)
			}
		}
	}
	c.closeErr = errors.Join(writeErr, intentCloseErr, c.db.Close(), c.guard.release())
	return c.closeErr
}
