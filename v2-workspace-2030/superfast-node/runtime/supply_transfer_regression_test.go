package runtime

import (
	"math/big"
	"testing"

	"superfast-node/structure"
)

func TestSupplySystemTransferToSameAddress(t *testing.T) {
	address := testPublicKey(220)
	for _, balance := range []uint64{100_000_000, ^uint64(0)} {
		account, err := structure.NewAccount(balance, nil, structure.DefaultBuiltinProgramIDs.System, false, 0)
		if err != nil {
			t.Fatal(err)
		}
		accounts := map[structure.PublicKey]structure.Account{address: account}
		before := new(big.Int).SetUint64(balance)
		if err := TransferLamports(address, address, 10, accounts, structure.DefaultRentConfig); err != nil {
			t.Fatal(err)
		}
		if after := new(big.Int).SetUint64(accounts[address].Lamports); after.Cmp(before) != 0 {
			t.Fatalf("self transfer changed native supply: before=%s after=%s", before, after)
		}
	}
}
