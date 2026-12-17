package types

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"strconv"

	"cosmossdk.io/math"
	"github.com/btcsuite/btcd/btcutil/base58"
	"github.com/cosmos/cosmos-sdk/crypto/keys/ed25519"
	sdk "github.com/cosmos/cosmos-sdk/types"
	authtypes "github.com/cosmos/cosmos-sdk/x/auth/types"
)

const (
	ModuleName               = "economy"
	Denom                    = "asfast"
	AuthorityPublicKey       = "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP"
	DayMillis          int64 = 86400000
	YearMillis               = 365 * DayMillis
)

var FundNames = []string{"community", "airdrop", "ecosystem", "network", "team", "founder", "operations", "liquidity"}
var FundBPS = []int64{2999, 1, 2000, 2000, 800, 200, 1500, 500}

func Units(tokens int64) math.Int {
	return math.NewInt(tokens).Mul(math.NewInt(1_000_000_000_000_000_000))
}
func InitialSupply() math.Int       { return Units(10_000_000_000) }
func FundModule(name string) string { return "superfast_treasury_" + name }
func AuthorityKey() *ed25519.PubKey { return &ed25519.PubKey{Key: base58.Decode(AuthorityPublicKey)} }
func Authority() sdk.AccAddress     { return sdk.AccAddress(AuthorityKey().Address()) }

func IsNonzeroWalletAddress(address sdk.AccAddress) bool {
	return len(address) == 20 && !bytes.Equal(address, make([]byte, 20))
}

type Fund struct {
	Name        string `json:"name"`
	Allocation  string `json:"allocation"`
	Spent       string `json:"spent"`
	Beneficiary string `json:"beneficiary,omitempty"`
	Nonce       uint64 `json:"nonce"`
}
type DayBucket struct {
	Day    int64  `json:"day"`
	Minted string `json:"minted"`
}
type Clock struct {
	LastMillis int64       `json:"last_millis"`
	LastHeight int64       `json:"last_height"`
	Year       int64       `json:"year"`
	YearBase   string      `json:"year_base"`
	Released   string      `json:"released"`
	Buckets    []DayBucket `json:"buckets"`
}
type State struct {
	Enabled         bool               `json:"enabled"`
	PolicyVersion   uint32             `json:"policy_version,omitempty"`
	InitialAmount   string             `json:"initial_supply,omitempty"`
	GenesisMillis   int64              `json:"genesis_millis,omitempty"`
	Authority       string             `json:"authority,omitempty"`
	Funds           []Fund             `json:"funds,omitempty"`
	Governors       []string           `json:"governors,omitempty"`
	Threshold       uint32             `json:"threshold,omitempty"`
	Clock           *Clock             `json:"clock,omitempty"`
	Bootstrap       []BootstrapAccount `json:"bootstrap,omitempty"`
	GenesisGrants   []GenesisGrant     `json:"genesis_grants,omitempty"`
	Governance      *Governance        `json:"governance,omitempty"`
	ProposalArchive []Proposal         `json:"proposal_archive,omitempty"`
	EventArchive    []GovernanceEvent  `json:"event_archive,omitempty"`
}

type BootstrapAccount struct {
	Account string `json:"account"`
	Stake   string `json:"stake"`
}

// GenesisGrant records a balance explicitly funded from an unlocked budget.
// Team and founder budgets remain subject to their existing vesting rules.
type GenesisGrant struct {
	Fund    string `json:"fund"`
	Account string `json:"account"`
	Amount  string `json:"amount"`
}

func IsGenesisWallet(address sdk.AccAddress) bool {
	if !IsNonzeroWalletAddress(address) {
		return false
	}
	modules := []string{authtypes.FeeCollectorName, "distribution", "evm", "bonded_tokens_pool", "not_bonded_tokens_pool", ModuleName}
	for _, fund := range FundNames {
		modules = append(modules, FundModule(fund))
	}
	for _, module := range modules {
		if address.Equals(authtypes.NewModuleAddress(module)) {
			return false
		}
	}
	return true
}

func Decode(data []byte) (State, error) {
	var state State
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if err := d.Decode(&state); err != nil {
		return state, err
	}
	if err := d.Decode(new(any)); err != io.EOF {
		return state, fmt.Errorf("trailing economic state")
	}
	return state, state.Validate()
}
func Amount(s string) (math.Int, error) {
	n, ok := math.NewIntFromString(s)
	if !ok || n.IsNegative() || n.String() != s {
		return math.Int{}, fmt.Errorf("amount must be a canonical nonnegative integer")
	}
	return n, nil
}
func MustAmount(s string) math.Int {
	n, err := Amount(s)
	if err != nil {
		panic(err)
	}
	return n
}

// InitialAmountOf preserves the original policy byte-for-byte when no version
// is set. Version 1 is selected explicitly by a newly created genesis.
func (s State) InitialAmountOf() (math.Int, error) {
	switch s.PolicyVersion {
	case 0:
		if s.InitialAmount != "" {
			return math.Int{}, fmt.Errorf("legacy policy cannot specify a custom initial supply")
		}
		return InitialSupply(), nil
	case 1:
		amount, err := Amount(s.InitialAmount)
		// Bound intermediate issuance/vesting calculations as well as the
		// user-facing amount, instead of accepting all 256-bit integers.
		if err != nil || !amount.IsPositive() || len(s.InitialAmount) > 59 {
			return math.Int{}, fmt.Errorf("custom initial supply must be a positive canonical integer of at most 59 digits")
		}
		return amount, nil
	default:
		return math.Int{}, fmt.Errorf("unsupported economic policy version")
	}
}
func (s State) Validate() error {
	if !s.Enabled {
		if s.PolicyVersion != 0 || s.InitialAmount != "" || s.GenesisMillis != 0 || s.Authority != "" || len(s.Funds) > 0 || len(s.Governors) > 0 || s.Threshold != 0 || s.Clock != nil || len(s.Bootstrap) > 0 || len(s.GenesisGrants) > 0 || s.Governance != nil || len(s.ProposalArchive) > 0 || len(s.EventArchive) > 0 {
			return fmt.Errorf("disabled policy cannot contain economic state")
		}
		return nil
	}
	if s.Authority != Authority().String() || s.GenesisMillis <= 0 || len(s.Funds) != 8 || s.Clock == nil {
		return fmt.Errorf("fixed policy requires original authority, genesis time, eight funds and issuance clock")
	}
	initial, err := s.InitialAmountOf()
	if err != nil {
		return err
	}
	seenBootstrap := map[string]bool{}
	for _, b := range s.Bootstrap {
		a, err := sdk.AccAddressFromBech32(b.Account)
		amount, e := Amount(b.Stake)
		if err != nil || !IsNonzeroWalletAddress(a) || e != nil || amount.LT(Units(1)) || seenBootstrap[b.Account] || b.Account == s.Authority {
			return fmt.Errorf("invalid bootstrap stake record")
		}
		seenBootstrap[b.Account] = true
	}
	totalBudget := math.ZeroInt()
	for i, f := range s.Funds {
		a, e := Amount(f.Allocation)
		if e != nil {
			return e
		}
		spent, e := Amount(f.Spent)
		if e != nil {
			return e
		}
		if f.Name != FundNames[i] || a.GT(initial) || (s.PolicyVersion == 0 && !a.Equal(initial.MulRaw(FundBPS[i]).QuoRaw(10000))) || spent.GT(a) {
			return fmt.Errorf("incorrect fixed budget %s", f.Name)
		}
		totalBudget = totalBudget.Add(a)
		if f.Beneficiary != "" {
			if a, err := sdk.AccAddressFromBech32(f.Beneficiary); err != nil || !IsNonzeroWalletAddress(a) {
				return fmt.Errorf("invalid beneficiary address")
			}
		}
	}
	if !totalBudget.Equal(initial) {
		return fmt.Errorf("total budget must equal the initial supply")
	}
	if len(s.GenesisGrants) > 256 || (s.PolicyVersion == 0 && len(s.GenesisGrants) != 0) {
		return fmt.Errorf("genesis grants require the custom policy and at most 256 entries")
	}
	granted := make(map[string]math.Int)
	seenGrants := map[string]bool{}
	for _, grant := range s.GenesisGrants {
		account, accountErr := sdk.AccAddressFromBech32(grant.Account)
		amount, amountErr := Amount(grant.Amount)
		if accountErr != nil || !IsGenesisWallet(account) || amountErr != nil || !amount.IsPositive() || amount.GT(initial) ||
			grant.Fund == "team" || grant.Fund == "founder" || seenGrants[grant.Fund+"/"+grant.Account] {
			return fmt.Errorf("invalid, duplicate, or locked genesis grant")
		}
		found := false
		for _, f := range s.Funds {
			if f.Name == grant.Fund {
				found = true
				prior, ok := granted[grant.Fund]
				if !ok {
					prior = math.ZeroInt()
				}
				if prior.Add(amount).GT(MustAmount(f.Spent)) {
					return fmt.Errorf("genesis grants exceed recorded budget spending")
				}
				granted[grant.Fund] = prior.Add(amount)
				break
			}
		}
		if !found {
			return fmt.Errorf("unknown genesis grant budget")
		}
		seenGrants[grant.Fund+"/"+grant.Account] = true
	}
	if len(s.Governors) == 0 {
		if s.Threshold != 0 {
			return fmt.Errorf("threshold without members")
		}
	} else if err := ValidateGovernors(s.Governors, s.Threshold); err != nil {
		return err
	}
	if s.Governance != nil {
		if len(s.Governors) == 0 || s.Governance.Version == 0 {
			return fmt.Errorf("governance version requires members")
		}
		if err := s.Governance.Periods.Validate(); err != nil {
			return err
		}
	}
	c := s.Clock
	if c.LastMillis < s.GenesisMillis || c.LastHeight < 0 || c.Year < 0 || c.Year != (c.LastMillis-s.GenesisMillis)/YearMillis || len(c.Buckets) > 366 {
		return fmt.Errorf("invalid issuance clock")
	}
	base, err := Amount(c.YearBase)
	if err != nil || !base.IsPositive() {
		return fmt.Errorf("invalid annual base")
	}
	if _, err := Amount(c.Released); err != nil {
		return err
	}
	prev := int64(-1)
	for _, b := range c.Buckets {
		if b.Day <= prev || b.Day > c.LastMillis/DayMillis {
			return fmt.Errorf("invalid issuance bucket ordering")
		}
		if _, err := Amount(b.Minted); err != nil {
			return err
		}
		prev = b.Day
	}
	return nil
}
func ValidateGovernors(members []string, threshold uint32) error {
	if len(members) < 2 || len(members) > 16 || threshold < 2 || threshold > 11 || int(threshold) > len(members) {
		return fmt.Errorf("governance requires 2 <= M <= min(N,11), N <= 16")
	}
	seen := map[string]bool{}
	for _, m := range members {
		a, e := sdk.AccAddressFromBech32(m)
		if e != nil || !IsNonzeroWalletAddress(a) || seen[m] {
			return fmt.Errorf("invalid or duplicate governor")
		}
		seen[m] = true
	}
	return nil
}

func NewFixedState(genesisMillis int64) State {
	s := State{Enabled: true, GenesisMillis: genesisMillis, Authority: Authority().String(), Clock: &Clock{LastMillis: genesisMillis, YearBase: InitialSupply().String(), Released: "0", Buckets: []DayBucket{}}}
	for i, name := range FundNames {
		spent := "0"
		if name == "operations" {
			spent = Units(10).String()
		}
		s.Funds = append(s.Funds, Fund{Name: name, Allocation: InitialSupply().MulRaw(FundBPS[i]).QuoRaw(10000).String(), Spent: spent})
	}
	return s
}

func FundAddress(name string) sdk.AccAddress { return authtypes.NewModuleAddress(FundModule(name)) }
func AnnualBPS(year int64) int64 {
	rate := int64(490)
	for i := int64(0); i < year && rate > 150; i++ {
		rate = rate * 85 / 100
		if rate < 150 {
			rate = 150
		}
	}
	return rate
}

// Advance consumes elapsed entitlement even if stake is absent or the rolling
// cap binds. It never carries unused credit into a later block or year.
func Advance(s *State, nowMillis, height int64, supply math.Int) (math.Int, error) {
	c := s.Clock
	if !s.Enabled || c == nil {
		return math.ZeroInt(), nil
	}
	if height != c.LastHeight+1 || nowMillis < c.LastMillis {
		return math.Int{}, fmt.Errorf("economic clock requires consecutive heights and monotonic consensus time")
	}
	year := (nowMillis - s.GenesisMillis) / YearMillis
	if year != c.Year {
		c.Year = year
		c.YearBase = supply.String()
		c.Released = "0"
	}
	elapsed := nowMillis - s.GenesisMillis - year*YearMillis
	target := MustAmount(c.YearBase).MulRaw(AnnualBPS(year)).MulRaw(elapsed).QuoRaw(10000).QuoRaw(YearMillis)
	released := MustAmount(c.Released)
	due := target.Sub(released)
	// On a year transition all earlier years' credit has expired.
	if due.IsNegative() {
		return math.Int{}, fmt.Errorf("annual entitlement moved backwards")
	}
	c.Released = target.String()
	c.LastHeight = height
	c.LastMillis = nowMillis
	day := nowMillis / DayMillis
	retained := make([]DayBucket, 0, 366)
	minted := math.ZeroInt()
	for _, b := range c.Buckets {
		if b.Day >= day-365 {
			retained = append(retained, b)
			minted = minted.Add(MustAmount(b.Minted))
		}
	}
	c.Buckets = retained
	available := supply.MulRaw(490).Sub(minted.MulRaw(10490))
	if available.IsNegative() {
		return math.ZeroInt(), nil
	}
	cap := available.QuoRaw(10000)
	if due.GT(cap) {
		due = cap
	}
	return due, nil
}
func RecordMint(s *State, amount math.Int) {
	if amount.IsZero() {
		return
	}
	day := s.Clock.LastMillis / DayMillis
	b := s.Clock.Buckets
	n := len(b)
	if n > 0 && b[n-1].Day == day {
		b[n-1].Minted = MustAmount(b[n-1].Minted).Add(amount).String()
	} else {
		b = append(b, DayBucket{Day: day, Minted: amount.String()})
	}
	s.Clock.Buckets = b
}
func Vested(s State, f Fund, nowMillis int64) math.Int {
	elapsed := nowMillis - s.GenesisMillis - YearMillis
	if elapsed <= 0 {
		return math.ZeroInt()
	}
	duration := 3 * YearMillis
	if elapsed > duration {
		elapsed = duration
	}
	return MustAmount(f.Allocation).MulRaw(elapsed).QuoRaw(duration)
}
func EventNonce(n uint64) string { return strconv.FormatUint(n, 10) }
