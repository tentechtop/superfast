package vmprogram

import (
	"crypto/ed25519"
	"crypto/sha256"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"

	"superfast-node/codec/borsh"
	"superfast-node/structure"
	ovm "superfast-node/vm"
)

// RWA uses a separate immutable template and instruction range. It deliberately
// does not reuse unrestricted fungible-token/NFT operations: every holder and
// every transfer remains subject to the on-chain compliance registry.
const (
	RWAInitialize AssetInstructionType = 300 + iota
	RWASetInvestor
	RWAIssue
	RWATransfer
	RWABurn
	RWAPause
	RWAFreezeInvestor
	RWACreateProposal
	RWAVote
	RWAFinalizeProposal
	RWACreateDividend
	RWAClaimDividend
	RWACloseDividend
	RWAProposeAuthority
	RWAAcceptAuthority
	RWAForceTransfer
)

const (
	RWAAssetShare uint8 = iota + 1
	RWAAssetNFT
)

const (
	RWAMintKind uint8 = 48 + iota
	RWAHoldingKind
	RWAProposalKind
	RWAVoteKind
	RWADividendKind
	RWADividendClaimKind
)

const (
	RWAVoteYes uint8 = iota + 1
	RWAVoteNo
	RWAVoteAbstain
)

type RWAMint struct {
	AssetType        uint8
	Decimals         uint8
	Creator          structure.PublicKey
	Authority        structure.PublicKey
	PendingAuthority structure.PublicKey
	Supply           uint64
	MaxSupply        uint64
	Paused           bool
	Name             string
	Symbol           string
	DocumentHash     string
	ActiveProposal   structure.PublicKey
	ProposalEndSlot  uint64
	ActiveDividend   structure.PublicKey
	DividendEndSlot  uint64
}

type RWAHolding struct {
	Mint         structure.PublicKey
	Owner        structure.PublicKey
	Amount       uint64
	Approved     bool
	Frozen       bool
	IdentityHash string
}

type RWAProposal struct {
	Mint           structure.PublicKey
	Creator        structure.PublicKey
	CreatedSlot    uint64
	EndSlot        uint64
	SnapshotSupply uint64
	Yes            uint64
	No             uint64
	Abstain        uint64
	QuorumPercent  uint8
	Finalized      bool
	Passed         bool
	Title          string
	DocumentHash   string
}

type RWAVoteReceipt struct {
	Proposal structure.PublicKey
	Voter    structure.PublicKey
	Weight   uint64
	Choice   uint8
}

type RWADividend struct {
	Mint           structure.PublicKey
	Creator        structure.PublicKey
	CreatedSlot    uint64
	EndSlot        uint64
	SnapshotSupply uint64
	Total          uint64
	Claimed        uint64
	Closed         bool
	DocumentHash   string
}

type RWADividendClaim struct {
	Dividend structure.PublicKey
	Owner    structure.PublicKey
	Amount   uint64
}

func RWAProgramData() ([]byte, error) {
	tag, err := ovm.BuildRegisterInstruction(ovm.RegOpMovImm, 9, 0, 0, 0x52574131)
	if err != nil {
		return nil, err
	}
	call, err := ovm.BuildRegisterInstruction(ovm.RegOpSyscall, 0, 0, 0, uint64(ovm.SyscallAssetExecute))
	if err != nil {
		return nil, err
	}
	code, err := ovm.BuildRegisterProgramCode(tag, call)
	if err != nil {
		return nil, err
	}
	return ovm.EncodeGovernedRegisterBytecode(code, nil, ovm.ProgramManifest{
		ComputeUnitLimit: ovm.DefaultComputeUnitLimit,
		RequiredSyscalls: []ovm.SyscallID{ovm.SyscallAssetExecute},
	})
}

func IsRWAProgram(data []byte) bool {
	expected, err := RWAProgramData()
	return err == nil && ovm.BytecodeProgramsEqual(expected, data)
}

func rwaAddress(domain string, parts ...string) structure.PublicKey {
	seed := sha256.Sum256([]byte(domain + "|" + strings.Join(parts, "|")))
	private := ed25519.NewKeyFromSeed(seed[:])
	var key structure.PublicKey
	copy(key[:], private[32:])
	return key
}

func RWAMintAddress(program, creator structure.PublicKey, symbol string) structure.PublicKey {
	return rwaAddress("nulla.rwa.mint.v1", program.String(), creator.String(), symbol)
}

func RWAHoldingAddress(program, mint, owner structure.PublicKey) structure.PublicKey {
	return rwaAddress("nulla.rwa.holding.v1", program.String(), mint.String(), owner.String())
}

func RWAProposalAddress(program, mint structure.PublicKey, documentHash string) structure.PublicKey {
	return rwaAddress("nulla.rwa.proposal.v1", program.String(), mint.String(), documentHash)
}

func RWAVoteAddress(program, proposal, voter structure.PublicKey) structure.PublicKey {
	return rwaAddress("nulla.rwa.vote.v1", program.String(), proposal.String(), voter.String())
}

func RWADividendAddress(program, mint structure.PublicKey, documentHash string) structure.PublicKey {
	return rwaAddress("nulla.rwa.dividend.v1", program.String(), mint.String(), documentHash)
}

func RWADividendClaimAddress(program, dividend, owner structure.PublicKey) structure.PublicKey {
	return rwaAddress("nulla.rwa.dividend-claim.v1", program.String(), dividend.String(), owner.String())
}

func parseRWAAssetDescriptor(value string) (uint8, string, error) {
	kind, hash, ok := strings.Cut(value, ":")
	if !ok || !stableReference(hash) {
		return 0, "", fmt.Errorf("rwa: descriptor must be share:<sha256> or nft:<sha256>")
	}
	switch kind {
	case "share":
		return RWAAssetShare, hash, nil
	case "nft":
		return RWAAssetNFT, hash, nil
	default:
		return 0, "", fmt.Errorf("rwa: unsupported asset type")
	}
}

func validateRWAInstruction(i AssetInstruction) error {
	clearMetadata := func() bool { return i.Decimals == 0 && i.Name == "" && i.Symbol == "" && i.URI == "" }
	switch i.Type {
	case RWAInitialize:
		kind, _, err := parseRWAAssetDescriptor(i.URI)
		if err != nil || i.Amount == 0 || i.Decimals != 0 || !utf8.ValidString(i.Name) || strings.TrimSpace(i.Name) == "" || !stableSymbolPattern.MatchString(i.Symbol) {
			return fmt.Errorf("rwa: invalid name, symbol, supply, decimals or document descriptor")
		}
		if kind == RWAAssetNFT && i.Amount != 1 {
			return fmt.Errorf("rwa: nft max supply must be one")
		}
	case RWASetInvestor:
		if i.Amount > 1 || i.Decimals != 0 || i.Name != "" || i.Symbol != "" || !stableReference(i.URI) {
			return fmt.Errorf("rwa: investor status and identity commitment required")
		}
	case RWAIssue, RWATransfer, RWABurn:
		if i.Amount == 0 || !clearMetadata() {
			return fmt.Errorf("rwa: positive amount required")
		}
	case RWAPause, RWAFreezeInvestor:
		if i.Amount > 1 || i.Decimals != 0 || i.Name != "" || i.Symbol != "" || i.URI != "" {
			return fmt.Errorf("rwa: flag must be zero or one")
		}
	case RWACreateProposal:
		if i.Amount == 0 || i.Decimals == 0 || i.Decimals > 100 || !utf8.ValidString(i.Name) || strings.TrimSpace(i.Name) == "" || i.Symbol != "" || !stableReference(i.URI) {
			return fmt.Errorf("rwa: proposal requires end slot, quorum, title and document hash")
		}
	case RWAVote:
		if (i.Amount < uint64(RWAVoteYes) || i.Amount > uint64(RWAVoteAbstain)) || !clearMetadata() {
			return fmt.Errorf("rwa: vote choice must be yes, no or abstain")
		}
	case RWACreateDividend:
		deadline, err := strconv.ParseUint(i.Name, 10, 64)
		if i.Amount == 0 || err != nil || deadline == 0 || i.Decimals != 0 || i.Symbol != "" || !stableReference(i.URI) {
			return fmt.Errorf("rwa: dividend requires amount, end slot and document hash")
		}
	case RWAForceTransfer:
		if i.Amount == 0 || i.Decimals != 0 || i.Name != "" || i.Symbol != "" || !stableReference(i.URI) {
			return fmt.Errorf("rwa: forced transfer requires amount and legal-basis hash")
		}
	case RWAFinalizeProposal, RWAClaimDividend, RWACloseDividend, RWAProposeAuthority, RWAAcceptAuthority:
		if i.Amount != 0 || !clearMetadata() {
			return fmt.Errorf("rwa: unexpected operation data")
		}
	default:
		return fmt.Errorf("rwa: unsupported instruction")
	}
	return nil
}

func (s RWAMint) Validate() error {
	if (s.AssetType != RWAAssetShare && s.AssetType != RWAAssetNFT) || s.Decimals != 0 || s.Creator.IsZero() || s.Authority.IsZero() || s.MaxSupply == 0 || s.Supply > s.MaxSupply || !utf8.ValidString(s.Name) || strings.TrimSpace(s.Name) == "" || !stableSymbolPattern.MatchString(s.Symbol) || !stableReference(s.DocumentHash) {
		return fmt.Errorf("rwa: invalid mint")
	}
	if s.AssetType == RWAAssetNFT && s.MaxSupply != 1 {
		return fmt.Errorf("rwa: invalid nft supply")
	}
	if s.ActiveProposal.IsZero() != (s.ProposalEndSlot == 0) || s.ActiveDividend.IsZero() != (s.DividendEndSlot == 0) || (!s.ActiveProposal.IsZero() && !s.ActiveDividend.IsZero()) {
		return fmt.Errorf("rwa: invalid active corporate action")
	}
	return nil
}

func (s RWAHolding) Validate() error {
	if s.Mint.IsZero() || s.Owner.IsZero() || !stableReference(s.IdentityHash) {
		return fmt.Errorf("rwa: invalid holding")
	}
	return nil
}

func (s RWAProposal) Validate() error {
	if s.Mint.IsZero() || s.Creator.IsZero() || s.EndSlot <= s.CreatedSlot || s.SnapshotSupply == 0 || s.QuorumPercent == 0 || s.QuorumPercent > 100 || !utf8.ValidString(s.Title) || strings.TrimSpace(s.Title) == "" || !stableReference(s.DocumentHash) {
		return fmt.Errorf("rwa: invalid proposal")
	}
	if s.Yes > s.SnapshotSupply || s.No > s.SnapshotSupply-s.Yes || s.Abstain > s.SnapshotSupply-s.Yes-s.No || (!s.Finalized && s.Passed) {
		return fmt.Errorf("rwa: invalid proposal tally")
	}
	return nil
}

func (s RWAVoteReceipt) Validate() error {
	if s.Proposal.IsZero() || s.Voter.IsZero() || s.Weight == 0 || s.Choice < RWAVoteYes || s.Choice > RWAVoteAbstain {
		return fmt.Errorf("rwa: invalid vote receipt")
	}
	return nil
}

func (s RWADividend) Validate() error {
	if s.Mint.IsZero() || s.Creator.IsZero() || s.EndSlot <= s.CreatedSlot || s.SnapshotSupply == 0 || s.Total == 0 || s.Claimed > s.Total || !stableReference(s.DocumentHash) {
		return fmt.Errorf("rwa: invalid dividend")
	}
	return nil
}

func (s RWADividendClaim) Validate() error {
	if s.Dividend.IsZero() || s.Owner.IsZero() {
		return fmt.Errorf("rwa: invalid dividend claim")
	}
	return nil
}

func rwaWriter(kind uint8) *borsh.Writer {
	w := borsh.NewWriter(MaxAssetStateBytes)
	w.WriteUint8(kind)
	w.WriteUint16(1)
	return w
}

func writeRWABool(w *borsh.Writer, value bool) {
	if value {
		w.WriteUint8(1)
	} else {
		w.WriteUint8(0)
	}
}

func (s RWAMint) MarshalBinary() ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	w := rwaWriter(RWAMintKind)
	w.WriteUint8(s.AssetType)
	w.WriteUint8(s.Decimals)
	for _, key := range []structure.PublicKey{s.Creator, s.Authority, s.PendingAuthority} {
		w.WriteFixedBytes(key[:])
	}
	w.WriteUint64(s.Supply)
	w.WriteUint64(s.MaxSupply)
	writeRWABool(w, s.Paused)
	for _, value := range []string{s.Name, s.Symbol, s.DocumentHash} {
		if err := w.WriteString(value); err != nil {
			return nil, err
		}
	}
	w.WriteFixedBytes(s.ActiveProposal[:])
	w.WriteUint64(s.ProposalEndSlot)
	w.WriteFixedBytes(s.ActiveDividend[:])
	w.WriteUint64(s.DividendEndSlot)
	return w.Bytes(), nil
}

func (s RWAHolding) MarshalBinary() ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	w := rwaWriter(RWAHoldingKind)
	w.WriteFixedBytes(s.Mint[:])
	w.WriteFixedBytes(s.Owner[:])
	w.WriteUint64(s.Amount)
	writeRWABool(w, s.Approved)
	writeRWABool(w, s.Frozen)
	if err := w.WriteString(s.IdentityHash); err != nil {
		return nil, err
	}
	return w.Bytes(), nil
}

func (s RWAProposal) MarshalBinary() ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	w := rwaWriter(RWAProposalKind)
	w.WriteFixedBytes(s.Mint[:])
	w.WriteFixedBytes(s.Creator[:])
	for _, value := range []uint64{s.CreatedSlot, s.EndSlot, s.SnapshotSupply, s.Yes, s.No, s.Abstain} {
		w.WriteUint64(value)
	}
	w.WriteUint8(s.QuorumPercent)
	writeRWABool(w, s.Finalized)
	writeRWABool(w, s.Passed)
	if err := w.WriteString(s.Title); err != nil {
		return nil, err
	}
	if err := w.WriteString(s.DocumentHash); err != nil {
		return nil, err
	}
	return w.Bytes(), nil
}

func (s RWAVoteReceipt) MarshalBinary() ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	w := rwaWriter(RWAVoteKind)
	w.WriteFixedBytes(s.Proposal[:])
	w.WriteFixedBytes(s.Voter[:])
	w.WriteUint64(s.Weight)
	w.WriteUint8(s.Choice)
	return w.Bytes(), nil
}

func (s RWADividend) MarshalBinary() ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	w := rwaWriter(RWADividendKind)
	w.WriteFixedBytes(s.Mint[:])
	w.WriteFixedBytes(s.Creator[:])
	for _, value := range []uint64{s.CreatedSlot, s.EndSlot, s.SnapshotSupply, s.Total, s.Claimed} {
		w.WriteUint64(value)
	}
	writeRWABool(w, s.Closed)
	if err := w.WriteString(s.DocumentHash); err != nil {
		return nil, err
	}
	return w.Bytes(), nil
}

func (s RWADividendClaim) MarshalBinary() ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	w := rwaWriter(RWADividendClaimKind)
	w.WriteFixedBytes(s.Dividend[:])
	w.WriteFixedBytes(s.Owner[:])
	w.WriteUint64(s.Amount)
	return w.Bytes(), nil
}

type rwaReader struct {
	r   *borsh.Reader
	err error
}

func newRWAReader(data []byte, kind uint8) *rwaReader {
	r := &rwaReader{r: borsh.NewReader(data, MaxAssetStateBytes)}
	actual := r.u8()
	version := r.u16()
	if actual != kind || version != 1 {
		r.check(fmt.Errorf("rwa: unexpected state kind/version"))
	}
	return r
}

func (r *rwaReader) check(err error) {
	if r.err == nil {
		r.err = err
	}
}
func (r *rwaReader) u8() uint8   { value, err := r.r.ReadUint8(); r.check(err); return value }
func (r *rwaReader) u16() uint16 { value, err := r.r.ReadUint16(); r.check(err); return value }
func (r *rwaReader) u64() uint64 { value, err := r.r.ReadUint64(); r.check(err); return value }
func (r *rwaReader) str() string { value, err := r.r.ReadString(); r.check(err); return value }
func (r *rwaReader) key() structure.PublicKey {
	value, err := readAssetPublicKey(r.r, "rwa key")
	r.check(err)
	return value
}
func (r *rwaReader) boolean() bool {
	value := r.u8()
	if value > 1 {
		r.check(fmt.Errorf("rwa: invalid boolean"))
	}
	return value == 1
}
func (r *rwaReader) done() error { r.check(r.r.EnsureEOF()); return r.err }

func UnmarshalRWAMint(data []byte) (RWAMint, error) {
	r := newRWAReader(data, RWAMintKind)
	s := RWAMint{AssetType: r.u8(), Decimals: r.u8(), Creator: r.key(), Authority: r.key(), PendingAuthority: r.key(), Supply: r.u64(), MaxSupply: r.u64(), Paused: r.boolean(), Name: r.str(), Symbol: r.str(), DocumentHash: r.str(), ActiveProposal: r.key(), ProposalEndSlot: r.u64(), ActiveDividend: r.key(), DividendEndSlot: r.u64()}
	if err := r.done(); err != nil {
		return s, err
	}
	return s, s.Validate()
}

func UnmarshalRWAHolding(data []byte) (RWAHolding, error) {
	r := newRWAReader(data, RWAHoldingKind)
	s := RWAHolding{Mint: r.key(), Owner: r.key(), Amount: r.u64(), Approved: r.boolean(), Frozen: r.boolean(), IdentityHash: r.str()}
	if err := r.done(); err != nil {
		return s, err
	}
	return s, s.Validate()
}

func UnmarshalRWAProposal(data []byte) (RWAProposal, error) {
	r := newRWAReader(data, RWAProposalKind)
	s := RWAProposal{Mint: r.key(), Creator: r.key(), CreatedSlot: r.u64(), EndSlot: r.u64(), SnapshotSupply: r.u64(), Yes: r.u64(), No: r.u64(), Abstain: r.u64(), QuorumPercent: r.u8(), Finalized: r.boolean(), Passed: r.boolean(), Title: r.str(), DocumentHash: r.str()}
	if err := r.done(); err != nil {
		return s, err
	}
	return s, s.Validate()
}

func UnmarshalRWAVoteReceipt(data []byte) (RWAVoteReceipt, error) {
	r := newRWAReader(data, RWAVoteKind)
	s := RWAVoteReceipt{Proposal: r.key(), Voter: r.key(), Weight: r.u64(), Choice: r.u8()}
	if err := r.done(); err != nil {
		return s, err
	}
	return s, s.Validate()
}

func UnmarshalRWADividend(data []byte) (RWADividend, error) {
	r := newRWAReader(data, RWADividendKind)
	s := RWADividend{Mint: r.key(), Creator: r.key(), CreatedSlot: r.u64(), EndSlot: r.u64(), SnapshotSupply: r.u64(), Total: r.u64(), Claimed: r.u64(), Closed: r.boolean(), DocumentHash: r.str()}
	if err := r.done(); err != nil {
		return s, err
	}
	return s, s.Validate()
}

func UnmarshalRWADividendClaim(data []byte) (RWADividendClaim, error) {
	r := newRWAReader(data, RWADividendClaimKind)
	s := RWADividendClaim{Dividend: r.key(), Owner: r.key(), Amount: r.u64()}
	if err := r.done(); err != nil {
		return s, err
	}
	return s, s.Validate()
}
