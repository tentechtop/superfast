//go:build linux && !android

package accountsignedjournal_test

import (
	"reflect"
	"testing"

	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/internal/protocol/accountplan"
)

func TestDevelopmentIdentityReadOnly(t *testing.T) {
	f := fixture(t)
	for _, row := range f.Scenarios {
		t.Run(row.ID, func(t *testing.T) {
			input := given(t, row.Initial)
			before := input
			before.Accounts = append([]accountplan.Account(nil), input.Accounts...)
			namespace := a32(t, row.NamespaceHex)
			base, journal, err := signedjournal.DevelopmentIdentity(namespace, input)
			if err != nil || base != a32(t, row.InitialState.BaseBootstrapIDHex) || journal != a32(t, row.InitialState.JournalIDHex) {
				t.Fatalf("fixed canonical IDs mismatch: %v", err)
			}
			if !reflect.DeepEqual(input, before) {
				t.Fatal("read-only helper changed caller state")
			}
			for i, j := 0, len(input.Accounts)-1; i < j; i, j = i+1, j-1 {
				input.Accounts[i], input.Accounts[j] = input.Accounts[j], input.Accounts[i]
			}
			b, j, err := signedjournal.DevelopmentIdentity(namespace, input)
			if err != nil || b != base || j != journal {
				t.Fatal("canonical account order changed identity")
			}
			namespace[0] ^= 1
			b, j, err = signedjournal.DevelopmentIdentity(namespace, input)
			if err != nil || b == base || j == journal {
				t.Fatal("namespace did not bind both identities")
			}
			b, j, err = signedjournal.DevelopmentIdentity([32]byte{}, input)
			if err == nil || b != [32]byte{} || j != [32]byte{} {
				t.Fatal("invalid namespace did not clear both values")
			}
			input.Accounts = append(input.Accounts, input.Accounts[0])
			b, j, err = signedjournal.DevelopmentIdentity(namespace, input)
			if err == nil || b != [32]byte{} || j != [32]byte{} {
				t.Fatal("invalid duplicate bootstrap accepted")
			}
		})
	}
}
