// Package contextwire is an offline draft layout for three consensus preimages.
// It does not hash, sign, validate votes, or implement a node/network protocol.
package contextwire

import (
	"fmt"

	"superfast.local/node/internal/protocol/borsh"
)

const Version = "0.1.0"
const FormatVersion uint16 = 1
const magic = "SFCPRE01"
const (
	PreparePurpose uint8 = 1
	CommitPurpose  uint8 = 2
	ExitPurpose    uint8 = 3
	PrepareBytes         = 251
	CommitBytes          = 283
	ExitBytes            = 219
	MaxBytes             = CommitBytes
)

// Context has opaque identifiers/digests. ChainIDLE is a 256-bit unsigned
// integer in exactly 32 little-endian bytes. No hash algorithm is selected.
// Syntax permits zero identifiers/heights; eligibility belongs to future F1/F2.
type Context struct {
	NetworkID   [32]byte
	ChainIDLE   [32]byte
	GenesisHash [32]byte
	Height      uint64
	RulesDigest [32]byte
	SetDigest   [32]byte
	ParentHash  [32]byte
}

type Prepare struct {
	Version   uint16
	Context   Context
	View      uint64
	BlockHash [32]byte
}

type Commit struct {
	Version   uint16
	Context   Context
	View      uint64
	BlockHash [32]byte
	PrepareID [32]byte
}

type Exit struct {
	Version    uint16
	Context    Context
	TargetView uint64
}

type Error struct{ Code string }

func (e *Error) Error() string { return "contextwire: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type field struct {
	schema borsh.Schema
	value  any
}

func fixed(b []byte) field {
	return field{borsh.Schema{Kind: "fixedbytes", Length: uint32(len(b))}, b}
}
func integer(n uint64) field { return field{borsh.Schema{Kind: "u64"}, n} }
func contextFields(c Context) []field {
	return []field{fixed(c.NetworkID[:]), fixed(c.ChainIDLE[:]), fixed(c.GenesisHash[:]), integer(c.Height), fixed(c.RulesDigest[:]), fixed(c.SetDigest[:]), fixed(c.ParentHash[:])}
}

func encode(version uint16, purpose uint8, size int, payload []field) ([]byte, error) {
	if version != FormatVersion {
		return nil, reject("VERSION")
	}
	fields := []field{fixed([]byte(magic)), {borsh.Schema{Kind: "u16"}, version}, {borsh.Schema{Kind: "u8"}, purpose}}
	fields = append(fields, payload...)
	out := make([]byte, 0, size)
	for _, f := range fields {
		b, err := borsh.Encode(f.schema, f.value, borsh.DefaultLimits())
		if err != nil {
			return nil, fmt.Errorf("contextwire primitive: %w", err)
		}
		out = append(out, b...)
	}
	if len(out) != size {
		return nil, reject("LAYOUT")
	}
	return out, nil
}

func EncodePrepare(p Prepare) ([]byte, error) {
	fields := append(contextFields(p.Context), integer(p.View), fixed(p.BlockHash[:]))
	return encode(p.Version, PreparePurpose, PrepareBytes, fields)
}
func EncodeCommit(p Commit) ([]byte, error) {
	fields := append(contextFields(p.Context), integer(p.View), fixed(p.BlockHash[:]), fixed(p.PrepareID[:]))
	return encode(p.Version, CommitPurpose, CommitBytes, fields)
}
func EncodeExit(p Exit) ([]byte, error) {
	return encode(p.Version, ExitPurpose, ExitBytes, append(contextFields(p.Context), integer(p.TargetView)))
}

func header(b []byte, purpose uint8, size int) error {
	if len(b) > MaxBytes {
		return reject("LIMIT_INPUT")
	}
	if len(b) < 11 {
		return reject("TRUNCATED")
	}
	if string(b[:8]) != magic {
		return reject("DOMAIN")
	}
	version, err := borsh.Decode(borsh.Schema{Kind: "u16"}, b[8:10], borsh.DefaultLimits())
	if err != nil {
		return err
	}
	if version.(uint16) != FormatVersion {
		return reject("VERSION")
	}
	if b[10] != purpose {
		return reject("PURPOSE")
	}
	if len(b) < size {
		return reject("TRUNCATED")
	}
	if len(b) > size {
		return reject("TRAILING")
	}
	return nil
}

// A reader is created only after validating the complete fixed object size.
type reader struct {
	b      []byte
	offset int
}

func (r *reader) take(schema borsh.Schema, width int) (any, error) {
	v, err := borsh.Decode(schema, r.b[r.offset:r.offset+width], borsh.DefaultLimits())
	if err == nil {
		r.offset += width
	}
	return v, err
}
func (r *reader) id() ([32]byte, error) {
	var out [32]byte
	v, err := r.take(borsh.Schema{Kind: "fixedbytes", Length: 32}, 32)
	if err != nil {
		return out, err
	}
	copy(out[:], v.([]byte))
	return out, nil
}
func (r *reader) number() (uint64, error) {
	v, err := r.take(borsh.Schema{Kind: "u64"}, 8)
	if err != nil {
		return 0, err
	}
	return v.(uint64), nil
}
func (r *reader) context() (Context, error) {
	var c Context
	for _, dest := range []*[32]byte{&c.NetworkID, &c.ChainIDLE, &c.GenesisHash} {
		v, err := r.id()
		if err != nil {
			return Context{}, err
		}
		*dest = v
	}
	h, err := r.number()
	if err != nil {
		return Context{}, err
	}
	c.Height = h
	for _, dest := range []*[32]byte{&c.RulesDigest, &c.SetDigest, &c.ParentHash} {
		v, err := r.id()
		if err != nil {
			return Context{}, err
		}
		*dest = v
	}
	return c, nil
}

func DecodePrepare(b []byte) (Prepare, error) {
	if err := header(b, PreparePurpose, PrepareBytes); err != nil {
		return Prepare{}, err
	}
	r := reader{b, 11}
	c, err := r.context()
	if err != nil {
		return Prepare{}, err
	}
	v, err := r.number()
	if err != nil {
		return Prepare{}, err
	}
	h, err := r.id()
	if err != nil {
		return Prepare{}, err
	}
	return Prepare{FormatVersion, c, v, h}, nil
}
func DecodeCommit(b []byte) (Commit, error) {
	if err := header(b, CommitPurpose, CommitBytes); err != nil {
		return Commit{}, err
	}
	r := reader{b, 11}
	c, err := r.context()
	if err != nil {
		return Commit{}, err
	}
	v, err := r.number()
	if err != nil {
		return Commit{}, err
	}
	h, err := r.id()
	if err != nil {
		return Commit{}, err
	}
	id, err := r.id()
	if err != nil {
		return Commit{}, err
	}
	return Commit{FormatVersion, c, v, h, id}, nil
}
func DecodeExit(b []byte) (Exit, error) {
	if err := header(b, ExitPurpose, ExitBytes); err != nil {
		return Exit{}, err
	}
	r := reader{b, 11}
	c, err := r.context()
	if err != nil {
		return Exit{}, err
	}
	v, err := r.number()
	if err != nil {
		return Exit{}, err
	}
	return Exit{FormatVersion, c, v}, nil
}
