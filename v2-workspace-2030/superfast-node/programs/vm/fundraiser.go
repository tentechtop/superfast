package vmprogram

import (
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"

	"superfast-node/structure"
	ovm "superfast-node/vm"
)

// New instruction range and immutable template; existing asset/stablecoin ABI is unchanged.
const (
	FundInitialize AssetInstructionType = 200 + iota
	FundContribute
	FundWithdraw
	FundRefund
	FundCancel
)

const (
	FundDonation     = 1
	FundCrowdfunding = 2
	FundStateKind    = 32
	FundReceiptKind  = 33
)

type FundraiserState struct {
	Mode                                              uint8
	Creator, Beneficiary                              structure.PublicKey
	Target, DeadlineSlot, Raised, Withdrawn, Refunded uint64
	Cancelled                                         bool
	Name                                              string
}

type FundraiserReceipt struct {
	Campaign, Contributor structure.PublicKey
	Contributed, Refunded uint64
}

func FundraiserProgramData() ([]byte, error) {
	tag, err := ovm.BuildRegisterInstruction(ovm.RegOpMovImm, 9, 0, 0, 0x46554e31)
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

func IsFundraiserProgram(data []byte) bool {
	expected, err := FundraiserProgramData()
	return err == nil && ovm.BytecodeProgramsEqual(data, expected)
}

func FundraiserAddress(program structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.fundraiser.state.v1", program.String())
}

func FundraiserReceiptAddress(program, contributor structure.PublicKey) structure.PublicKey {
	return StablecoinAddress("nulla.fundraiser.receipt.v1", program.String(), contributor.String())
}

func validateFundraiserInstruction(i AssetInstruction) error {
	switch i.Type {
	case FundInitialize:
		if !utf8.ValidString(i.Name) || strings.TrimSpace(i.Name) == "" || len(i.Name) > 64 {
			return fmt.Errorf("fundraiser: name must contain 1-64 UTF-8 bytes")
		}
		beneficiary, err := structure.PublicKeyFromBase58(i.URI)
		if err != nil || beneficiary.IsZero() {
			return fmt.Errorf("fundraiser: invalid beneficiary")
		}
		deadline, err := strconv.ParseUint(i.Symbol, 10, 64)
		if err != nil {
			return fmt.Errorf("fundraiser: invalid deadline slot")
		}
		if i.Decimals == FundDonation {
			if i.Amount != 0 || deadline != 0 {
				return fmt.Errorf("fundraiser: donation has no target/deadline")
			}
		} else if i.Decimals != FundCrowdfunding || i.Amount == 0 || deadline == 0 {
			return fmt.Errorf("fundraiser: invalid crowdfunding target/deadline")
		}
	case FundContribute:
		if i.Amount == 0 {
			return fmt.Errorf("fundraiser: contribution must be positive")
		}
	case FundWithdraw, FundRefund, FundCancel:
		if i.Amount != 0 {
			return fmt.Errorf("fundraiser: operation does not accept an amount")
		}
	default:
		return fmt.Errorf("fundraiser: unknown operation")
	}
	if i.Type != FundInitialize && (i.Name != "" || i.Symbol != "" || i.URI != "" || i.Decimals != 0) {
		return fmt.Errorf("fundraiser: unexpected operation metadata")
	}
	return nil
}

func (s FundraiserState) MarshalBinary() ([]byte, error) {
	if s.Creator.IsZero() || s.Beneficiary.IsZero() || !utf8.ValidString(s.Name) || strings.TrimSpace(s.Name) == "" || len(s.Name) > 64 || s.Withdrawn > s.Raised || s.Refunded > s.Raised-s.Withdrawn {
		return nil, fmt.Errorf("fundraiser: invalid state/accounting")
	}
	if s.Mode == FundDonation {
		if s.Target != 0 || s.DeadlineSlot != 0 || s.Refunded != 0 || s.Withdrawn != s.Raised {
			return nil, fmt.Errorf("fundraiser: invalid donation state")
		}
	} else if s.Mode != FundCrowdfunding || s.Target == 0 || s.DeadlineSlot == 0 || (s.Withdrawn != 0 && (s.Withdrawn != s.Raised || s.Raised < s.Target || s.Cancelled)) {
		return nil, fmt.Errorf("fundraiser: invalid crowdfunding state")
	}
	w := stableWriter(FundStateKind)
	w.WriteUint8(s.Mode)
	w.WriteFixedBytes(s.Creator[:])
	w.WriteFixedBytes(s.Beneficiary[:])
	w.WriteUint64(s.Target)
	w.WriteUint64(s.DeadlineSlot)
	w.WriteUint64(s.Raised)
	w.WriteUint64(s.Withdrawn)
	w.WriteUint64(s.Refunded)
	if s.Cancelled {
		w.WriteUint8(1)
	} else {
		w.WriteUint8(0)
	}
	if err := w.WriteString(s.Name); err != nil {
		return nil, err
	}
	return w.Bytes(), nil
}

func UnmarshalFundraiserState(data []byte) (FundraiserState, error) {
	r := newStableReader(data, FundStateKind)
	s := FundraiserState{Mode: r.u8(), Creator: r.key(), Beneficiary: r.key(), Target: r.u64(), DeadlineSlot: r.u64(), Raised: r.u64(), Withdrawn: r.u64(), Refunded: r.u64()}
	flag := r.u8()
	s.Cancelled = flag == 1
	s.Name = r.str()
	if err := r.done(); err != nil {
		return s, err
	}
	if flag > 1 {
		return s, fmt.Errorf("fundraiser: invalid cancellation flag")
	}
	_, err := s.MarshalBinary()
	return s, err
}

func (r FundraiserReceipt) MarshalBinary() ([]byte, error) {
	if r.Campaign.IsZero() || r.Contributor.IsZero() || r.Contributed == 0 || r.Refunded > r.Contributed {
		return nil, fmt.Errorf("fundraiser: invalid receipt")
	}
	w := stableWriter(FundReceiptKind)
	w.WriteFixedBytes(r.Campaign[:])
	w.WriteFixedBytes(r.Contributor[:])
	w.WriteUint64(r.Contributed)
	w.WriteUint64(r.Refunded)
	return w.Bytes(), nil
}

func UnmarshalFundraiserReceipt(data []byte) (FundraiserReceipt, error) {
	r := newStableReader(data, FundReceiptKind)
	s := FundraiserReceipt{Campaign: r.key(), Contributor: r.key(), Contributed: r.u64(), Refunded: r.u64()}
	if err := r.done(); err != nil {
		return s, err
	}
	_, err := s.MarshalBinary()
	return s, err
}
