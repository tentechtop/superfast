package vmprogram

import (
	"encoding/binary"
	"fmt"
	"strconv"

	"superfast-node/structure"
	ovm "superfast-node/vm"
)

// V1 is an immutable, fully collateralized, whole-lot token/SOL sell order.
// It deliberately accepts only the ordinary immutable token template, never
// stablecoins, restricted RWA, reward programs, or arbitrary executable code.
const (
	MarketCreate AssetInstructionType = 500 + iota
	MarketBuy
	MarketCancel
	MarketStateKind  = 80
	MarketStateBytes = 172
	MarketOpen       = 1
	MarketFilled     = 2
	MarketCancelled  = 3
)

type MarketOrder struct {
	Seller, Buyer, TokenProgram, Mint                      structure.PublicKey
	Amount, TotalLamports, CreatedSlot, ClosedSlot, Locked uint64
	Status                                                 uint8
}

func MarketProgramData() ([]byte, error) {
	tag, err := ovm.BuildRegisterInstruction(ovm.RegOpMovImm, 9, 0, 0, 0x4d4b5431)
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

func IsMarketProgram(data []byte) bool {
	code, err := MarketProgramData()
	return err == nil && ovm.BytecodeProgramsEqual(code, data)
}
func MarketStateAddress(program structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.market.state.v1", program.String())
}
func MarketVaultAddress(program structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.market.vault.v1", program.String())
}
func MarketVaultAuthority(program structure.PublicKey) structure.PublicKey {
	address, _ := ovm.CreateProgramAddress(vmAddressFromPublicKey(program), [][]byte{[]byte("market-vault-v1")})
	return publicKeyFromVMAddress(address)
}

// Read-only icon metadata is permitted; executable code and the entire manifest
// must match the immutable ordinary-token template. The legacy SVM1 and current
// OVM1 envelopes are equivalent only after both checksums validate.
func IsMarketTokenProgram(a structure.Account) bool {
	if !a.Executable || a.Owner != structure.DefaultBuiltinProgramIDs.BPFLoader {
		return false
	}
	expected, err := ERC20LikeContractProgramData()
	if err != nil {
		return false
	}
	loader := ovm.BytecodeLoader{}
	p, err := loader.Load(ovm.ProgramAccount{Owner: vmAddressFromPublicKey(a.Owner), Executable: true, Data: a.Data}, vmAddressFromPublicKey(a.Owner))
	if err != nil || p.Manifest == nil {
		return false
	}
	encoded, err := ovm.EncodeGovernedRegisterBytecode(p.Code, p.ReadOnlyData, *p.Manifest)
	if err != nil || !ovm.BytecodeProgramsEqual(encoded, a.Data) {
		return false
	}
	canonical, err := ovm.EncodeGovernedRegisterBytecode(p.Code, nil, *p.Manifest)
	if err != nil || !ovm.BytecodeProgramsEqual(canonical, expected) {
		return false
	}
	if len(p.ReadOnlyData) == 0 {
		return true
	}
	d := p.ReadOnlyData
	return len(d) >= 8 && len(d) <= 17200 && string(d[:4]) == "NIC1" && uint64(binary.LittleEndian.Uint32(d[4:8])) == uint64(len(d)-8)
}

func validateMarketInstruction(i AssetInstruction) error {
	if i.Decimals != 0 || i.Name != "" || i.Symbol != "" {
		return fmt.Errorf("market: unexpected instruction fields")
	}
	switch i.Type {
	case MarketCreate, MarketBuy:
		total, err := strconv.ParseUint(i.URI, 10, 64)
		if err != nil || total == 0 || strconv.FormatUint(total, 10) != i.URI || i.Amount == 0 {
			return fmt.Errorf("market: positive amount and canonical total required")
		}
	case MarketCancel:
		if i.Amount != 0 || i.URI != "" {
			return fmt.Errorf("market: cancel takes no price or quantity")
		}
	default:
		return fmt.Errorf("market: invalid operation")
	}
	return nil
}

func (s MarketOrder) MarshalBinary() ([]byte, error) {
	if s.Seller.IsZero() || s.TokenProgram.IsZero() || s.Mint.IsZero() || s.Amount == 0 || s.TotalLamports == 0 {
		return nil, fmt.Errorf("market: invalid order")
	}
	switch s.Status {
	case MarketOpen:
		if s.Locked != s.Amount || !s.Buyer.IsZero() || s.ClosedSlot != 0 {
			return nil, fmt.Errorf("market: invalid open order")
		}
	case MarketFilled:
		if s.Locked != 0 || s.Buyer.IsZero() || s.Buyer == s.Seller || s.ClosedSlot < s.CreatedSlot {
			return nil, fmt.Errorf("market: invalid filled order")
		}
	case MarketCancelled:
		if s.Locked != 0 || !s.Buyer.IsZero() || s.ClosedSlot < s.CreatedSlot {
			return nil, fmt.Errorf("market: invalid cancelled order")
		}
	default:
		return nil, fmt.Errorf("market: invalid status")
	}
	w := stableWriter(MarketStateKind)
	w.WriteFixedBytes(s.Seller[:])
	w.WriteFixedBytes(s.Buyer[:])
	w.WriteFixedBytes(s.TokenProgram[:])
	w.WriteFixedBytes(s.Mint[:])
	w.WriteUint64(s.Amount)
	w.WriteUint64(s.TotalLamports)
	w.WriteUint64(s.CreatedSlot)
	w.WriteUint64(s.ClosedSlot)
	w.WriteUint64(s.Locked)
	w.WriteUint8(s.Status)
	return w.Bytes(), nil
}

func UnmarshalMarketOrder(data []byte) (MarketOrder, error) {
	r := newStableReader(data, MarketStateKind)
	s := MarketOrder{Seller: r.key(), Buyer: r.key(), TokenProgram: r.key(), Mint: r.key(), Amount: r.u64(), TotalLamports: r.u64(), CreatedSlot: r.u64(), ClosedSlot: r.u64(), Locked: r.u64(), Status: r.u8()}
	if err := r.done(); err != nil {
		return s, err
	}
	_, err := s.MarshalBinary()
	return s, err
}
