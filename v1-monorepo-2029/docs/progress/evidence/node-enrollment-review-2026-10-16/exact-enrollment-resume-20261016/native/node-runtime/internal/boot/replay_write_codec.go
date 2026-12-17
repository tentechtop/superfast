// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
)

var ErrReplayPending = errors.New("infra: unresolved or invalid checkpoint write intent; no automatic reset")

const replayWritesName = "infra-replay-writes-v1.log"
const replayWriteBytes = 626

type replayWrite struct {
	run           record
	exists        bool
	before, after ReplayPoint
}

func replayAdvance(before ReplayPoint, exists bool, next ReplayPoint) (bool, error) {
	if !next.valid() {
		return false, ErrReplayPoint
	}
	if !exists {
		return true, nil
	}
	if !before.valid() {
		return false, ErrReplayPoint
	}
	if before.JournalID != next.JournalID || before.BootstrapID != next.BootstrapID || next.Revision < before.Revision || next.FileBytes < before.FileBytes {
		return false, ErrReplayHistory
	}
	if next.Revision == before.Revision {
		if next != before {
			return false, ErrReplayHistory
		}
		return false, nil
	}
	if next.FileBytes == before.FileBytes {
		return false, ErrReplayHistory
	}
	return true, nil
}

func encodeReplayWrite(op replayWrite) []byte {
	b := make([]byte, replayWriteBytes)
	copy(b[:8], "SFRWOP01")
	binary.LittleEndian.PutUint16(b[8:10], 1)
	copy(b[10:221], encode(op.run))
	if op.exists {
		b[221] = 1
		copy(b[222:408], encodeReplay(op.before))
	}
	copy(b[408:594], encodeReplay(op.after))
	sum := sha256.Sum256(b[:594])
	copy(b[594:], sum[:])
	return b
}

func decodeReplayWrite(b []byte) (replayWrite, error) {
	if len(b) != replayWriteBytes || string(b[:8]) != "SFRWOP01" || binary.LittleEndian.Uint16(b[8:10]) != 1 || b[221] > 1 {
		return replayWrite{}, ErrReplayPending
	}
	sum := sha256.Sum256(b[:594])
	if !bytes.Equal(sum[:], b[594:]) {
		return replayWrite{}, ErrReplayPending
	}
	var op replayWrite
	var err error
	op.run, err = decode(b[10:221])
	if err != nil || op.run.Clean {
		return replayWrite{}, ErrReplayPending
	}
	op.exists = b[221] == 1
	if op.exists {
		op.before, err = decodeReplay(b[222:408])
		if err != nil {
			return replayWrite{}, ErrReplayPending
		}
	} else if !bytes.Equal(b[222:408], make([]byte, replayBytes)) {
		return replayWrite{}, ErrReplayPending
	}
	op.after, err = decodeReplay(b[408:594])
	if err != nil {
		return replayWrite{}, ErrReplayPending
	}
	advance, err := replayAdvance(op.before, op.exists, op.after)
	if err != nil || !advance {
		return replayWrite{}, ErrReplayPending
	}
	return op, nil
}
