// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package recovery

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"os"

	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/internal/protocol/accountjournal"
	"superfast.local/node/internal/protocol/accountledger"
)

const ConfigFormat = "superfast.infra.development-recovery.v1"
const MaxConfigBytes = 4 << 20 // Local bootstrap file budget, not a chain cap.
var ErrConfig = errors.New("recovery: invalid development bootstrap file")

// File is a strictly canonical local JSON carrier of existing Go value types.
// Every field must be present, fixed arrays complete, keys in struct order;
// whitespace/indentation is allowed. Marshal this type to create a file. No
// secrets, signing permissions or production network authority are accepted.
type File struct {
	Format    string
	Namespace [32]byte
	Given     accountledger.DevelopmentState
}

func Load(name string, network boot.Network) (File, error) {
	f, err := os.Open(name)
	if err != nil {
		return File{}, ErrConfig
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, MaxConfigBytes+1))
	if err != nil || len(b) > MaxConfigBytes {
		return File{}, ErrConfig
	}
	return Decode(b, network)
}

func Decode(b []byte, network boot.Network) (File, error) {
	if len(b) == 0 || len(b) > MaxConfigBytes {
		return File{}, ErrConfig
	}
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	var file File
	if err := d.Decode(&file); err != nil {
		return File{}, ErrConfig
	}
	var tail any
	if err := d.Decode(&tail); err != io.EOF {
		return File{}, ErrConfig
	}
	// This detects duplicate/missing keys and underlength fixed arrays which the
	// standard JSON decoder otherwise pads or accepts. No JSON-to-P2P path exists.
	canonical, err := json.Marshal(file)
	if err != nil {
		return File{}, ErrConfig
	}
	var compact bytes.Buffer
	if json.Compact(&compact, b) != nil || !bytes.Equal(compact.Bytes(), canonical) {
		return File{}, ErrConfig
	}
	if file.Format != ConfigFormat || file.Namespace == [32]byte{} || file.Given.Accounts == nil {
		return File{}, ErrConfig
	}
	n := file.Given.Scope.Network
	if n.NetworkID != network.NetworkID || n.ChainIDLE != network.ChainIDLE || n.GenesisHash != network.GenesisHash {
		return File{}, ErrConfig
	}
	// Reuse the old complete bootstrap and ledger validation, including metadata,
	// parameter bounds, duplicates and amount/nonce/generation semantics.
	if _, err := accountjournal.DevelopmentBootstrapID(file.Namespace, file.Given); err != nil {
		return File{}, ErrConfig
	}
	return file, nil
}
