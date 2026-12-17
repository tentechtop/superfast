// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"

	storage "superfast.local/node-storage"
)

var (
	ErrReplayPoint   = errors.New("infra: invalid remembered replay point")
	ErrReplayCAS     = errors.New("infra: remembered replay point changed")
	ErrReplayHistory = errors.New("infra: replay history regression or domain change")
)

const replayKey = "superfast/infra/development-replay/v1"
const replayBytes = 186

// ReplayPoint remembers a local, unverified development journal prefix. It is
// neither a finality proof nor a trusted balance, HALT or external freshness anchor.
type ReplayPoint struct {
	JournalID   [32]byte
	BootstrapID [32]byte
	StateID     [32]byte
	Revision    uint64
	FileBytes   uint64
	FileHash    [32]byte
}

func (p ReplayPoint) valid() bool {
	return p.JournalID != [32]byte{} && p.BootstrapID != [32]byte{} && p.StateID != [32]byte{} &&
		p.FileHash != [32]byte{} && p.FileBytes >= 138 && p.FileBytes <= 64<<20
}

func encodeReplay(p ReplayPoint) []byte {
	b := make([]byte, replayBytes)
	copy(b[:8], "SFRPLY01")
	binary.LittleEndian.PutUint16(b[8:10], 1)
	copy(b[10:42], p.JournalID[:])
	copy(b[42:74], p.BootstrapID[:])
	copy(b[74:106], p.StateID[:])
	binary.LittleEndian.PutUint64(b[106:114], p.Revision)
	binary.LittleEndian.PutUint64(b[114:122], p.FileBytes)
	copy(b[122:154], p.FileHash[:])
	sum := sha256.Sum256(b[:154])
	copy(b[154:], sum[:])
	return b
}
func decodeReplay(b []byte) (ReplayPoint, error) {
	if len(b) != replayBytes || string(b[:8]) != "SFRPLY01" || binary.LittleEndian.Uint16(b[8:10]) != 1 {
		return ReplayPoint{}, ErrReplayPoint
	}
	sum := sha256.Sum256(b[:154])
	if !bytes.Equal(sum[:], b[154:]) {
		return ReplayPoint{}, ErrReplayPoint
	}
	var p ReplayPoint
	copy(p.JournalID[:], b[10:42])
	copy(p.BootstrapID[:], b[42:74])
	copy(p.StateID[:], b[74:106])
	p.Revision = binary.LittleEndian.Uint64(b[106:114])
	p.FileBytes = binary.LittleEndian.Uint64(b[114:122])
	copy(p.FileHash[:], b[122:154])
	if !p.valid() {
		return ReplayPoint{}, ErrReplayPoint
	}
	return p, nil
}

func (c *core) replayUsable() error {
	if c.closed {
		return ErrClosed
	}
	if c.unknown {
		return ErrUnknown
	}
	if c.halted {
		return ErrHalted
	}
	if err := c.guard.check(); err != nil {
		c.unknown = true
		return err
	}
	return nil
}
func (c *core) loadReplay() (ReplayPoint, bool, error) {
	b, err := c.db.Get([]byte(replayKey))
	if errors.Is(err, storage.ErrNotFound) {
		return ReplayPoint{}, false, nil
	}
	if err != nil {
		c.unknown = true
		return ReplayPoint{}, false, err
	}
	p, err := decodeReplay(b)
	if err != nil {
		c.unknown = true
		return ReplayPoint{}, false, err
	}
	return p, true, nil
}
func (s *Session) LoadReplayPoint() (ReplayPoint, bool, error) {
	if s == nil || s.core == nil {
		return ReplayPoint{}, false, ErrClosed
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.replayUsable(); err != nil {
		return ReplayPoint{}, false, err
	}
	return c.loadReplay()
}

// CommitReplayPoint is a local CAS after the caller has replayed the actual
// signed log and checked its old prefix. Public fields grant no chain authority.
// The actual previous value is read under the same owned mutex, never trusted
// from the caller's exists flag. Unknown writes poison reads and prevent clean.
func (s *Session) CommitReplayPoint(before ReplayPoint, exists bool, next ReplayPoint) error {
	if s == nil || s.core == nil {
		return ErrClosed
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.replayUsable(); err != nil {
		return err
	}
	if !next.valid() {
		return ErrReplayPoint
	}
	current, found, err := c.loadReplay()
	if err != nil {
		return err
	}
	if found != exists || current != before {
		return ErrReplayCAS
	}
	if found {
		if current.JournalID != next.JournalID || current.BootstrapID != next.BootstrapID || next.Revision < current.Revision || next.FileBytes < current.FileBytes {
			return ErrReplayHistory
		}
		if next.Revision == current.Revision {
			if next != current {
				return ErrReplayHistory
			}
			return nil
		}
		if next.FileBytes == current.FileBytes {
			return ErrReplayHistory
		}
	}
	if err := c.db.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(next)}}); err != nil {
		c.unknown = true
		return errors.Join(ErrUnknown, err)
	}
	if err := c.guard.check(); err != nil {
		c.unknown = true
		return errors.Join(ErrUnknown, err)
	}
	return nil
}
