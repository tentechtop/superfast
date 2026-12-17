package vm

import (
	"bytes"
	"encoding/hex"
	"fmt"
	"math/big"
)

type EVMRealmInfo struct {
	Initialized     bool
	Root            string
	ChainID         string
	BackingLamports uint64
}

func EVMRealmBalance(chainID string, program, realm Address, data []byte, to [20]byte) (string, error) {
	if _, err := InspectEVMRealm(chainID, program, realm, data); err != nil {
		return "", err
	}
	world, initialized, err := decodeEVMWorld(data)
	if err != nil || !initialized {
		return "", fmt.Errorf("EVM realm is not initialized")
	}
	if to == ([20]byte{}) {
		copy(to[:], world.Root[:])
	}
	for _, account := range world.Accounts {
		if bytes.Equal(account.Address[:], to[:]) {
			return new(big.Int).SetBytes(account.Balance[:]).String(), nil
		}
	}
	return "0", nil
}

// EVMRealmCode returns a copy of bounded runtime code for template verification.
func EVMRealmCode(chainID string, program, realm Address, data []byte, to [20]byte) ([]byte, error) {
	if _, err := InspectEVMRealm(chainID, program, realm, data); err != nil {
		return nil, err
	}
	world, initialized, err := decodeEVMWorld(data)
	if err != nil || !initialized {
		return nil, fmt.Errorf("EVM realm is not initialized")
	}
	if to == ([20]byte{}) {
		copy(to[:], world.Root[:])
	}
	for _, account := range world.Accounts {
		if bytes.Equal(account.Address[:], to[:]) {
			return append([]byte(nil), account.Code...), nil
		}
	}
	return nil, nil
}

// InspectEVMRealm validates persisted identity before exposing public metadata.
func InspectEVMRealm(chainID string, program, realm Address, data []byte) (EVMRealmInfo, error) {
	world, initialized, err := decodeEVMWorld(data)
	if err != nil {
		return EVMRealmInfo{}, err
	}
	expected := EVMChainID(chainID, program, realm)
	info := EVMRealmInfo{Initialized: initialized, ChainID: "0x" + expected.Text(16)}
	if !initialized {
		return info, nil
	}
	var identity [32]byte
	expected.FillBytes(identity[:])
	if world.Program != program || world.Realm != realm || world.ChainID != identity {
		return EVMRealmInfo{}, fmt.Errorf("%w: EVM realm identity mismatch", ErrInvalidAccount)
	}
	info.Root, info.BackingLamports = "0x"+hex.EncodeToString(world.Root[:]), world.BackingLamports
	return info, nil
}
