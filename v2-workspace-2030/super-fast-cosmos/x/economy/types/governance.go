package types

import (
	"bytes"
	"encoding/json"
	"fmt"
	sdk "github.com/cosmos/cosmos-sdk/types"
	"io"
	"strings"
)

const DefaultVotingBlocks int64 = 120000
const DefaultWaitingBlocks int64 = 18000

type Periods struct {
	VotingBlocks  int64 `json:"voting_blocks"`
	WaitingBlocks int64 `json:"waiting_blocks"`
}

func (p Periods) Validate() error {
	if p.VotingBlocks < 1 || p.VotingBlocks > 10000000 || p.WaitingBlocks < 1 || p.WaitingBlocks > 10000000 {
		return fmt.Errorf("periods require 1..10000000 blocks")
	}
	return nil
}

type Governance struct {
	Version         uint64  `json:"version"`
	Periods         Periods `json:"periods"`
	ProposalCount   uint64  `json:"proposal_count"`
	EventCount      uint64  `json:"event_count"`
	ActivatedHeight int64   `json:"activated_height"`
}
type Intent struct {
	Kind      string   `json:"kind"`
	Title     string   `json:"title"`
	Reason    string   `json:"reason"`
	Fund      string   `json:"fund,omitempty"`
	Recipient string   `json:"recipient,omitempty"`
	Amount    string   `json:"amount,omitempty"`
	Governors []string `json:"governors,omitempty"`
	Threshold uint32   `json:"threshold,omitempty"`
	Periods   *Periods `json:"periods,omitempty"`
}

func (i Intent) Validate() error {
	if strings.TrimSpace(i.Title) == "" || len(i.Title) > 240 || strings.TrimSpace(i.Reason) == "" || len(i.Reason) > 4000 {
		return fmt.Errorf("title and reason required, limited to 240/4000 bytes")
	}
	funds := false
	for _, f := range FundNames {
		if f == i.Fund {
			funds = true
		}
	}
	switch i.Kind {
	case "release-budget", "assign-beneficiary":
		a, err := sdk.AccAddressFromBech32(i.Recipient)
		if err != nil || !IsNonzeroWalletAddress(a) || !funds || len(i.Governors) > 0 || i.Threshold != 0 || i.Periods != nil {
			return fmt.Errorf("invalid budget intent")
		}
		vested := i.Fund == "founder" || i.Fund == "team"
		if i.Kind == "assign-beneficiary" {
			if !vested || i.Amount != "" {
				return fmt.Errorf("binding requires founder/team and no amount")
			}
		} else {
			n, err := Amount(i.Amount)
			if err != nil || !n.IsPositive() || vested {
				return fmt.Errorf("invalid release amount or vesting bypass")
			}
		}
	case "members", "periods", "opinion":
		if i.Fund != "" || i.Recipient != "" || i.Amount != "" {
			return fmt.Errorf("unexpected financial fields")
		}
		if i.Kind == "members" {
			if i.Periods != nil {
				return fmt.Errorf("unexpected periods")
			}
			return ValidateGovernors(i.Governors, i.Threshold)
		}
		if len(i.Governors) > 0 || i.Threshold != 0 {
			return fmt.Errorf("unexpected members")
		}
		if i.Kind == "periods" {
			if i.Periods == nil {
				return fmt.Errorf("periods required")
			}
			return i.Periods.Validate()
		}
		if i.Periods != nil {
			return fmt.Errorf("unexpected periods")
		}
	default:
		return fmt.Errorf("unsupported proposal kind")
	}
	return nil
}

type Vote struct {
	Member string `json:"member"`
	Choice string `json:"choice"`
	Height int64  `json:"height"`
}
type Proposal struct {
	ID            uint64   `json:"id"`
	Version       uint64   `json:"version"`
	Proposer      string   `json:"proposer"`
	Intent        Intent   `json:"intent"`
	Governors     []string `json:"governors"`
	Threshold     uint32   `json:"threshold"`
	Periods       Periods  `json:"periods"`
	Height        int64    `json:"height"`
	Deadline      int64    `json:"deadline"`
	PassedHeight  int64    `json:"passed_height,omitempty"`
	ExecuteHeight int64    `json:"execute_height,omitempty"`
	Status        string   `json:"status"`
	Votes         []Vote   `json:"votes"`
}

func (p Proposal) StatusAt(height int64, version uint64) string {
	if p.Status == "executed" || p.Status == "cancelled" || p.Status == "rejected" {
		return p.Status
	}
	if p.Version != version {
		return "invalidated"
	}
	if p.Status == "voting" && height > p.Deadline {
		return "rejected"
	}
	return p.Status
}

type Reference struct {
	ID      uint64 `json:"id,string"`
	Version uint64 `json:"version,string"`
	Choice  string `json:"choice,omitempty"`
}
type GovernanceEvent struct {
	ID         uint64          `json:"id"`
	Height     int64           `json:"height"`
	Hash       string          `json:"hash"`
	Action     string          `json:"action"`
	ProposalID uint64          `json:"proposal_id,omitempty"`
	Signers    []string        `json:"signers"`
	Detail     json.RawMessage `json:"detail,omitempty"`
}

// DecodeStrict also rejects duplicate object keys, including nested objects.
func DecodeStrict(raw string, target any) error {
	if len(raw) == 0 || len(raw) > 12000 {
		return fmt.Errorf("invalid governance payload size")
	}
	d := json.NewDecoder(strings.NewReader(raw))
	var scan func() error
	scan = func() error {
		t, e := d.Token()
		if e != nil {
			return e
		}
		if delim, ok := t.(json.Delim); ok {
			if delim == '{' {
				keys := map[string]bool{}
				for d.More() {
					k, e := d.Token()
					if e != nil {
						return e
					}
					name, ok := k.(string)
					if !ok || keys[name] {
						return fmt.Errorf("duplicate JSON key")
					}
					keys[name] = true
					if e = scan(); e != nil {
						return e
					}
				}
			} else if delim == '[' {
				for d.More() {
					if e := scan(); e != nil {
						return e
					}
				}
			} else {
				return fmt.Errorf("invalid JSON")
			}
			_, e = d.Token()
			return e
		}
		return nil
	}
	if e := scan(); e != nil {
		return e
	}
	if _, e := d.Token(); e != io.EOF {
		return fmt.Errorf("trailing JSON")
	}
	d = json.NewDecoder(bytes.NewBufferString(raw))
	d.DisallowUnknownFields()
	return d.Decode(target)
}
