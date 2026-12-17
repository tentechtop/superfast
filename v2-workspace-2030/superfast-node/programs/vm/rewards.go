package vmprogram

import (
	"crypto/ed25519"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"

	"superfast-node/structure"
	ovm "superfast-node/vm"
)

const (
	RewardInitialize AssetInstructionType = 400 + iota
	RewardClaim
	RewardConfigKind  = 64
	RewardReceiptKind = 65
)

// UTC dates and content completion are attested by the configured oracle. Consensus
// has a slot clock, not a UTC clock. Slots bound voucher lifetime; receipts enforce
// one claim per wallet, attested UTC day and action. No oracle key can mint directly.
type RewardConfig struct {
	Issuer, Oracle, Mint                         structure.PublicKey
	Cap, SignInReward, VideoReward, TotalClaimed uint64
}
type RewardReceipt struct {
	Config, Owner structure.PublicKey
	Day           uint64
	Flags         uint8
}

func RewardProgramData() ([]byte, error) {
	tag, err := ovm.BuildRegisterInstruction(ovm.RegOpMovImm, 9, 0, 0, 0x52574431)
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
	return ovm.EncodeGovernedRegisterBytecode(code, nil, ovm.ProgramManifest{ComputeUnitLimit: ovm.DefaultComputeUnitLimit, RequiredSyscalls: []ovm.SyscallID{ovm.SyscallAssetExecute}})
}
func IsRewardProgram(data []byte) bool {
	code, err := RewardProgramData()
	return err == nil && ovm.BytecodeProgramsEqual(code, data)
}
func RewardConfigAddress(program structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.reward.config.v1", program.String())
}
func RewardReceiptAddress(program, owner structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.reward.receipt.v1", program.String(), owner.String())
}
func RewardMintAddress(program structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.asset.mint.v1", program.String())
}
func RewardBalanceAddress(program, owner structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.asset.balance.v1", program.String(), owner.String())
}
func rewardNumber(s string) (uint64, error) {
	n, err := strconv.ParseUint(s, 10, 64)
	if err != nil || strconv.FormatUint(n, 10) != s {
		return 0, fmt.Errorf("reward: invalid integer")
	}
	return n, nil
}
func rewardSettings(uri string) (structure.PublicKey, uint64, uint64, error) {
	p := strings.Split(uri, "|")
	if len(p) != 3 {
		return structure.PublicKey{}, 0, 0, fmt.Errorf("reward: invalid oracle settings")
	}
	key, err := structure.PublicKeyFromBase58(p[0])
	a, e1 := rewardNumber(p[1])
	b, e2 := rewardNumber(p[2])
	if err != nil || key.IsZero() || e1 != nil || e2 != nil || a == 0 || b == 0 {
		return key, 0, 0, fmt.Errorf("reward: invalid oracle or rewards")
	}
	return key, a, b, nil
}
func validateRewardInstruction(i AssetInstruction) error {
	switch i.Type {
	case RewardInitialize:
		_, a, b, err := rewardSettings(i.URI)
		if err != nil {
			return err
		}
		if i.Decimals != 6 || i.Amount < a || i.Amount < b || !utf8.ValidString(i.Name) || strings.TrimSpace(i.Name) == "" || strings.TrimSpace(i.Symbol) == "" {
			return fmt.Errorf("reward: invalid issuance settings")
		}
	case RewardClaim:
		if i.Amount == 0 || (i.Decimals != 1 && i.Decimals != 2) || i.Symbol != "" {
			return fmt.Errorf("reward: invalid day or action")
		}
		if _, err := rewardNumber(i.Name); err != nil {
			return err
		}
		sig, err := base64.StdEncoding.Strict().DecodeString(i.URI)
		if err != nil || len(sig) != ed25519.SignatureSize {
			return fmt.Errorf("reward: invalid voucher signature")
		}
	default:
		return fmt.Errorf("reward: unknown operation")
	}
	return nil
}
func (s RewardConfig) MarshalBinary() ([]byte, error) {
	if s.Issuer.IsZero() || s.Oracle.IsZero() || s.Mint.IsZero() || s.SignInReward == 0 || s.VideoReward == 0 || s.Cap < s.SignInReward || s.Cap < s.VideoReward || s.TotalClaimed > s.Cap {
		return nil, fmt.Errorf("reward: invalid configuration")
	}
	w := stableWriter(RewardConfigKind)
	for _, key := range []structure.PublicKey{s.Issuer, s.Oracle, s.Mint} {
		w.WriteFixedBytes(key[:])
	}
	for _, n := range []uint64{s.Cap, s.SignInReward, s.VideoReward, s.TotalClaimed} {
		w.WriteUint64(n)
	}
	return w.Bytes(), nil
}
func UnmarshalRewardConfig(data []byte) (RewardConfig, error) {
	r := newStableReader(data, RewardConfigKind)
	s := RewardConfig{Issuer: r.key(), Oracle: r.key(), Mint: r.key(), Cap: r.u64(), SignInReward: r.u64(), VideoReward: r.u64(), TotalClaimed: r.u64()}
	if err := r.done(); err != nil {
		return s, err
	}
	_, err := s.MarshalBinary()
	return s, err
}
func (s RewardReceipt) MarshalBinary() ([]byte, error) {
	if s.Config.IsZero() || s.Owner.IsZero() || s.Day == 0 || s.Flags == 0 || s.Flags > 3 {
		return nil, fmt.Errorf("reward: invalid receipt")
	}
	w := stableWriter(RewardReceiptKind)
	w.WriteFixedBytes(s.Config[:])
	w.WriteFixedBytes(s.Owner[:])
	w.WriteUint64(s.Day)
	w.WriteUint8(s.Flags)
	return w.Bytes(), nil
}
func UnmarshalRewardReceipt(data []byte) (RewardReceipt, error) {
	r := newStableReader(data, RewardReceiptKind)
	s := RewardReceipt{Config: r.key(), Owner: r.key(), Day: r.u64(), Flags: r.u8()}
	if err := r.done(); err != nil {
		return s, err
	}
	_, err := s.MarshalBinary()
	return s, err
}
