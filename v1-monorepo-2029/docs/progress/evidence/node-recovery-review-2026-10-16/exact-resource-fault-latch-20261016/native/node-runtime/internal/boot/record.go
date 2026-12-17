// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package boot

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
)

var (
	ErrConfig      = errors.New("infra: invalid network configuration")
	ErrMetadata    = errors.New("infra: invalid or missing boot metadata; no automatic reset")
	ErrNetwork     = errors.New("infra: data directory belongs to another configured network")
	ErrClosed      = errors.New("infra: session closed")
	ErrUnknown     = errors.New("infra: storage outcome unknown; reopen required")
	ErrExhausted   = errors.New("infra: boot sequence exhausted")
	ErrPath        = errors.New("infra: dedicated absolute private data directory required")
	ErrUnsupported = errors.New("infra: this startup host currently requires Linux")
)

// Network is a local configuration binding, never an authenticated chain anchor.
type Network struct {
	NetworkID   [32]byte
	ChainIDLE   [32]byte
	GenesisHash [32]byte
}

func (n Network) Validate() error {
	if n.NetworkID == [32]byte{} || n.ChainIDLE == [32]byte{} || n.GenesisHash == [32]byte{} {
		return ErrConfig
	}
	return nil
}

func ParseNetwork(network, chainLE, genesis string) (Network, error) {
	var n Network
	for _, part := range []struct {
		text string
		out  *[32]byte
	}{{network, &n.NetworkID}, {chainLE, &n.ChainIDLE}, {genesis, &n.GenesisHash}} {
		if len(part.text) != 64 {
			return Network{}, ErrConfig
		}
		raw, err := hex.DecodeString(part.text)
		if err != nil || hex.EncodeToString(raw) != part.text {
			return Network{}, ErrConfig
		}
		copy(part.out[:], raw)
	}
	if err := n.Validate(); err != nil {
		return Network{}, err
	}
	return n, nil
}

// Local persistence format; this is neither a P2P message nor a chain schema.
// 8 magic + u16 version + 3*32 network + 32 storage + 32 run + u64 boot
// + u8 clean + SHA256(all preceding bytes) = 211 bytes, exact EOF.
const recordSize = 211
const recordKey = "superfast/infra/boot/v1"

type record struct {
	Network   Network
	StorageID [32]byte
	RunID     [32]byte
	Boot      uint64
	Clean     bool
}

func encode(r record) []byte {
	b := make([]byte, recordSize)
	copy(b[:8], "SFINFRA1")
	binary.LittleEndian.PutUint16(b[8:10], 1)
	copy(b[10:42], r.Network.NetworkID[:])
	copy(b[42:74], r.Network.ChainIDLE[:])
	copy(b[74:106], r.Network.GenesisHash[:])
	copy(b[106:138], r.StorageID[:])
	copy(b[138:170], r.RunID[:])
	binary.LittleEndian.PutUint64(b[170:178], r.Boot)
	if r.Clean {
		b[178] = 1
	}
	sum := sha256.Sum256(b[:179])
	copy(b[179:], sum[:])
	return b
}

func decode(b []byte) (record, error) {
	if len(b) != recordSize || string(b[:8]) != "SFINFRA1" || binary.LittleEndian.Uint16(b[8:10]) != 1 || b[178] > 1 {
		return record{}, ErrMetadata
	}
	sum := sha256.Sum256(b[:179])
	if !bytes.Equal(sum[:], b[179:]) {
		return record{}, ErrMetadata
	}
	var r record
	copy(r.Network.NetworkID[:], b[10:42])
	copy(r.Network.ChainIDLE[:], b[42:74])
	copy(r.Network.GenesisHash[:], b[74:106])
	copy(r.StorageID[:], b[106:138])
	copy(r.RunID[:], b[138:170])
	r.Boot = binary.LittleEndian.Uint64(b[170:178])
	r.Clean = b[178] == 1
	if r.Network.Validate() != nil || r.StorageID == [32]byte{} || r.RunID == [32]byte{} || r.Boot == 0 {
		return record{}, ErrMetadata
	}
	return r, nil
}
