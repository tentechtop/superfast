// This test module composes candidate components using explicit untrusted
// eligibility. It supplies no authoritative registration/history/FinalProof,
// has no production API, and must not be used to enable voting or wallet funds.
package identitystakeinterop

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/certwire"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/keyidentity"
	"superfast.local/node/internal/protocol/quorumbitmap"
	"superfast.local/node/internal/protocol/stakeview"
)

type registration struct {
	ValidatorID, KeyID, PublicKeyHex, PoPHex, SignedDeclarationHex string
}
type position struct {
	PositionID, OwnerID, ValidatorID, Amount string
	ConsensusEligible, GovernanceEligible    bool
}
type anchor struct {
	NetworkID, ChainIDLE, GenesisHash, Height, RulesDigest, ParentHash string
}
type certificateCase struct {
	ID, Kind, Hex string
	ChecksPassed  bool
}
type corpus struct {
	Format, Version, LedgerDigest, SetDigest, PrepareHex, CommitHex, ExitHex string
	Anchor                                                                   anchor
	Registrations                                                            []registration
	Positions                                                                []position
	Cases                                                                    []certificateCase
}
type checkedCandidate struct {
	view *stakeview.UnauthenticatedView
	keys map[[32]byte]verify.VerifiedKey
}

func raw(s string) ([]byte, error) { return hex.DecodeString(s) }
func id(s string) ([32]byte, error) {
	b, err := raw(s)
	if err != nil || len(b) != 32 {
		return [32]byte{}, fmt.Errorf("fixture ID width")
	}
	var out [32]byte
	copy(out[:], b)
	return out, nil
}
func mustID(t *testing.T, s string) [32]byte {
	t.Helper()
	out, err := id(s)
	if err != nil {
		t.Fatal(err)
	}
	return out
}
func load(t *testing.T) corpus {
	t.Helper()
	p := os.Getenv("SUPERFAST_IDENTITY_STAKE_VECTORS")
	if p == "" {
		p = filepath.Join("..", "..", "vectors", "cryptography", "bls", "identity-stake-v0.1.json")
	}
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	var c corpus
	if err := json.Unmarshal(b, &c); err != nil {
		t.Fatal(err)
	}
	if c.Format != "superfast.identity-stake-interop.v1" || c.Version != "0.1.0" || len(c.Registrations) != 4 || len(c.Positions) != 5 || len(c.Cases) != 9 {
		t.Fatal("incomplete fixed corpus")
	}
	return c
}
func clone(c corpus) corpus {
	c.Registrations = append([]registration(nil), c.Registrations...)
	c.Positions = append([]position(nil), c.Positions...)
	return c
}
func (c corpus) candidate() (checkedCandidate, error) {
	// Every conversion is explicit, including all 256 bits of chain ID.
	n, err := id(c.Anchor.NetworkID)
	if err != nil {
		return checkedCandidate{}, err
	}
	ch, err := id(c.Anchor.ChainIDLE)
	if err != nil {
		return checkedCandidate{}, err
	}
	g, err := id(c.Anchor.GenesisHash)
	if err != nil {
		return checkedCandidate{}, err
	}
	r, err := id(c.Anchor.RulesDigest)
	if err != nil {
		return checkedCandidate{}, err
	}
	p, err := id(c.Anchor.ParentHash)
	if err != nil {
		return checkedCandidate{}, err
	}
	h, err := strconv.ParseUint(c.Anchor.Height, 10, 64)
	if err != nil {
		return checkedCandidate{}, err
	}
	network := keyidentity.NetworkContext{NetworkID: n, ChainIDLE: ch, GenesisHash: g}
	v, err := verify.New(verify.DefaultLimits())
	if err != nil {
		return checkedCandidate{}, err
	}
	keys := make(map[[32]byte]verify.VerifiedKey)
	mapping := make([]stakeview.ValidatorKey, 0, len(c.Registrations))
	for _, row := range c.Registrations {
		vid, err := id(row.ValidatorID)
		if err != nil {
			return checkedCandidate{}, err
		}
		if _, exists := keys[vid]; exists {
			return checkedCandidate{}, fmt.Errorf("duplicate declaration")
		}
		wire, err := raw(row.SignedDeclarationHex)
		if err != nil {
			return checkedCandidate{}, err
		}
		decl, err := keyidentity.DecodeSignedDeclaration(wire, keyidentity.DefaultLimits())
		if err != nil {
			return checkedCandidate{}, err
		}
		if err := keyidentity.VerifyDeclarationSignature(decl, network, keyidentity.DefaultLimits()); err != nil {
			return checkedCandidate{}, err
		}
		pk, err := raw(row.PublicKeyHex)
		if err != nil {
			return checkedCandidate{}, err
		}
		if decl.Declaration.ValidatorID != vid || !bytes.Equal(decl.Declaration.BLSPublicKey[:], pk) {
			return checkedCandidate{}, fmt.Errorf("declaration mapping")
		}
		derived, err := keyidentity.BLSKeyID(keyidentity.BLSKey{Version: 1, Network: network, PublicKey: decl.Declaration.BLSPublicKey}, keyidentity.DefaultLimits())
		if err != nil {
			return checkedCandidate{}, err
		}
		kid, err := id(row.KeyID)
		if err != nil || derived != kid {
			return checkedCandidate{}, fmt.Errorf("derived keyID mismatch")
		}
		pop, err := raw(row.PoPHex)
		if err != nil {
			return checkedCandidate{}, err
		}
		key, err := v.VerifyPoP(pk, pop)
		if err != nil {
			return checkedCandidate{}, err
		}
		keys[vid] = key
		mapping = append(mapping, stakeview.ValidatorKey{ValidatorID: vid, KeyID: derived})
	}
	positions := make([]stakeview.Position, 0, len(c.Positions))
	for _, row := range c.Positions {
		pid, err := id(row.PositionID)
		if err != nil {
			return checkedCandidate{}, err
		}
		oid, err := id(row.OwnerID)
		if err != nil {
			return checkedCandidate{}, err
		}
		vid, err := id(row.ValidatorID)
		if err != nil {
			return checkedCandidate{}, err
		}
		amount, ok := new(big.Int).SetString(row.Amount, 10)
		if !ok {
			return checkedCandidate{}, fmt.Errorf("integer amount")
		}
		positions = append(positions, stakeview.Position{ID: pid, OwnerID: oid, ValidatorID: vid, Amount: amount, ConsensusEligible: row.ConsensusEligible, GovernanceEligible: row.GovernanceEligible})
	}
	view, err := stakeview.Build(stakeview.Input{Assumption: stakeview.CallerSuppliedFinalizedEligibility, Anchor: stakeview.Anchor{NetworkID: n, ChainIDLE: ch, GenesisHash: g, Height: h, RulesDigest: r, ParentHash: p}, Positions: positions, ValidatorKeys: mapping}, stakeview.DefaultLimits())
	if err != nil {
		return checkedCandidate{}, err
	}
	return checkedCandidate{view, keys}, nil // UnauthenticatedView is preserved.
}
func (c checkedCandidate) certificate(kind string, wire []byte) error {
	ctx, err := c.view.Context()
	if err != nil {
		return err
	}
	s, err := c.view.QuorumCandidate()
	if err != nil {
		return err
	}
	members, err := c.view.ConsensusMembers()
	if err != nil {
		return err
	}
	v, err := verify.New(verify.DefaultLimits())
	if err != nil {
		return err
	}
	stage := func(message, bitmap []byte, signature [96]byte) error {
		summary, err := quorumbitmap.Tally(s, ctx, bitmap, certwire.DefaultLimits().MaxBitmapWireBytes)
		if err != nil {
			return err
		}
		if !summary.MeetsWeightThreshold {
			return fmt.Errorf("full denominator quorum")
		}
		selected := make([]verify.VerifiedKey, 0, len(members))
		for i, m := range members {
			if bitmap[4+i/8]&(byte(1)<<uint(i%8)) != 0 {
				key, exists := c.keys[m.ID]
				if !exists {
					return fmt.Errorf("missing PoP")
				}
				selected = append(selected, key)
			}
		}
		return v.FastAggregateVerify(selected, message, signature[:])
	}
	first := func(q certwire.UnverifiedQC1) error {
		msg, err := contextwire.EncodePrepare(q.Prepare)
		if err != nil {
			return err
		}
		return stage(msg, q.BitmapWire, q.AggregateSignature)
	}
	switch kind {
	case "qc1":
		q, err := certwire.DecodeQC1(wire, s, ctx, certwire.DefaultLimits())
		if err != nil {
			return err
		}
		return first(q)
	case "qc2":
		q, err := certwire.DecodeQC2(wire, s, ctx, certwire.DefaultLimits())
		if err != nil {
			return err
		}
		if err = first(q.QC1); err != nil {
			return err
		}
		msg, err := contextwire.EncodeCommit(q.Commit)
		if err != nil {
			return err
		}
		return stage(msg, q.BitmapWire, q.AggregateSignature)
	case "tc":
		q, err := certwire.DecodeTC(wire, s, ctx, certwire.DefaultLimits())
		if err != nil {
			return err
		}
		msg, err := contextwire.EncodeExit(q.Exit)
		if err != nil {
			return err
		}
		return stage(msg, q.BitmapWire, q.AggregateSignature)
	default:
		return fmt.Errorf("unknown certificate kind")
	}
}
func baselineCertificate(t *testing.T, c corpus, candidate checkedCandidate) error {
	t.Helper()
	wire, err := raw(c.Cases[1].Hex)
	if err != nil {
		t.Fatal(err)
	}
	return candidate.certificate(c.Cases[1].Kind, wire)
}

func TestFixedIndependentComposition(t *testing.T) {
	c := load(t)
	for _, reversed := range []bool{false, true} {
		input := clone(c)
		if reversed {
			for i, j := 0, len(input.Registrations)-1; i < j; i, j = i+1, j-1 {
				input.Registrations[i], input.Registrations[j] = input.Registrations[j], input.Registrations[i]
			}
			for i, j := 0, len(input.Positions)-1; i < j; i, j = i+1, j-1 {
				input.Positions[i], input.Positions[j] = input.Positions[j], input.Positions[i]
			}
		}
		candidate, err := input.candidate()
		if err != nil {
			t.Fatal(err)
		}
		commitments, err := candidate.view.Commitments()
		if err != nil {
			t.Fatal(err)
		}
		if commitments.LedgerDigest != mustID(t, c.LedgerDigest) || commitments.SetDigest != mustID(t, c.SetDigest) {
			t.Fatal("independent commitments mismatch")
		}
		totals, err := candidate.view.Totals()
		if err != nil {
			t.Fatal(err)
		}
		if totals.Ledger.String() != "125" || totals.Consensus.String() != "100" || totals.Governance.String() != "125" {
			t.Fatal("independent eligibility denominator")
		}
		for _, row := range c.Cases {
			t.Run(fmt.Sprintf("%s/reversed-%t", row.ID, reversed), func(t *testing.T) {
				wire, err := raw(row.Hex)
				if err != nil {
					t.Fatal(err)
				}
				err = candidate.certificate(row.Kind, wire)
				if (err == nil) != row.ChecksPassed {
					t.Fatalf("checks passed=%t: %v", row.ChecksPassed, err)
				}
			})
		}
	}
}

func TestDeclarationAndPoPBinding(t *testing.T) {
	c := load(t)
	for name, mutate := range map[string]func(*corpus){
		"key-id": func(c *corpus) { c.Registrations[0].KeyID = "aa" + c.Registrations[0].KeyID[2:] },
		"nonce-signature": func(c *corpus) {
			b, _ := raw(c.Registrations[0].SignedDeclarationHex)
			b[221] ^= 1
			c.Registrations[0].SignedDeclarationHex = hex.EncodeToString(b)
		},
		"validator-id": func(c *corpus) { c.Registrations[0].ValidatorID = "aa" + c.Registrations[0].ValidatorID[2:] },
		"wrong-pop":    func(c *corpus) { c.Registrations[0].PoPHex = c.Registrations[1].PoPHex },
		"missing-pop":  func(c *corpus) { c.Registrations[0].PoPHex = "" },
		"wrong-pub":    func(c *corpus) { c.Registrations[0].PublicKeyHex = c.Registrations[1].PublicKeyHex },
		"chain-high-bit": func(c *corpus) {
			b, _ := raw(c.Anchor.ChainIDLE)
			b[31] ^= 128
			c.Anchor.ChainIDLE = hex.EncodeToString(b)
		},
		"network":                func(c *corpus) { c.Anchor.NetworkID = "99" + c.Anchor.NetworkID[2:] },
		"genesis":                func(c *corpus) { c.Anchor.GenesisHash = "99" + c.Anchor.GenesisHash[2:] },
		"missing-registration":   func(c *corpus) { c.Registrations = c.Registrations[:3] },
		"duplicate-registration": func(c *corpus) { c.Registrations = append(c.Registrations, c.Registrations[0]) },
	} {
		t.Run(name, func(t *testing.T) {
			input := clone(c)
			mutate(&input)
			if _, err := input.candidate(); err == nil {
				t.Fatal("accepted changed binding")
			}
		})
	}
}

func TestUniqueRightsAndContextInvalidation(t *testing.T) {
	c := load(t)
	for name, mutate := range map[string]func(*corpus){
		"amount":                func(c *corpus) { c.Positions[0].Amount = "41" },
		"governance-only-owner": func(c *corpus) { c.Positions[4].OwnerID = "aa" + c.Positions[4].OwnerID[2:] },
		"parent":                func(c *corpus) { c.Anchor.ParentHash = "aa" + c.Anchor.ParentHash[2:] },
		"rules":                 func(c *corpus) { c.Anchor.RulesDigest = "aa" + c.Anchor.RulesDigest[2:] },
		"height":                func(c *corpus) { c.Anchor.Height = "78" },
	} {
		t.Run(name, func(t *testing.T) {
			input := clone(c)
			mutate(&input)
			candidate, err := input.candidate()
			if err != nil {
				t.Fatal(err)
			}
			if err = baselineCertificate(t, c, candidate); err == nil {
				t.Fatal("old certificate accepted in changed context")
			}
		})
	}
	t.Run("duplicate-principal-different-owner-and-validator", func(t *testing.T) {
		input := clone(c)
		p := input.Positions[0]
		p.OwnerID = input.Positions[1].OwnerID
		p.ValidatorID = input.Positions[1].ValidatorID
		input.Positions = append(input.Positions, p)
		if _, err := input.candidate(); err == nil {
			t.Fatal("double-counted principal")
		}
	})
}
