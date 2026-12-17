package vmprogram

import (
	"testing"

	"superfast-node/structure"
)

func testAccount(t *testing.T, lamports uint64, data []byte, owner structure.PublicKey, executable bool) structure.Account {
	t.Helper()
	account, err := structure.NewAccount(lamports, data, owner, executable, 0)
	if err != nil {
		t.Fatalf("NewAccount() error = %v", err)
	}
	return account
}

func testPublicKey(seed byte) structure.PublicKey {
	var publicKey structure.PublicKey
	for index := range publicKey {
		publicKey[index] = seed + byte(index)
	}
	return publicKey
}

func cloneStructureAccounts(accounts map[structure.PublicKey]structure.Account) map[structure.PublicKey]structure.Account {
	cloned := make(map[structure.PublicKey]structure.Account, len(accounts))
	for address, account := range accounts {
		cloned[address] = account.Clone()
	}
	return cloned
}
