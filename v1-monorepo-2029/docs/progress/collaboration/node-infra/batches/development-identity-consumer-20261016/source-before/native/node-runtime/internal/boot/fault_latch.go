// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
)

var ErrFaultLatched = errors.New("infra: terminal persistence fault latched; no automatic reset")
var ErrFaultSave = errors.New("infra: terminal fault latch not acknowledged")

const faultLatchName = "infra-terminal-fault-v1"
const faultLatchBytes = 481

type faultKind byte

const (
	faultBoot        faultKind = 1
	faultClean       faultKind = 2
	faultHalt        faultKind = 3
	faultIntent      faultKind = 4
	faultEnable      faultKind = 5
	faultIntentClose faultKind = 6
	faultDBClose     faultKind = 7
	faultEnrollment  faultKind = 8
)

type faultRecord struct {
	first, attempt   record
	rootDev, rootIno uint64
	kind             faultKind
}

func encodeFault(f faultRecord) []byte {
	b := make([]byte, faultLatchBytes)
	copy(b, "SFFAIL01")
	version := uint16(1)
	if f.kind > faultHalt {
		version = 2
	}
	if f.kind == faultEnrollment {
		version = 3
	}
	binary.LittleEndian.PutUint16(b[8:10], version)
	copy(b[10:221], encode(f.first))
	copy(b[221:432], encode(f.attempt))
	binary.LittleEndian.PutUint64(b[432:440], f.rootDev)
	binary.LittleEndian.PutUint64(b[440:448], f.rootIno)
	b[448] = byte(f.kind)
	sum := sha256.Sum256(b[:449])
	copy(b[449:], sum[:])
	return b
}
func decodeFault(b []byte) (f faultRecord, err error) {
	if len(b) != faultLatchBytes || string(b[:8]) != "SFFAIL01" {
		return f, ErrFaultSave
	}
	version := binary.LittleEndian.Uint16(b[8:10])
	if !(version == 1 && b[448] >= 1 && b[448] <= 3 || version == 2 && b[448] >= 4 && b[448] <= 7 || version == 3 && b[448] == 8) {
		return f, ErrFaultSave
	}
	sum := sha256.Sum256(b[:449])
	if !bytes.Equal(sum[:], b[449:]) {
		return f, ErrFaultSave
	}
	f.first, err = decodeIdentity(b[10:221])
	if err != nil {
		return faultRecord{}, ErrFaultSave
	}
	f.attempt, err = decode(b[221:432])
	if err != nil || f.attempt.Network != f.first.Network || f.attempt.StorageID != f.first.StorageID {
		return faultRecord{}, ErrFaultSave
	}
	f.rootDev = binary.LittleEndian.Uint64(b[432:440])
	f.rootIno = binary.LittleEndian.Uint64(b[440:448])
	f.kind = faultKind(b[448])
	if f.rootIno == 0 {
		return faultRecord{}, ErrFaultSave
	}
	return f, nil
}

func (c *core) stopPersistence(kind faultKind, attempt record, cause error) error {
	c.unknown = true // All Session copies stop before attempting the latch.
	if c.faultTried {
		c.terminalErr = errors.Join(c.terminalErr, ErrUnknown, cause)
		return c.terminalErr
	}
	c.faultTried = true
	err := saveTerminalFault(c.guard, attempt, kind, cause, c.faultIO, c.faultObserver)
	c.terminalErr = errors.Join(c.terminalErr, err)
	return err
}
