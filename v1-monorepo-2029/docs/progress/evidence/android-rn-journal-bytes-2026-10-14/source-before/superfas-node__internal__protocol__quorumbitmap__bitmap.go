// Package quorumbitmap is an offline candidate for signer selection and weight
// arithmetic. It does not authenticate snapshots, signatures, QCs or finality.
package quorumbitmap

import (
	"bytes"
	"math/big"
	"sort"

	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/contextwire"
)

const Version = "0.1.0"

type ID [32]byte

// Member inputs must eventually come from an authenticated historical set.
// KeyID equality only detects equal supplied identifiers, not BLS key validity.
// Weight is an arbitrary-precision offline input, not a ledger wire format.
type Member struct {
	ID, KeyID ID
	Weight    *big.Int
}

type weightedMember struct {
	id     ID
	weight *big.Int
}

// Snapshot has no online flag. Its denominator includes every supplied member.
// All retained input state is copied, and fields remain private.
type Snapshot struct {
	context contextwire.Context
	members []weightedMember
	index   map[ID]int
	total   *big.Int
}

type Summary struct {
	Total, Selected      *big.Int
	SignerCount          uint64
	MeetsWeightThreshold bool
}

type Error struct{ Code string }

func (e *Error) Error() string { return "quorumbitmap: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

func NewSnapshot(context contextwire.Context, members []Member) (*Snapshot, error) {
	if len(members) == 0 {
		return nil, reject("EMPTY_SET")
	}
	s := &Snapshot{context: context, total: new(big.Int), index: make(map[ID]int)}
	keys := make(map[ID]bool)
	for _, m := range members {
		if m.Weight == nil || m.Weight.Sign() <= 0 {
			return nil, reject("WEIGHT")
		}
		if _, duplicate := s.index[m.ID]; duplicate {
			return nil, reject("DUPLICATE_ID")
		}
		if keys[m.KeyID] {
			return nil, reject("DUPLICATE_KEY")
		}
		s.index[m.ID], keys[m.KeyID] = 0, true
		w := new(big.Int).Set(m.Weight)
		s.members = append(s.members, weightedMember{m.ID, w})
		s.total.Add(s.total, w)
	}
	sort.Slice(s.members, func(i, j int) bool { return bytes.Compare(s.members[i].id[:], s.members[j].id[:]) < 0 })
	for i, m := range s.members {
		s.index[m.id] = i
	}
	return s, nil
}

func size(s *Snapshot, context contextwire.Context, maxWireBytes uint32) (int, error) {
	if s == nil || s.total == nil || len(s.members) == 0 {
		return 0, reject("SNAPSHOT")
	}
	if s.context != context {
		return 0, reject("CONTEXT")
	}
	if maxWireBytes < 5 || maxWireBytes > borsh.DefaultLimits().MaxCollectionBytes+4 {
		return 0, reject("BUDGET")
	}
	n := uint64(len(s.members))
	b := n / 8
	if n%8 != 0 {
		b++
	}
	if b+4 > uint64(maxWireBytes) {
		return 0, reject("LIMIT")
	}
	return int(b), nil // b <= len(s.members), so it also fits the host int.
}

func limits(maxWireBytes uint32) borsh.Limits {
	l := borsh.DefaultLimits()
	l.MaxInputBytes, l.MaxOutputBytes, l.MaxCollectionBytes = maxWireBytes, maxWireBytes, maxWireBytes-4
	return l
}

// EncodeSelection accepts caller-selected member IDs, never caller weights.
// Different input orders produce the same bitmap; duplicates are rejected.
// This is a nested Borsh bytes field, not a versioned full certificate/frame.
func EncodeSelection(s *Snapshot, context contextwire.Context, signers []ID, maxWireBytes uint32) ([]byte, error) {
	b, err := size(s, context, maxWireBytes)
	if err != nil {
		return nil, err
	}
	bitmap := make([]byte, b)
	for _, id := range signers {
		i, exists := s.index[id]
		if !exists {
			return nil, reject("UNKNOWN_MEMBER")
		}
		mask := byte(1) << uint(i%8)
		if bitmap[i/8]&mask != 0 {
			return nil, reject("DUPLICATE_MEMBER")
		}
		bitmap[i/8] |= mask
	}
	return borsh.Encode(borsh.Schema{Kind: "bytes"}, bitmap, limits(maxWireBytes))
}

// Tally checks canonical bitmap syntax, matching supplied context and exact
// 3*Selected > 2*Total. True is only a weight condition, never a verified QC.
func Tally(s *Snapshot, context contextwire.Context, wire []byte, maxWireBytes uint32) (Summary, error) {
	b, err := size(s, context, maxWireBytes)
	if err != nil {
		return Summary{}, err
	}
	if uint64(len(wire)) > uint64(maxWireBytes) {
		return Summary{}, reject("LIMIT")
	}
	value, err := borsh.Decode(borsh.Schema{Kind: "bytes"}, wire, limits(maxWireBytes))
	if err != nil {
		return Summary{}, err
	}
	bitmap := value.([]byte)
	if len(bitmap) != b {
		return Summary{}, reject("SIZE")
	}
	if remainder := uint(len(s.members) % 8); remainder != 0 && bitmap[b-1]>>remainder != 0 {
		return Summary{}, reject("PADDING")
	}
	selected := new(big.Int)
	var count uint64
	for i, member := range s.members {
		if bitmap[i/8]&(byte(1)<<uint(i%8)) != 0 {
			selected.Add(selected, member.weight)
			count++
		}
	}
	threeSelected := new(big.Int).Mul(selected, big.NewInt(3))
	twoTotal := new(big.Int).Lsh(s.total, 1)
	return Summary{new(big.Int).Set(s.total), selected, count, threeSelected.Cmp(twoTotal) > 0}, nil
}
