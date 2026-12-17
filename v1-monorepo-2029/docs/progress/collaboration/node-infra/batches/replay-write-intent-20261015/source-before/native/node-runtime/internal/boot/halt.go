// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"errors"

	storage "superfast.local/node-storage"
)

var ErrHalted = errors.New("infra: halted recovery history; no automatic reset")

// The key is the one-way local HALT discriminator. Its value reuses the exact
// boot record encoding to preserve the observing storage/run/network context.
// Presence, even with a malformed value, never grants permission to restart.
const haltKey = "superfast/infra/known-history-halt/v1"

func checkHalt(db storeIO) error {
	_, err := db.Get([]byte(haltKey))
	if err == nil {
		return ErrHalted
	}
	if errors.Is(err, storage.ErrNotFound) {
		return nil
	}
	return err
}

// HaltKnownHistory permanently records a detected development-history hazard.
// Only a nil return acknowledges this local sync. Unknown/error outcomes stop
// this handle without claiming that a surviving marker was written. There is
// deliberately no clear/re-enroll API, and this is not an external freshness or
// clone detector. Its caller must have checked the actual remembered history.
func (s *Session) HaltKnownHistory() error {
	if s == nil || s.core == nil {
		return ErrClosed
	}
	c := s.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return ErrClosed
	}
	if c.unknown {
		return ErrUnknown
	}
	if c.halted {
		return nil
	}
	c.halted = true // All copies stop before the first persistence call.
	if err := c.guard.check(); err != nil {
		c.unknown = true
		return errors.Join(ErrUnknown, err)
	}
	if err := c.db.Apply([]storage.Mutation{{Key: []byte(haltKey), Value: encode(c.current)}}); err != nil {
		c.unknown = true
		return errors.Join(ErrUnknown, err)
	}
	if err := c.guard.check(); err != nil {
		c.unknown = true
		return errors.Join(ErrUnknown, err)
	}
	return nil
}
