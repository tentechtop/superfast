// Package airdrop builds public allocation proofs. It never signs, connects to
// nodes, grants eligibility, or transfers native funds.
package airdrop

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/big"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/structure"
	"superfast-node/vm"
)

const (
	Schema            = "superfast.native.airdrop.manifest.v1"
	Policy            = "superfast.first-airdrop.maximum-1000000-sfast.v1"
	MaxInputBytes     = 32 * 1024 * 1024
	MaxAllocations    = 100_000
	MaxBudgetLamports = structure.StageAirdropReserveLamports
)

type InputAllocation struct {
	Owner          string `json:"owner"`
	AmountLamports string `json:"amountLamports"`
}

type Request struct {
	NativeChainID    string `json:"native_chain_id"`
	Program          string `json:"program"`
	State            string `json:"state"`
	ExpectedContract string `json:"expected_contract"`
	Campaign         string `json:"campaign"`
	Expiry           string `json:"expiry"`
}

type Allocation struct {
	Index          string   `json:"index"`
	Owner          string   `json:"owner"`
	AmountLamports string   `json:"amountLamports"`
	Proof          []string `json:"proof"`
}

// ClaimPayload contains only the wallet scanner's exact public-field whitelist.
// Activity metadata belongs in Manifest, not inside a QR claim payload.
type ClaimPayload struct {
	Type           string   `json:"type"`
	Version        int      `json:"version"`
	Program        string   `json:"program"`
	State          string   `json:"state"`
	Contract       string   `json:"contract"`
	Index          string   `json:"index"`
	Owner          string   `json:"owner"`
	AmountLamports string   `json:"amountLamports"`
	Proof          []string `json:"proof"`
}

type Manifest struct {
	Schema         string         `json:"schema"`
	Policy         string         `json:"policy"`
	NativeChainID  string         `json:"native_chain_id"`
	ChainID        string         `json:"chain_id"`
	Program        string         `json:"program"`
	State          string         `json:"state"`
	Contract       string         `json:"contract"`
	Campaign       string         `json:"campaign"`
	Expiry         string         `json:"expiry"`
	Root           string         `json:"merkle_root"`
	BudgetLamports string         `json:"budgetLamports"`
	BudgetWei      string         `json:"budgetWei"`
	Tree           string         `json:"tree"`
	Allocations    []Allocation   `json:"allocations"`
	ClaimPayloads  []ClaimPayload `json:"claimPayloads"`
}

// ReadAllocations accepts one strict JSON array. JSON integers and decimal
// strings are exact; fractions, exponents, unknown/duplicate fields are errors.
func ReadAllocations(reader io.Reader) ([]InputAllocation, error) {
	data, err := io.ReadAll(io.LimitReader(reader, MaxInputBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > MaxInputBytes || !utf8.Valid(data) {
		return nil, fmt.Errorf("airdrop: input is too large or not UTF-8")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	token, err := decoder.Token()
	if err != nil || token != json.Delim('[') {
		return nil, fmt.Errorf("airdrop: input must be a JSON array")
	}
	var entries []InputAllocation
	for decoder.More() {
		if len(entries) >= MaxAllocations {
			return nil, fmt.Errorf("airdrop: at most %d allocations", MaxAllocations)
		}
		token, err := decoder.Token()
		if err != nil || token != json.Delim('{') {
			return nil, fmt.Errorf("airdrop: every allocation must be an object")
		}
		entry := InputAllocation{}
		seen := map[string]bool{}
		for decoder.More() {
			fieldToken, err := decoder.Token()
			if err != nil {
				return nil, err
			}
			field, ok := fieldToken.(string)
			if !ok || (field != "owner" && field != "amountLamports") || seen[field] {
				return nil, fmt.Errorf("airdrop: unknown or duplicate allocation field %q", field)
			}
			seen[field] = true
			var value any
			if err := decoder.Decode(&value); err != nil {
				return nil, err
			}
			if field == "owner" {
				text, ok := value.(string)
				if !ok {
					return nil, fmt.Errorf("airdrop: owner must be a public address string")
				}
				entry.Owner = text
			} else {
				switch amount := value.(type) {
				case string:
					entry.AmountLamports = amount
				case json.Number:
					entry.AmountLamports = amount.String()
				default:
					return nil, fmt.Errorf("airdrop: amountLamports must be an exact positive decimal integer")
				}
				if _, err := positiveUint64(entry.AmountLamports); err != nil {
					return nil, err
				}
			}
		}
		token, err = decoder.Token()
		if err != nil || token != json.Delim('}') || !seen["owner"] || !seen["amountLamports"] {
			return nil, fmt.Errorf("airdrop: owner and amountLamports are both required")
		}
		entries = append(entries, entry)
	}
	token, err = decoder.Token()
	if err != nil || token != json.Delim(']') {
		return nil, fmt.Errorf("airdrop: malformed allocation array")
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, fmt.Errorf("airdrop: input must contain exactly one JSON value")
	}
	if len(entries) == 0 {
		return nil, fmt.Errorf("airdrop: allocation list is empty")
	}
	return entries, nil
}

func Build(request Request, inputs []InputAllocation) (Manifest, error) {
	if request.NativeChainID == "" || request.NativeChainID != strings.TrimSpace(request.NativeChainID) || len(request.NativeChainID) > 256 || !utf8.ValidString(request.NativeChainID) {
		return Manifest{}, fmt.Errorf("airdrop: exact native chain_id is required")
	}
	for _, character := range request.NativeChainID {
		if character < 0x20 || character == 0x7f {
			return Manifest{}, fmt.Errorf("airdrop: control character in native chain_id")
		}
	}
	program, err := parseNativeAddress(request.Program, false)
	if err != nil {
		return Manifest{}, fmt.Errorf("airdrop program: %w", err)
	}
	state, err := parseNativeAddress(request.State, false)
	if err != nil {
		return Manifest{}, fmt.Errorf("airdrop state: %w", err)
	}
	if program == state {
		return Manifest{}, fmt.Errorf("airdrop: program and state must differ")
	}
	contractBytes, err := strictHex(request.ExpectedContract, 20)
	if err != nil {
		return Manifest{}, err
	}
	contract := common.BytesToAddress(contractBytes)
	if contract == (common.Address{}) {
		return Manifest{}, fmt.Errorf("airdrop: expectedContract cannot be zero")
	}
	campaignBytes, err := strictHex(request.Campaign, 32)
	if err != nil {
		return Manifest{}, err
	}
	campaign := common.BytesToHash(campaignBytes)
	if campaign == (common.Hash{}) {
		return Manifest{}, fmt.Errorf("airdrop: campaign cannot be zero")
	}
	expiry, err := positiveUint64(request.Expiry)
	if err != nil {
		return Manifest{}, fmt.Errorf("airdrop expiry: %w", err)
	}
	if len(inputs) == 0 || len(inputs) > MaxAllocations {
		return Manifest{}, fmt.Errorf("airdrop: allocation count must be between 1 and %d", MaxAllocations)
	}
	chainID := vm.EVMChainID(request.NativeChainID, vm.Address(program), vm.Address(state))
	manifest := Manifest{Schema: Schema, Policy: Policy, NativeChainID: request.NativeChainID, ChainID: "0x" + chainID.Text(16), Program: program.String(), State: state.String(), Contract: strings.ToLower(contract.Hex()), Campaign: campaign.Hex(), Expiry: strconv.FormatUint(expiry, 10), Tree: "input-order leaves; sorted keccak256 pairs; odd node promoted unchanged; double-hashed ABI leaf", Allocations: make([]Allocation, len(inputs)), ClaimPayloads: make([]ClaimPayload, len(inputs))}
	seen := map[structure.PublicKey]bool{}
	leaves := make([]common.Hash, len(inputs))
	var budget uint64
	for index, entry := range inputs {
		owner, err := parseNativeAddress(entry.Owner, true)
		if err != nil {
			return Manifest{}, fmt.Errorf("airdrop owner at index %d: %w", index, err)
		}
		if owner == program || owner == state || seen[owner] {
			return Manifest{}, fmt.Errorf("airdrop: duplicate owner or owner aliases program/state at index %d", index)
		}
		seen[owner] = true
		amount, err := positiveUint64(entry.AmountLamports)
		if err != nil {
			return Manifest{}, fmt.Errorf("airdrop amount at index %d: %w", index, err)
		}
		if amount > math.MaxUint64-budget {
			return Manifest{}, fmt.Errorf("airdrop: total budget exceeds uint64")
		}
		budget += amount
		leaves[index] = Leaf(chainID, contract, campaign, uint64(index), vm.EVMCallerAddress(vm.Address(owner)), amount, expiry)
		manifest.Allocations[index] = Allocation{Index: strconv.Itoa(index), Owner: "T" + owner.String(), AmountLamports: strconv.FormatUint(amount, 10), Proof: []string{}}
	}
	if budget > MaxBudgetLamports {
		return Manifest{}, fmt.Errorf("airdrop: total budget exceeds first-round policy maximum %d lamports (1000000 SFAST)", MaxBudgetLamports)
	}
	root, proofs := merkle(leaves)
	manifest.Root, manifest.BudgetLamports = root.Hex(), strconv.FormatUint(budget, 10)
	manifest.BudgetWei = new(big.Int).Mul(new(big.Int).SetUint64(budget), big.NewInt(1_000_000_000)).String()
	for index, proof := range proofs {
		allocation := &manifest.Allocations[index]
		for _, hash := range proof {
			allocation.Proof = append(allocation.Proof, hash.Hex())
		}
		manifest.ClaimPayloads[index] = ClaimPayload{Type: "superfast_airdrop_claim", Version: 1, Program: manifest.Program, State: manifest.State, Contract: manifest.Contract, Index: allocation.Index, Owner: allocation.Owner, AmountLamports: allocation.AmountLamports, Proof: append([]string{}, allocation.Proof...)}
	}
	return manifest, nil
}

// Leaf matches SuperfastNativeAirdrop.leafHash and wallet.airdropLeaf exactly.
func Leaf(chainID *big.Int, contract common.Address, campaign common.Hash, index uint64, recipient common.Address, amountLamports, expiry uint64) common.Hash {
	data := append([]byte(nil), crypto.Keccak256([]byte("superfast.native.airdrop.leaf.v1"))...)
	amountWei := new(big.Int).Mul(new(big.Int).SetUint64(amountLamports), big.NewInt(1_000_000_000))
	for _, word := range [][]byte{chainID.Bytes(), contract.Bytes(), campaign.Bytes(), new(big.Int).SetUint64(index).Bytes(), recipient.Bytes(), amountWei.Bytes(), new(big.Int).SetUint64(expiry).Bytes()} {
		data = append(data, common.LeftPadBytes(word, 32)...)
	}
	return crypto.Keccak256Hash(crypto.Keccak256(data))
}

func Verify(leaf common.Hash, proof []common.Hash, root common.Hash) bool {
	if len(proof) > 64 {
		return false
	}
	for _, sibling := range proof {
		leaf = parent(leaf, sibling)
	}
	return leaf == root
}

func parent(a, b common.Hash) common.Hash {
	if bytes.Compare(a[:], b[:]) > 0 {
		a, b = b, a
	}
	return crypto.Keccak256Hash(a[:], b[:])
}

func merkle(leaves []common.Hash) (common.Hash, [][]common.Hash) {
	levels := [][]common.Hash{append([]common.Hash(nil), leaves...)}
	for len(levels[len(levels)-1]) > 1 {
		current := levels[len(levels)-1]
		next := make([]common.Hash, 0, (len(current)+1)/2)
		for index := 0; index < len(current); index += 2 {
			if index+1 < len(current) {
				next = append(next, parent(current[index], current[index+1]))
			} else {
				next = append(next, current[index])
			}
		}
		levels = append(levels, next)
	}
	proofs := make([][]common.Hash, len(leaves))
	for index := range leaves {
		position := index
		for _, level := range levels[:len(levels)-1] {
			sibling := position ^ 1
			if sibling < len(level) {
				proofs[index] = append(proofs[index], level[sibling])
			}
			position /= 2
		}
	}
	return levels[len(levels)-1][0], proofs
}

var unsignedDecimal = regexp.MustCompile(`^[1-9][0-9]*$`)

func positiveUint64(value string) (uint64, error) {
	if len(value) > 20 || !unsignedDecimal.MatchString(value) {
		return 0, fmt.Errorf("expected positive uint64 decimal integer without sign, fraction or exponent")
	}
	amount, err := strconv.ParseUint(value, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("amount exceeds uint64")
	}
	return amount, nil
}

func strictHex(value string, size int) ([]byte, error) {
	if !strings.HasPrefix(value, "0x") || len(value) != 2+2*size {
		return nil, fmt.Errorf("airdrop: expected 0x-prefixed %d-byte hex value", size)
	}
	decoded, err := hex.DecodeString(value[2:])
	if err != nil {
		return nil, fmt.Errorf("airdrop: invalid hexadecimal value")
	}
	return decoded, nil
}

// Match the wallet's normalizeRawOrSystemAddress: strip T only when its body is
// itself a full 32-byte base58 key. A raw key merely beginning with T is retained.
func parseNativeAddress(value string, owner bool) (structure.PublicKey, error) {
	if value == "" || value != strings.TrimSpace(value) || len(value) > 64 {
		return structure.PublicKey{}, fmt.Errorf("invalid native public address")
	}
	if (value[0] == 'T' || value[0] == 'Z') && len(value) >= 33 {
		body, err := structure.PublicKeyFromBase58(value[1:])
		if err == nil {
			if value[0] == 'Z' {
				return structure.PublicKey{}, fmt.Errorf("transparent T address or raw public key required")
			}
			value = body.String()
		}
	}
	key, err := structure.PublicKeyFromBase58(value)
	if err != nil || key.IsZero() {
		return structure.PublicKey{}, fmt.Errorf("invalid or zero native public key")
	}
	if owner && (structure.IsConsensusReservedAddress(key) || structure.IsTreasuryBudgetAddress(key)) {
		return structure.PublicKey{}, fmt.Errorf("owner cannot be a protocol-reserved address")
	}
	return key, nil
}
