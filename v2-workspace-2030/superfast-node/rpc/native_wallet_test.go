package rpc

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"
	"superfast-node/structure"
	"testing"
)

type nativeWalletTestBackend struct {
	testLedgerBackend
	accounts map[string]AccountInfoResult
}

func (b nativeWalletTestBackend) GetAccountInfo(_ context.Context, address string) (AccountInfoResult, error) {
	return b.accounts[address], nil
}

func TestNativeWalletReadOnlyEstimates(t *testing.T) {
	fromKey, _ := structure.KeyPairFromSeed([]byte(strings.Repeat("a", 32)))
	toKey, _ := structure.KeyPairFromSeed([]byte(strings.Repeat("b", 32)))
	from, to := fromKey.PublicKey.String(), toKey.PublicKey.String()
	reserve, _ := structure.MinimumBalanceForRentExemption(0)
	for _, tc := range []struct {
		name        string
		balance     uint64
		destination uint64
		amount      string
		allowed     bool
		invalid     bool
	}{
		{"existing one lamport", 10000000, reserve, "1", true, false},
		{"new below rent", 10000000, 0, "1", false, false},
		{"new rent", 10000000, 0, strconv.FormatUint(reserve, 10), true, false},
		{"fees missing", reserve + 1, reserve, "1", false, false},
		{"large precision", 10000000000000000000, reserve, "9007199254740993", true, false},
		{"destination overflow", 10000000, ^uint64(0), "1", false, false},
		{"uint64 overflow", 10000000, reserve, "18446744073709551616", false, true},
		{"negative", 10000000, reserve, "-1", false, true},
		{"exponent", 10000000, reserve, "1e3", false, true},
		{"noncanonical", 10000000, reserve, "01", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := nativeWalletTestBackend{accounts: map[string]AccountInfoResult{from: {Address: from, Exists: true, Lamports: strconv.FormatUint(tc.balance, 10), Owner: structure.DefaultBuiltinProgramIDs.System.String()}, to: {Address: to, Exists: tc.destination > 0, Lamports: strconv.FormatUint(tc.destination, 10), Owner: structure.DefaultBuiltinProgramIDs.System.String()}}}
			raw, _ := json.Marshal([]string{from, to, tc.amount})
			value, e := nativeWalletHandler(b, true)(context.Background(), raw)
			if tc.invalid {
				if e == nil {
					t.Fatal("invalid amount accepted")
				}
				return
			}
			if e != nil {
				t.Fatal(e)
			}
			result := value.(NativeTransferEstimate)
			if result.Allowed != tc.allowed {
				t.Fatalf("estimate %+v", result)
			}
			if result.Fee == "0" {
				t.Fatalf("compute fee missing: %s", result.Fee)
			}
			if b.accounts[from].Lamports != strconv.FormatUint(tc.balance, 10) {
				t.Fatal("estimate mutated account")
			}
		})
	}
}

func TestNativeWalletRejectsNonWalletAndExtraParameters(t *testing.T) {
	kp, _ := structure.KeyPairFromSeed([]byte(strings.Repeat("c", 32)))
	from := kp.PublicKey.String()
	b := nativeWalletTestBackend{accounts: map[string]AccountInfoResult{from: {Address: from, Exists: true, Lamports: "10000000", Owner: structure.DefaultBuiltinProgramIDs.Stake.String()}}}
	raw, _ := json.Marshal([]string{from})
	value, e := nativeWalletHandler(b, false)(context.Background(), raw)
	if e != nil {
		t.Fatal(e)
	}
	if result := value.(NativeWalletState); result.Transferable || result.Spendable != "0" {
		t.Fatal(result)
	}
	for _, params := range []string{`[]`, `["invalid"]`, `["` + from + `","extra"]`} {
		if _, e := nativeWalletHandler(b, false)(context.Background(), json.RawMessage(params)); e == nil {
			t.Fatal("invalid params accepted")
		}
	}
}
