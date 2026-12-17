package structure

import (
	"crypto/sha256"
	"encoding/binary"
	"fmt"
)

const (
	StageEconomicPolicyVersion          = uint32(1)
	StageEconomicRuleID                 = "stage-token-policy-v1-30-20-20-10-15-5"
	EconomicDaySeconds                  = uint64(86400)
	EconomicYearSeconds                 = 365 * EconomicDaySeconds
	TreasuryBudgetDataSize              = 1024
	TreasuryGovernanceDataSize          = 4096
	StageGenesisSupplyLamports          = uint64(10_000_000_000_000_000_000)
	StageGenesisTreasuryPublicKeyBase58 = "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP"
	MaxTreasuryGovernors                = 16
	StageAirdropReserveLamports         = uint64(1_000_000) * TokenLamports
	// A small, explicitly charged operations allowance lets the existing
	// treasury authority pay for governance initialization on a cold network.
	StageGenesisBootstrapGasLamports = uint64(10) * TokenLamports
)

// StageEconomicPolicy is consensus configuration, never a transaction argument.
// Changing it creates a different network and cannot rewrite an existing ledger.
type StageEconomicPolicy struct {
	Version              uint32 `json:"version"`
	InitialInflationBps  uint16 `json:"initial_inflation_bps"`
	MinimumUnbondSeconds uint64 `json:"minimum_unbond_seconds"`
	TeamCliffSeconds     uint64 `json:"team_cliff_seconds"`
	TeamLinearSeconds    uint64 `json:"team_linear_seconds"`
}

func DefaultStageEconomicPolicy() StageEconomicPolicy {
	return StageEconomicPolicy{Version: StageEconomicPolicyVersion, InitialInflationBps: 490, MinimumUnbondSeconds: 7 * EconomicDaySeconds, TeamCliffSeconds: EconomicYearSeconds, TeamLinearSeconds: 3 * EconomicYearSeconds}
}

func (policy StageEconomicPolicy) Normalize() StageEconomicPolicy {
	if policy == (StageEconomicPolicy{}) {
		return DefaultStageEconomicPolicy()
	}
	return policy
}

func (policy StageEconomicPolicy) Validate() error {
	policy = policy.Normalize()
	if policy.Version != StageEconomicPolicyVersion || policy.InitialInflationBps < 150 || policy.InitialInflationBps > 490 {
		return fmt.Errorf("economics: unsupported policy or issuance target")
	}
	if policy.MinimumUnbondSeconds < 7*EconomicDaySeconds || policy.MinimumUnbondSeconds > EconomicYearSeconds {
		return fmt.Errorf("economics: minimum unbond window must be between 7 and 365 days")
	}
	if policy.TeamCliffSeconds != EconomicYearSeconds || policy.TeamLinearSeconds != 3*EconomicYearSeconds {
		return fmt.Errorf("economics: team vesting must have a 365-day cliff and 1095-day linear release")
	}
	return nil
}

func (policy StageEconomicPolicy) Hash() Hash {
	policy = policy.Normalize()
	data := []byte("superfast.economic-policy.v1\x00" + StageEconomicRuleID)
	for _, value := range []uint64{uint64(policy.Version), uint64(policy.InitialInflationBps), policy.MinimumUnbondSeconds, policy.TeamCliffSeconds, policy.TeamLinearSeconds, 490, 150, 1500, 10000, 10490, 366, EconomicYearSeconds, 2999, 1, 2000, 2000, 800, 200, 1500, 500, MaxTreasuryGovernors, 2, MaxSignaturesPerTransaction, StageAirdropReserveLamports, StageGenesisBootstrapGasLamports} {
		data = binary.LittleEndian.AppendUint64(data, value)
	}
	return Hash(sha256.Sum256(data))
}

type TreasuryPurpose uint8

const (
	TreasuryCommunity TreasuryPurpose = iota + 1
	TreasuryDeveloper
	TreasuryNetwork
	TreasuryTeam
	TreasuryFounder
	TreasuryOperations
	TreasuryLiquidity
	TreasuryAirdrop
)

var TreasuryBudgetProgramID = PublicKey(sha256.Sum256([]byte("superfast.treasury-budget.program.v1")))
var TreasuryGovernanceAccountID = PublicKey(sha256.Sum256([]byte("superfast.treasury-budget.governance.v1")))

func TreasuryPurposeAccountID(purpose TreasuryPurpose) PublicKey {
	return PublicKey(sha256.Sum256(append([]byte("superfast.treasury-budget.purpose.v1\x00"), byte(purpose))))
}

func (purpose TreasuryPurpose) BasisPoints() uint64 {
	switch purpose {
	case TreasuryCommunity:
		return 2999
	case TreasuryAirdrop:
		return 1
	case TreasuryDeveloper, TreasuryNetwork:
		return 2000
	case TreasuryTeam:
		return 800
	case TreasuryFounder:
		return 200
	case TreasuryOperations:
		return 1500
	case TreasuryLiquidity:
		return 500
	default:
		return 0
	}
}

func (purpose TreasuryPurpose) IsVested() bool {
	return purpose == TreasuryTeam || purpose == TreasuryFounder
}

func IsTreasuryBudgetAddress(address PublicKey) bool {
	if address == TreasuryBudgetProgramID || address == TreasuryGovernanceAccountID {
		return true
	}
	for purpose := TreasuryCommunity; purpose <= TreasuryAirdrop; purpose++ {
		if address == TreasuryPurposeAccountID(purpose) {
			return true
		}
	}
	return false
}
