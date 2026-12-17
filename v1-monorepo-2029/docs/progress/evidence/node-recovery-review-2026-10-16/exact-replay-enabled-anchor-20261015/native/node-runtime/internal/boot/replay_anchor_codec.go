// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
)

var ErrReplayAnchor = errors.New("infra: missing or mismatched replay enable anchor; no automatic adoption")

const replayAnchorName = "infra-replay-enabled-v1"
const replayAnchorBytes = 610

type replayAnchor struct {
	first                            record
	rootDev, rootIno, logDev, logIno uint64
	exists                           bool
	baseline                         ReplayPoint
}

func replayHeader(first record) []byte {
	b := make([]byte, 138)
	copy(b, "SFDLOG01")
	binary.LittleEndian.PutUint16(b[8:10], 1)
	copy(b[10:42], first.Network.NetworkID[:])
	copy(b[42:74], first.Network.ChainIDLE[:])
	copy(b[74:106], first.Network.GenesisHash[:])
	id := sha256.Sum256(append([]byte("SFREPLAY-WRITES-1"), first.StorageID[:]...))
	copy(b[106:], id[:])
	return b
}

func encodeReplayAnchor(a replayAnchor) []byte {
	b := make([]byte, replayAnchorBytes)
	copy(b, "SFRENA01")
	binary.LittleEndian.PutUint16(b[8:10], 1)
	copy(b[10:221], encode(a.first))
	for i, v := range []uint64{a.rootDev, a.rootIno, a.logDev, a.logIno} {
		binary.LittleEndian.PutUint64(b[221+i*8:], v)
	}
	copy(b[253:391], replayHeader(a.first))
	if a.exists {
		b[391] = 1
		copy(b[392:578], encodeReplay(a.baseline))
	}
	sum := sha256.Sum256(b[:578])
	copy(b[578:], sum[:])
	return b
}

func decodeReplayAnchor(b []byte) (a replayAnchor, err error) {
	if len(b) != replayAnchorBytes || string(b[:8]) != "SFRENA01" || binary.LittleEndian.Uint16(b[8:10]) != 1 || b[391] > 1 {
		return a, ErrReplayAnchor
	}
	sum := sha256.Sum256(b[:578])
	if !bytes.Equal(sum[:], b[578:]) {
		return a, ErrReplayAnchor
	}
	a.first, err = decodeIdentity(b[10:221])
	if err != nil || !bytes.Equal(b[253:391], replayHeader(a.first)) {
		return replayAnchor{}, ErrReplayAnchor
	}
	a.rootDev = binary.LittleEndian.Uint64(b[221:229])
	a.rootIno = binary.LittleEndian.Uint64(b[229:237])
	a.logDev = binary.LittleEndian.Uint64(b[237:245])
	a.logIno = binary.LittleEndian.Uint64(b[245:253])
	if a.rootIno == 0 || a.logIno == 0 {
		return replayAnchor{}, ErrReplayAnchor
	}
	a.exists = b[391] == 1
	if a.exists {
		a.baseline, err = decodeReplay(b[392:578])
		if err != nil {
			return replayAnchor{}, ErrReplayAnchor
		}
	} else if !bytes.Equal(b[392:578], make([]byte, replayBytes)) {
		return replayAnchor{}, ErrReplayAnchor
	}
	return a, nil
}
