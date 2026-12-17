package vmprogram

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode/utf8"

	"superfast-node/codec/borsh"
	"superfast-node/structure"
	ovm "superfast-node/vm"
)

// Stablecoin instructions use the existing binary envelope, with a separate,
// immutable program template and account kinds. Legacy asset state is unchanged.
const (
	StableInitialize AssetInstructionType = 100 + iota
	StableOpenAccount
	StableIssue
	StableTransfer
	StableRequestRedemption
	StableSettleRedemption
	StableCancelRedemption
	StableClaimRedemption
	StablePause
	StableProposeAuthority
	StableAcceptAuthority
	StableSetLimit
	StableBurn
	StableRefundRedemption
)

const (
	StableMintKind        = 16
	StableBalanceKind     = 17
	StableOrderKind       = 18
	StableOrderIssue      = 1
	StableOrderRedemption = 2
	StableOrderPending    = 1
	StableOrderProcessing = 2
	StableOrderSettled    = 3
	StableOrderCancelled  = 4
)

var stableSymbolPattern = regexp.MustCompile(`^[A-Z][A-Z0-9]{1,11}$`)
var stableCurrencyPattern = regexp.MustCompile(`^[A-Z]{3}$`)

type StablecoinMint struct {
	Decimals          uint8
	Creator           structure.PublicKey
	Authority         structure.PublicKey
	PendingAuthority  structure.PublicKey
	Supply            uint64
	Reserve           uint64 // Issuer-declared backing, not an independently verified bank balance.
	PendingRedemption uint64
	Limit             uint64
	Paused            bool
	Name              string
	Symbol            string
	Currency          string
}

type StablecoinBalance struct {
	Mint   structure.PublicKey
	Owner  structure.PublicKey
	Amount uint64
}

type StablecoinOrder struct {
	Mint      structure.PublicKey
	Owner     structure.PublicKey
	Kind      uint8
	Status    uint8
	Amount    uint64
	Reference string // SHA-256 of an off-chain reference; no bank details on chain.
	Receipt   string
}

func StablecoinProgramData() ([]byte, error) {
	tag, err := ovm.BuildRegisterInstruction(ovm.RegOpMovImm, 9, 0, 0, 0x53544231)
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

func IsStablecoinProgram(data []byte) bool {
	expected, err := StablecoinProgramData()
	return err == nil && ovm.BytecodeProgramsEqual(expected, data)
}

// Publicly derivable keys authorize only account allocation. Ownership checks,
// canonical address binding and actual wallet signatures authorize state writes.
func StablecoinAddress(domain string, parts ...string) structure.PublicKey {
	seed := sha256.Sum256([]byte(domain + "|" + strings.Join(parts, "|")))
	private := ed25519.NewKeyFromSeed(seed[:])
	var key structure.PublicKey
	copy(key[:], private[32:])
	return key
}

func StablecoinMintAddress(program, creator structure.PublicKey, symbol string) structure.PublicKey {
	return StablecoinAddress("nulla.stable.mint.v1", program.String(), creator.String(), symbol)
}

func StablecoinBalanceAddress(program, mint, owner structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.stable.balance.v1", program.String(), mint.String(), owner.String())
}

func StablecoinOrderAddress(program, mint structure.PublicKey, kind uint8, owner structure.PublicKey, reference string) structure.PublicKey {
	if kind == StableOrderIssue {
		return StablecoinAddress("nulla.stable.issue.v1", program.String(), mint.String(), reference)
	}
	return StablecoinAddress("nulla.stable.redeem.v1", program.String(), mint.String(), owner.String(), reference)
}

func validateStablecoinInstruction(i AssetInstruction) error {
	if i.Type < StableInitialize || i.Type > StableRefundRedemption {
		return fmt.Errorf("stablecoin: unsupported instruction")
	}
	if i.Type == StableInitialize {
		if i.Amount == 0 || i.Decimals > 9 || !utf8.ValidString(i.Name) || strings.TrimSpace(i.Name) == "" || !stableSymbolPattern.MatchString(i.Symbol) || !stableCurrencyPattern.MatchString(i.URI) {
			return fmt.Errorf("stablecoin: invalid name, symbol, currency, decimals or issuance limit")
		}
		return nil
	}
	if i.Decimals != 0 || i.Name != "" || i.Symbol != "" {
		return fmt.Errorf("stablecoin: unexpected metadata")
	}
	switch i.Type {
	case StableOpenAccount:
		owner, err := structure.PublicKeyFromBase58(i.URI)
		if i.Amount != 0 || err != nil || owner.IsZero() {
			return fmt.Errorf("stablecoin: account owner public key required")
		}
	case StableIssue, StableRequestRedemption:
		if i.Amount == 0 || !stableReference(i.URI) {
			return fmt.Errorf("stablecoin: positive amount and 32-byte reference hash required")
		}
	case StableSettleRedemption, StableRefundRedemption:
		if i.Amount != 0 || !stableReference(i.URI) {
			return fmt.Errorf("stablecoin: payout receipt hash required")
		}
	case StableTransfer, StableSetLimit, StableBurn:
		if i.Amount == 0 || i.URI != "" {
			return fmt.Errorf("stablecoin: positive amount required")
		}
	case StablePause:
		if i.Amount > 1 || i.URI != "" {
			return fmt.Errorf("stablecoin: pause must be 0 or 1")
		}
	default:
		if i.Amount != 0 || i.URI != "" {
			return fmt.Errorf("stablecoin: unexpected amount or reference")
		}
	}
	return nil
}

func stableReference(s string) bool {
	decoded, err := hex.DecodeString(s)
	return err == nil && len(decoded) == 32 && strings.ToLower(s) == s && s != strings.Repeat("0", 64)
}

func (s StablecoinMint) Validate() error {
	if s.Creator.IsZero() || s.Authority.IsZero() || s.Decimals > 9 || s.Limit == 0 || len(s.Name) > maxAssetNameBytes || !utf8.ValidString(s.Name) || strings.TrimSpace(s.Name) == "" || !stableSymbolPattern.MatchString(s.Symbol) || !stableCurrencyPattern.MatchString(s.Currency) {
		return fmt.Errorf("stablecoin: invalid mint metadata")
	}
	if s.Supply > math.MaxUint64-s.PendingRedemption || s.Supply+s.PendingRedemption > s.Reserve || s.Supply+s.PendingRedemption > s.Limit {
		return fmt.Errorf("stablecoin: backing or issuance limit invariant violated")
	}
	return nil
}

func stableWriter(kind uint8) *borsh.Writer {
	w := borsh.NewWriter(MaxAssetStateBytes)
	w.WriteUint8(kind)
	w.WriteUint16(1)
	return w
}

func (s StablecoinMint) MarshalBinary() ([]byte, error) {
	if err := s.Validate(); err != nil {
		return nil, err
	}
	w := stableWriter(StableMintKind)
	w.WriteUint8(s.Decimals)
	for _, key := range []structure.PublicKey{s.Creator, s.Authority, s.PendingAuthority} {
		w.WriteFixedBytes(key[:])
	}
	for _, n := range []uint64{s.Supply, s.Reserve, s.PendingRedemption, s.Limit} {
		w.WriteUint64(n)
	}
	if s.Paused {
		w.WriteUint8(1)
	} else {
		w.WriteUint8(0)
	}
	for _, value := range []string{s.Name, s.Symbol, s.Currency} {
		if err := w.WriteString(value); err != nil {
			return nil, err
		}
	}
	return w.Bytes(), nil
}

// A small checked reader keeps all codecs strict, bounded and trailing-byte safe.
type stableReader struct {
	r   *borsh.Reader
	err error
}

func newStableReader(data []byte, kind uint8) *stableReader {
	r := &stableReader{r: borsh.NewReader(data, MaxAssetStateBytes)}
	k := r.u8()
	v, e := r.r.ReadUint16()
	r.check(e)
	if k != kind || v != 1 {
		r.check(fmt.Errorf("stablecoin: unexpected state kind/version"))
	}
	return r
}
func (r *stableReader) check(e error) {
	if r.err == nil {
		r.err = e
	}
}
func (r *stableReader) u8() uint8   { v, e := r.r.ReadUint8(); r.check(e); return v }
func (r *stableReader) u64() uint64 { v, e := r.r.ReadUint64(); r.check(e); return v }
func (r *stableReader) str() string { v, e := r.r.ReadString(); r.check(e); return v }
func (r *stableReader) key() structure.PublicKey {
	v, e := readAssetPublicKey(r.r, "stablecoin key")
	r.check(e)
	return v
}
func (r *stableReader) done() error { r.check(r.r.EnsureEOF()); return r.err }

func UnmarshalStablecoinMint(data []byte) (StablecoinMint, error) {
	r := newStableReader(data, StableMintKind)
	s := StablecoinMint{Decimals: r.u8(), Creator: r.key(), Authority: r.key(), PendingAuthority: r.key(), Supply: r.u64(), Reserve: r.u64(), PendingRedemption: r.u64(), Limit: r.u64()}
	paused := r.u8()
	s.Paused = paused == 1
	s.Name, s.Symbol, s.Currency = r.str(), r.str(), r.str()
	if err := r.done(); err != nil {
		return s, err
	}
	if paused > 1 {
		return s, fmt.Errorf("stablecoin: invalid paused flag")
	}
	return s, s.Validate()
}

func (s StablecoinBalance) MarshalBinary() ([]byte, error) {
	if s.Mint.IsZero() || s.Owner.IsZero() {
		return nil, fmt.Errorf("stablecoin: empty balance binding")
	}
	w := stableWriter(StableBalanceKind)
	w.WriteFixedBytes(s.Mint[:])
	w.WriteFixedBytes(s.Owner[:])
	w.WriteUint64(s.Amount)
	return w.Bytes(), nil
}
func UnmarshalStablecoinBalance(data []byte) (StablecoinBalance, error) {
	r := newStableReader(data, StableBalanceKind)
	s := StablecoinBalance{Mint: r.key(), Owner: r.key(), Amount: r.u64()}
	if e := r.done(); e != nil {
		return s, e
	}
	_, e := s.MarshalBinary()
	return s, e
}
func (s StablecoinOrder) MarshalBinary() ([]byte, error) {
	if s.Mint.IsZero() || s.Owner.IsZero() || s.Amount == 0 || !stableReference(s.Reference) || (s.Kind != StableOrderIssue && s.Kind != StableOrderRedemption) || s.Status < 1 || s.Status > 4 {
		return nil, fmt.Errorf("stablecoin: invalid order")
	}
	if s.Kind == StableOrderIssue && s.Status != StableOrderSettled {
		return nil, fmt.Errorf("stablecoin: invalid issuance status")
	}
	if s.Kind == StableOrderRedemption && s.Status == StableOrderSettled && !stableReference(s.Receipt) {
		return nil, fmt.Errorf("stablecoin: missing payout receipt")
	}
	w := stableWriter(StableOrderKind)
	w.WriteFixedBytes(s.Mint[:])
	w.WriteFixedBytes(s.Owner[:])
	w.WriteUint8(s.Kind)
	w.WriteUint8(s.Status)
	w.WriteUint64(s.Amount)
	if e := w.WriteString(s.Reference); e != nil {
		return nil, e
	}
	if e := w.WriteString(s.Receipt); e != nil {
		return nil, e
	}
	return w.Bytes(), nil
}
func UnmarshalStablecoinOrder(data []byte) (StablecoinOrder, error) {
	r := newStableReader(data, StableOrderKind)
	s := StablecoinOrder{Mint: r.key(), Owner: r.key(), Kind: r.u8(), Status: r.u8(), Amount: r.u64(), Reference: r.str(), Receipt: r.str()}
	if e := r.done(); e != nil {
		return s, e
	}
	_, e := s.MarshalBinary()
	return s, e
}
