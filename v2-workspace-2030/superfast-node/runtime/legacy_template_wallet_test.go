package runtime_test

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"superfast-node/structure"
	"testing"
)

// Historical signed fixtures now test the production EVM-only rejection edge.
// Template arithmetic remains covered by programs/vm library tests.
func assertLegacyWalletFixtureDeploymentRejected(t *testing.T, name string, fundedFields ...string) {
	t.Helper()
	data, err := os.ReadFile("testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		t.Fatal(err)
	}
	accounts := []AddressedAccount{}
	for _, field := range fundedFields {
		var text string
		if err := json.Unmarshal(raw[field], &text); err != nil {
			t.Fatal(err)
		}
		key, err := structure.PublicKeyFromBase58(text)
		if err != nil {
			t.Fatal(err)
		}
		accounts = append(accounts, newSimulationAccount(t, key, 200_000_000_000, DefaultBuiltinProgramIDs.System, false))
	}
	var steps []struct {
		Label, Transaction string
		Slot               uint64
	}
	stepData, exists := raw["steps"]
	if !exists {
		stepData = raw["Steps"]
	}
	if err := json.Unmarshal(stepData, &steps); err != nil {
		t.Fatal(err)
	}
	if len(steps) == 0 {
		t.Fatal("fixture has no signed deployment")
	}
	wire, err := base64.StdEncoding.DecodeString(steps[0].Transaction)
	if err != nil {
		t.Fatal(err)
	}
	tx, err := structure.UnmarshalTransactionBinary(wire)
	if err != nil {
		t.Fatal(err)
	}
	slot := steps[0].Slot
	if slot == 0 {
		slot = 240
	}
	assertLegacyWalletTransactionRejected(t, tx, accounts, slot)
}
func assertLegacyWalletTransactionRejected(t *testing.T, tx structure.Transaction, accounts []AddressedAccount, slot uint64) {
	t.Helper()
	for _, address := range []PublicKey{DefaultBuiltinProgramIDs.System, DefaultBuiltinProgramIDs.BPFLoader} {
		accounts = append(accounts, newSimulationAccount(t, address, mustMinimumBalance(t, 0), DefaultBuiltinProgramIDs.NativeLoader, true))
	}
	result, err := simulateWithVirtualMachine(t, TransactionSimulationInput{Transaction: tx, Accounts: accounts, BlockhashQueue: newSimulationBlockhashQueue(t, tx.RecentBlockhash, slot), CurrentSlot: slot})
	if err != nil {
		t.Fatal(err)
	}
	if result.Status != TransactionStatusFailed || result.Error == nil || !strings.Contains(result.Error.Error(), "EVM1") {
		t.Fatalf("legacy deployment/call did not reach EVM-only rejection: status=%v error=%v", result.Status, result.Error)
	}
	if result.FeeDetails.TotalFee == 0 {
		t.Fatal("signed rejected transaction did not charge its fee")
	}
	expected := make(map[PublicKey]Account, len(accounts))
	for _, entry := range accounts {
		expected[entry.Address] = entry.Account.Clone()
	}
	payer := tx.Accounts[0].PublicKey
	account := expected[payer]
	account.Lamports -= result.FeeDetails.TotalFee
	expected[payer] = account
	actual := mergeSimulationAccounts(accounts, result.WrittenAccounts)
	for _, entry := range actual {
		prior, exists := expected[entry.Address]
		if exists {
			if !reflect.DeepEqual(prior, entry.Account) {
				t.Fatalf("legacy rejection changed account %s beyond fees", entry.Address)
			}
			delete(expected, entry.Address)
		} else if entry.Account.Lamports != 0 || len(entry.Account.Data) != 0 || entry.Account.Executable || entry.Account.Owner != DefaultBuiltinProgramIDs.System {
			t.Fatalf("legacy rejection left a created/funded account %s", entry.Address)
		}
	}
	if len(expected) != 0 {
		t.Fatal("legacy rejection removed a pre-existing account")
	}
}
