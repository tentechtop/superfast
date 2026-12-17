package vm

import (
	"bytes"
	"testing"
)

func TestLamportTransfersConserveBalancesAcrossAliases(t *testing.T) {
	program := testAddress(170)
	source := Account{Address: testAddress(171), Owner: program, Lamports: 100, IsWritable: true}
	destination := Account{Address: testAddress(172), Owner: program, Lamports: 20, IsWritable: true}
	set, err := NewAccountSet(program, []Account{source, source, destination}, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, pair := range [][2]int{{0, 0}, {0, 1}, {1, 0}} {
		if err := set.TransferLamports(pair[0], pair[1], 10); err != nil {
			t.Fatal(err)
		}
	}
	if err := set.TransferLamports(0, 2, 10); err != nil {
		t.Fatal(err)
	}
	if err := set.TransferLamports(1, 2, 5); err != nil {
		t.Fatal(err)
	}
	after := set.Snapshot()
	if after[0].Lamports != 85 || after[1].Lamports != 85 || after[2].Lamports != 35 || after[0].Lamports+after[2].Lamports != 120 {
		t.Fatalf("aliased transfers changed total native supply: %+v", after)
	}
	if err := set.TransferLamports(0, 1, 86); err == nil {
		t.Fatal("self-transfer bypassed balance validation")
	}
}

func TestAccountWritesUpdateEveryAlias(t *testing.T) {
	program := testAddress(174)
	account := Account{Address: testAddress(175), Owner: program, Data: []byte{0}, IsWritable: true}
	set, err := NewAccountSet(program, []Account{account, account}, 0)
	if err != nil {
		t.Fatal(err)
	}
	if err := set.WriteData(0, 0, []byte{1}); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(set.Snapshot()[1].Data, []byte{1}) {
		t.Fatal("write left stale alias")
	}
	updated := set.Snapshot()[1]
	updated.Lamports = 7
	if err := set.SetAccount(1, updated); err != nil {
		t.Fatal(err)
	}
	if set.Snapshot()[0].Lamports != 7 {
		t.Fatal("account replacement left stale alias")
	}
	updated.Owner = testAddress(176)
	if err := set.SetFixedProgramAccount(1, updated); err != nil {
		t.Fatal(err)
	}
	if set.Snapshot()[0].Owner != updated.Owner {
		t.Fatal("CPI replacement left stale alias")
	}
}

func TestAccountSetRejectsInconsistentAliases(t *testing.T) {
	account := Account{Address: testAddress(178), IsWritable: true, Lamports: 100}
	for _, mutate := range []func(*Account){
		func(value *Account) { value.Lamports++ },
		func(value *Account) { value.IsWritable = false },
		func(value *Account) { value.IsSigner = true },
		func(value *Account) { value.Owner[0]++ },
	} {
		other := account.Clone()
		mutate(&other)
		if _, err := NewAccountSet(testAddress(179), []Account{account, other}, 0); err == nil {
			t.Fatal("accepted inconsistent alias")
		}
	}
}

func TestAliasReplacementCannotEscalatePermissions(t *testing.T) {
	account := Account{Address: testAddress(180), Owner: testAddress(181)}
	set, err := NewAccountSet(testAddress(182), []Account{account, account}, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, replace := range []func(int, Account) error{set.SetAccount, set.SetFixedProgramAccount} {
		forged := account
		forged.IsSigner, forged.IsWritable = true, true
		if err := replace(0, forged); err != nil {
			t.Fatal(err)
		}
		for _, alias := range set.Snapshot() {
			if alias.IsSigner || alias.IsWritable {
				t.Fatal("alias replacement granted new privilege")
			}
		}
		forged.Lamports = 1
		if err := replace(1, forged); err == nil {
			t.Fatal("read-only alias allowed mutation")
		}
	}
}
