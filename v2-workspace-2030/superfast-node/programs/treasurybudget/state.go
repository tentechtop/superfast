package treasurybudget

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"math/big"

	"superfast-node/structure"
)

type GovernanceState struct {
	Version    uint32                `json:"version"`
	ChainHash  structure.Hash        `json:"chain_hash"`
	PolicyHash structure.Hash        `json:"policy_hash"`
	Authority  structure.PublicKey   `json:"authority"`
	Threshold  uint8                 `json:"threshold"`
	Governors  []structure.PublicKey `json:"governors"`
}

type BudgetState struct {
	Version             uint32                        `json:"version"`
	ChainHash           structure.Hash                `json:"chain_hash"`
	Policy              structure.StageEconomicPolicy `json:"policy"`
	Purpose             structure.TreasuryPurpose     `json:"purpose"`
	GenesisUnixMilli    int64                         `json:"genesis_unix_milli"`
	Allocation          uint64                        `json:"allocation"`
	Spent               uint64                        `json:"spent"`
	RentReserve         uint64                        `json:"rent_reserve"`
	Beneficiary         structure.PublicKey           `json:"beneficiary"`
	Nonce               uint64                        `json:"nonce"`
	LastActionUnixMilli int64                         `json:"last_action_unix_milli"`
}

func ChainHash(chainID string) structure.Hash { return structure.Hash(sha256.Sum256([]byte(chainID))) }

func (state GovernanceState) Validate() error {
	if state.Version != 1 || state.Authority.IsZero() || state.ChainHash.IsZero() || state.PolicyHash.IsZero() {
		return fmt.Errorf("treasury: invalid governance identity")
	}
	if len(state.Governors) == 0 && state.Threshold == 0 {
		return nil
	}
	if state.Threshold < 2 || int(state.Threshold) > len(state.Governors) || int(state.Threshold) >= structure.MaxSignaturesPerTransaction || len(state.Governors) > structure.MaxTreasuryGovernors {
		return fmt.Errorf("treasury: governance requires a threshold of at least two")
	}
	seen := map[structure.PublicKey]bool{}
	for _, governor := range state.Governors {
		if governor.IsZero() || structure.IsConsensusReservedAddress(governor) || structure.IsTreasuryBudgetAddress(governor) || seen[governor] {
			return fmt.Errorf("treasury: invalid or duplicate governor")
		}
		seen[governor] = true
	}
	return nil
}

func (state BudgetState) Validate() error {
	if state.Version != 1 || state.ChainHash.IsZero() || state.Purpose.BasisPoints() == 0 || state.GenesisUnixMilli <= 0 || state.Allocation == 0 || state.Spent > state.Allocation || state.RentReserve == 0 || state.LastActionUnixMilli < state.GenesisUnixMilli {
		return fmt.Errorf("treasury: invalid purpose budget")
	}
	if err := state.Policy.Validate(); err != nil {
		return err
	}
	if !state.Purpose.IsVested() && !state.Beneficiary.IsZero() {
		return fmt.Errorf("treasury: ordinary budget cannot have a vesting beneficiary")
	}
	return nil
}

func (state BudgetState) Vested(timestampMs int64) uint64 {
	if timestampMs < state.GenesisUnixMilli {
		return 0
	}
	if !state.Purpose.IsVested() {
		return state.Allocation
	}
	elapsed := uint64(timestampMs-state.GenesisUnixMilli) / 1000
	policy := state.Policy.Normalize()
	if elapsed <= policy.TeamCliffSeconds {
		return 0
	}
	elapsed -= policy.TeamCliffSeconds
	if elapsed >= policy.TeamLinearSeconds {
		return state.Allocation
	}
	value := new(big.Int).SetUint64(state.Allocation)
	value.Mul(value, new(big.Int).SetUint64(elapsed))
	value.Div(value, new(big.Int).SetUint64(policy.TeamLinearSeconds))
	return value.Uint64()
}

func encodeState(value any, capacity int) ([]byte, error) {
	data, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	if len(data) > capacity {
		return nil, fmt.Errorf("treasury: state exceeds reserved capacity")
	}
	result := make([]byte, capacity)
	copy(result, data)
	return result, nil
}

func decodeState(data []byte, capacity int, value any) error {
	if len(data) != capacity {
		return fmt.Errorf("treasury: invalid state capacity")
	}
	trimmed := bytes.TrimRight(data, "\x00")
	decoder := json.NewDecoder(bytes.NewReader(trimmed))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		return fmt.Errorf("treasury: invalid state: %w", err)
	}
	canonical, err := json.Marshal(value)
	if err != nil || !bytes.Equal(canonical, trimmed) {
		return fmt.Errorf("treasury: noncanonical state")
	}
	return nil
}

func (state GovernanceState) MarshalBinary() ([]byte, error) {
	if err := state.Validate(); err != nil {
		return nil, err
	}
	return encodeState(state, structure.TreasuryGovernanceDataSize)
}

func UnmarshalGovernance(data []byte) (GovernanceState, error) {
	var state GovernanceState
	if err := decodeState(data, structure.TreasuryGovernanceDataSize, &state); err != nil {
		return state, err
	}
	return state, state.Validate()
}

func (state BudgetState) MarshalBinary() ([]byte, error) {
	if err := state.Validate(); err != nil {
		return nil, err
	}
	return encodeState(state, structure.TreasuryBudgetDataSize)
}

func UnmarshalBudget(data []byte) (BudgetState, error) {
	var state BudgetState
	if err := decodeState(data, structure.TreasuryBudgetDataSize, &state); err != nil {
		return state, err
	}
	return state, state.Validate()
}
