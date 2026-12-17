// Package templates exposes pinned Solidity artifacts to RPC and offline tools.
package templates

import (
	_ "embed"
	"encoding/json"
)

//go:embed manifest.json
var manifestJSON []byte

type Argument struct {
	Name string `json:"name"`
	Type string `json:"type"`
}

type Template struct {
	ID                  string               `json:"id"`
	Version             int                  `json:"version"`
	Family              string               `json:"family"`
	Contract            string               `json:"contract"`
	Kind                string               `json:"kind"`
	ValueRequirement    string               `json:"value_requirement"`
	Constructor         []Argument           `json:"constructor"`
	ABI                 json.RawMessage      `json:"abi"`
	CreationBytecode    string               `json:"creation_bytecode"`
	CreationSHA256      string               `json:"creation_sha256"`
	RuntimeBytecode     string               `json:"runtime_bytecode"`
	ImmutableReferences []ImmutableReference `json:"immutable_references"`
	DeployedSizeBytes   int                  `json:"deployed_size_bytes"`
}

type ImmutableReference struct {
	Start  int `json:"start"`
	Length int `json:"length"`
}

type Manifest struct {
	Schema              string     `json:"schema"`
	Compiler            string     `json:"compiler"`
	EVMVersion          string     `json:"evm_version"`
	NativeWeiPerLamport string     `json:"native_wei_per_lamport"`
	Templates           []Template `json:"templates"`
}

func JSON() []byte { return append([]byte(nil), manifestJSON...) }

func Load() (Manifest, error) {
	var manifest Manifest
	err := json.Unmarshal(manifestJSON, &manifest)
	return manifest, err
}

func Lookup(id string) (Template, bool, error) {
	manifest, err := Load()
	if err != nil {
		return Template{}, false, err
	}
	for _, entry := range manifest.Templates {
		if entry.ID == id {
			return entry, true, nil
		}
	}
	return Template{}, false, nil
}
