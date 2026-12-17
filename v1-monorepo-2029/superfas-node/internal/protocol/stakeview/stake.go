// Package stakeview aggregates unique caller-supplied stake positions. It does
// not authenticate eligibility, registration, historical state, or finality.
package stakeview

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"hash"
	"math/big"
	"sort"

	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

const Version = "0.1.0"
const formatVersion uint16 = 1

type ID = [32]byte

// Anchor omits the derived SetDigest to avoid a self-referential commitment.
// These are caller-supplied historical identifiers, not authenticated facts.
type Anchor struct {
	NetworkID, ChainIDLE, GenesisHash ID
	Height                            uint64
	RulesDigest, ParentHash           ID
}

type EligibilityAssumption uint8

// CallerSuppliedFinalizedEligibility acknowledges that Build does NOT prove
// that the positions are finalized or eligible under the identified rules.
const CallerSuppliedFinalizedEligibility EligibilityAssumption = 1

// Position uses a candidate tooling carrier of at most 256 amount bits. It is
// not a selected native asset, economic wire format, or lifecycle state machine.
// Eligibility is independently supplied for consensus and governance.
type Position struct {
	ID, OwnerID, ValidatorID              ID
	Amount                                *big.Int
	ConsensusEligible, GovernanceEligible bool
}

type ValidatorKey struct{ ValidatorID, KeyID ID }

type Input struct {
	Assumption    EligibilityAssumption
	Anchor        Anchor
	Positions     []Position
	ValidatorKeys []ValidatorKey
}

// Limits are local work budgets only. Exhaustion never removes stake from a
// denominator or establishes a protocol validator-count limit.
type Limits struct{ MaxPositions, MaxValidators, MaxOwners uint32 }

func DefaultLimits() Limits { return Limits{65536, 16384, 65536} }

type Commitments struct{ LedgerDigest, SetDigest ID }
type OwnerWeight struct {
	OwnerID ID
	Weight  *big.Int
}
type Weights struct{ Ledger, Consensus, Governance *big.Int }

type state struct {
	context     contextwire.Context
	commitments Commitments
	members     []quorumbitmap.Member
	owners      []OwnerWeight
	totals      Weights
}

// UnauthenticatedView has immutable private retained state. It carries no
// trusted-history, PoP, account ownership, voting, or ValidQC authority.
type UnauthenticatedView struct{ state *state }

type Error struct{ Code string }

func (e *Error) Error() string { return "stakeview: " + e.Code }
func reject(code string) error { return &Error{code} }

func validLimits(l Limits) bool {
	d := DefaultLimits()
	return l.MaxPositions > 0 && l.MaxPositions <= d.MaxPositions &&
		l.MaxValidators > 0 && l.MaxValidators <= d.MaxValidators &&
		l.MaxOwners > 0 && l.MaxOwners <= d.MaxOwners
}

// Build checks every position ID before aggregating either independent weight
// view. The caller must not concurrently modify inputs while Build copies them.
// Aggregate weights use exact big.Int arithmetic and may exceed 256 bits.
func Build(input Input, limits Limits) (*UnauthenticatedView, error) {
	if !validLimits(limits) {
		return nil, reject("BUDGET")
	}
	if input.Assumption != CallerSuppliedFinalizedEligibility {
		return nil, reject("ELIGIBILITY_ASSUMPTION")
	}
	if uint64(len(input.Positions)) > uint64(limits.MaxPositions) ||
		uint64(len(input.ValidatorKeys)) > uint64(limits.MaxValidators) {
		return nil, reject("LIMIT")
	}
	if len(input.Positions) == 0 {
		return nil, reject("EMPTY_POSITIONS")
	}

	positions := make([]Position, 0, len(input.Positions))
	seenPositions := make(map[ID]struct{}, len(input.Positions))
	consensus := make(map[ID]*big.Int)
	governance := make(map[ID]*big.Int)
	totals := Weights{new(big.Int), new(big.Int), new(big.Int)}
	for _, p := range input.Positions {
		if _, duplicate := seenPositions[p.ID]; duplicate {
			return nil, reject("DUPLICATE_POSITION")
		}
		seenPositions[p.ID] = struct{}{}
		if p.Amount == nil || p.Amount.Sign() <= 0 || p.Amount.BitLen() > 256 {
			return nil, reject("AMOUNT")
		}
		if !p.ConsensusEligible && !p.GovernanceEligible {
			return nil, reject("NO_ELIGIBILITY")
		}
		p.Amount = new(big.Int).Set(p.Amount)
		positions = append(positions, p)
		totals.Ledger.Add(totals.Ledger, p.Amount)
		if p.ConsensusEligible {
			if err := add(consensus, p.ValidatorID, p.Amount, limits.MaxValidators); err != nil {
				return nil, err
			}
			totals.Consensus.Add(totals.Consensus, p.Amount)
		}
		if p.GovernanceEligible {
			if err := add(governance, p.OwnerID, p.Amount, limits.MaxOwners); err != nil {
				return nil, err
			}
			totals.Governance.Add(totals.Governance, p.Amount)
		}
	}
	sort.Slice(positions, func(i, j int) bool { return less(positions[i].ID, positions[j].ID) })

	// Exact coverage prevents a missing/extra mapping from being silently pruned.
	keyMap := make(map[ID]ID, len(input.ValidatorKeys))
	seenKeys := make(map[ID]struct{}, len(input.ValidatorKeys))
	for _, key := range input.ValidatorKeys {
		if _, duplicate := keyMap[key.ValidatorID]; duplicate {
			return nil, reject("DUPLICATE_VALIDATOR")
		}
		if _, duplicate := seenKeys[key.KeyID]; duplicate {
			return nil, reject("DUPLICATE_KEY")
		}
		if _, used := consensus[key.ValidatorID]; !used {
			return nil, reject("EXTRA_KEY_MAPPING")
		}
		keyMap[key.ValidatorID] = key.KeyID
		seenKeys[key.KeyID] = struct{}{}
	}
	if len(keyMap) != len(consensus) {
		return nil, reject("MISSING_KEY_MAPPING")
	}
	members := make([]quorumbitmap.Member, 0, len(consensus))
	for id, weight := range consensus {
		members = append(members, quorumbitmap.Member{ID: id, KeyID: keyMap[id], Weight: weight})
	}
	sort.Slice(members, func(i, j int) bool { return less(members[i].ID, members[j].ID) })
	owners := make([]OwnerWeight, 0, len(governance))
	for id, weight := range governance {
		owners = append(owners, OwnerWeight{id, weight})
	}
	sort.Slice(owners, func(i, j int) bool { return less(owners[i].OwnerID, owners[j].OwnerID) })

	ledger := ledgerDigest(input.Anchor, positions, members)
	set := setDigest(ledger, members)
	a := input.Anchor
	context := contextwire.Context{NetworkID: a.NetworkID, ChainIDLE: a.ChainIDLE,
		GenesisHash: a.GenesisHash, Height: a.Height, RulesDigest: a.RulesDigest,
		SetDigest: set, ParentHash: a.ParentHash}
	return &UnauthenticatedView{&state{context, Commitments{ledger, set}, members, owners, totals}}, nil
}

func add(weights map[ID]*big.Int, id ID, amount *big.Int, cap uint32) error {
	if weight, found := weights[id]; found {
		weight.Add(weight, amount)
		return nil
	}
	if uint64(len(weights)) >= uint64(cap) {
		return reject("LIMIT")
	}
	weights[id] = new(big.Int).Set(amount)
	return nil
}

func less(a, b ID) bool { return bytes.Compare(a[:], b[:]) < 0 }

func putU16(h hash.Hash, n uint16) {
	var b [2]byte
	binary.LittleEndian.PutUint16(b[:], n)
	h.Write(b[:])
}
func putU32(h hash.Hash, n uint32) {
	var b [4]byte
	binary.LittleEndian.PutUint32(b[:], n)
	h.Write(b[:])
}
func putAnchor(h hash.Hash, a Anchor) {
	h.Write(a.NetworkID[:])
	h.Write(a.ChainIDLE[:])
	h.Write(a.GenesisHash[:])
	var height [8]byte
	binary.LittleEndian.PutUint64(height[:], a.Height)
	h.Write(height[:])
	h.Write(a.RulesDigest[:])
	h.Write(a.ParentHash[:])
}
func littleEndian(n *big.Int) []byte {
	b := n.Bytes()
	for i, j := 0, len(b)-1; i < j; i, j = i+1, j-1 {
		b[i], b[j] = b[j], b[i]
	}
	return b
}
func sum(h hash.Hash) ID {
	var digest ID
	copy(digest[:], h.Sum(nil))
	return digest
}
func ledgerDigest(anchor Anchor, positions []Position, members []quorumbitmap.Member) ID {
	h := sha256.New()
	h.Write([]byte("SFSTLED1"))
	putU16(h, formatVersion)
	putAnchor(h, anchor)
	putU32(h, uint32(len(positions)))
	for _, p := range positions {
		h.Write(p.ID[:])
		h.Write(p.OwnerID[:])
		h.Write(p.ValidatorID[:])
		var amount [32]byte
		copy(amount[:], littleEndian(p.Amount))
		h.Write(amount[:])
		var eligibility byte
		if p.ConsensusEligible {
			eligibility |= 1
		}
		if p.GovernanceEligible {
			eligibility |= 2
		}
		h.Write([]byte{eligibility})
	}
	putU32(h, uint32(len(members)))
	for _, member := range members {
		h.Write(member.ID[:])
		h.Write(member.KeyID[:])
	}
	return sum(h)
}
func setDigest(ledger ID, members []quorumbitmap.Member) ID {
	h := sha256.New()
	h.Write([]byte("SFSTSET1"))
	putU16(h, formatVersion)
	h.Write(ledger[:])
	putU32(h, uint32(len(members)))
	for _, member := range members {
		h.Write(member.ID[:])
		h.Write(member.KeyID[:])
		weight := littleEndian(member.Weight)
		putU32(h, uint32(len(weight)))
		h.Write(weight)
	}
	return sum(h)
}

func (v *UnauthenticatedView) checked() (*state, error) {
	if v == nil || v.state == nil {
		return nil, reject("VIEW")
	}
	return v.state, nil
}

func (v *UnauthenticatedView) Context() (contextwire.Context, error) {
	s, err := v.checked()
	if err != nil {
		return contextwire.Context{}, err
	}
	return s.context, nil
}

func (v *UnauthenticatedView) Commitments() (Commitments, error) {
	s, err := v.checked()
	if err != nil {
		return Commitments{}, err
	}
	return s.commitments, nil
}

func (v *UnauthenticatedView) ConsensusMembers() ([]quorumbitmap.Member, error) {
	s, err := v.checked()
	if err != nil {
		return nil, err
	}
	out := make([]quorumbitmap.Member, len(s.members))
	for i, member := range s.members {
		out[i] = quorumbitmap.Member{ID: member.ID, KeyID: member.KeyID, Weight: new(big.Int).Set(member.Weight)}
	}
	return out, nil
}

func (v *UnauthenticatedView) GovernanceOwners() ([]OwnerWeight, error) {
	s, err := v.checked()
	if err != nil {
		return nil, err
	}
	out := make([]OwnerWeight, len(s.owners))
	for i, owner := range s.owners {
		out[i] = OwnerWeight{owner.OwnerID, new(big.Int).Set(owner.Weight)}
	}
	return out, nil
}

func (v *UnauthenticatedView) Totals() (Weights, error) {
	s, err := v.checked()
	if err != nil {
		return Weights{}, err
	}
	return Weights{new(big.Int).Set(s.totals.Ledger), new(big.Int).Set(s.totals.Consensus), new(big.Int).Set(s.totals.Governance)}, nil
}

// QuorumCandidate preserves every supplied consensus-eligible validator in the
// denominator. Its return value is NOT an authenticated historical snapshot.
func (v *UnauthenticatedView) QuorumCandidate() (*quorumbitmap.Snapshot, error) {
	s, err := v.checked()
	if err != nil {
		return nil, err
	}
	if len(s.members) == 0 {
		return nil, reject("EMPTY_CONSENSUS")
	}
	return quorumbitmap.NewSnapshot(s.context, s.members)
}
