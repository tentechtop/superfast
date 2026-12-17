package vm

import (
	"math/big"
	"math/rand"
	"testing"
)

func TestSupplyRandomizedAccountAliases(t *testing.T) {
	program := testAddress(220)
	for seed := int64(1); seed <= 16; seed++ {
		rng := rand.New(rand.NewSource(seed))
		initial := make([]Account, 0, 16)
		model := make(map[Address]Account)
		for index := 0; index < 8; index++ {
			account := Account{Address: testAddress(byte(221 + index)), Owner: program, Lamports: 3_000_000_000_000_000_000, IsWritable: index != 6}
			if index == 7 {
				account.Owner = testAddress(230)
			}
			initial = append(initial, account, account)
			model[account.Address] = account
		}
		set, err := NewAccountSet(program, initial, 0)
		if err != nil {
			t.Fatal(err)
		}
		initialSupply := sequenceVMSupply(model)
		if initialSupply.IsUint64() {
			t.Fatal("fixture does not exercise aggregate overflow")
		}
		for step := 0; step < 256; step++ {
			from, to := rng.Intn(len(initial)), rng.Intn(len(initial))
			amount := uint64(rng.Int63n(100_000_000))
			if step%13 == 0 {
				amount = ^uint64(0)
			}
			source, target := model[initial[from].Address], model[initial[to].Address]
			allowed := source.IsWritable && target.IsWritable && source.Owner == program && amount <= source.Lamports &&
				(source.Address == target.Address || target.Lamports <= ^uint64(0)-amount)
			err := set.TransferLamports(from, to, amount)
			if (err == nil) != allowed {
				t.Fatalf("seed=%d step=%d: transfer validation mismatch: %v", seed, step, err)
			}
			if allowed && source.Address != target.Address {
				source.Lamports -= amount
				target.Lamports += amount
				model[source.Address], model[target.Address] = source, target
			}
			actual := make(map[Address]Account)
			for _, account := range set.Snapshot() {
				if account.Lamports != model[account.Address].Lamports {
					t.Fatalf("seed=%d step=%d: stale alias or invalid transfer", seed, step)
				}
				actual[account.Address] = account
			}
			if sequenceVMSupply(actual).Cmp(initialSupply) != 0 {
				t.Fatalf("seed=%d step=%d: native supply changed", seed, step)
			}
		}
	}
}

func sequenceVMSupply(accounts map[Address]Account) *big.Int {
	total := new(big.Int)
	for _, account := range accounts {
		total.Add(total, new(big.Int).SetUint64(account.Lamports))
	}
	return total
}
