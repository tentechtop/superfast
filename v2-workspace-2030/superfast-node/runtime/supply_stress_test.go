package runtime_test

import (
	"crypto/ed25519"
	"crypto/sha256"
	"fmt"
	"math"
	"math/big"
	"math/rand"
	"testing"

	"superfast-node/structure"
)

// Fixed, explicitly synthetic signers keep randomized failure cases reproducible.
// Every attempt traverses transaction signing, verification, fees and execution.
func TestSupplyStressSignedTransfersAtomicRollback(t *testing.T) {
	const seeds, steps = 32, 512
	var succeeded, failed, selfTransfers, rolledBack int
	for seed := int64(1); seed <= seeds; seed++ {
		rng := rand.New(rand.NewSource(0x5452414e53464552 + seed))
		keys := make([]PublicKey, 16)
		secrets := make(map[PublicKey][]byte)
		states := make(map[PublicKey]structure.Account)
		for index := range keys {
			syntheticSeed := sha256.Sum256([]byte(fmt.Sprintf("superfast-test-only-supply-stress-%d-%d", seed, index)))
			secret := ed25519.NewKeyFromSeed(syntheticSeed[:])
			key, err := NewPublicKey(secret.Public().(ed25519.PublicKey))
			if err != nil {
				t.Fatal(err)
			}
			keys[index], secrets[key] = key, append([]byte(nil), syntheticSeed[:]...)
			states[key] = newSimulationAccount(t, key, 2_000_000_000_000_000_000, DefaultBuiltinProgramIDs.System, false).Account
		}
		overflowTarget := newTestPublicKey(241)
		states[overflowTarget] = newSimulationAccount(t, overflowTarget, math.MaxUint64-17, DefaultBuiltinProgramIDs.System, false).Account
		states[DefaultBuiltinProgramIDs.System] = newSimulationAccount(t, DefaultBuiltinProgramIDs.System, mustMinimumBalance(t, 0), DefaultBuiltinProgramIDs.NativeLoader, true).Account
		expected := sequenceSupplyTotal(states)
		if expected.IsUint64() {
			t.Fatal("stress fixture must exceed uint64 aggregate balances")
		}
		blockhash := newTestHash(byte(seed))
		for step := 0; step < steps; step++ {
			sourceIndex := rng.Intn(len(keys))
			source, destination := keys[sourceIndex], keys[(sourceIndex+1+rng.Intn(len(keys)-1))%len(keys)]
			amount, writable := uint64(1+rng.Intn(100_000_000)), true
			kind := step % 8
			wantFailure := kind >= 3 && kind <= 6
			switch kind {
			case 0, 1:
				destination = source
				selfTransfers++
			case 3:
				amount = math.MaxUint64
			case 4:
				writable = false
			case 5:
				destination, amount = overflowTarget, 100
			case 7:
				amount = 0
			}
			metas := []AccountMeta{{PublicKey: source, IsSigner: true, IsWritable: true}}
			if source != destination {
				metas = append(metas, AccountMeta{PublicKey: destination, IsWritable: writable})
			}
			metas = append(metas, AccountMeta{PublicKey: DefaultBuiltinProgramIDs.System})
			instruction, err := NewTransferInstruction(TransferParams{Lamports: amount})
			data := mustSystemInstructionBytes(t, instruction, err)
			tx := signedSimulationTransaction(t, metas, []PublicKey{source, destination}, data, blockhash, map[PublicKey][]byte{source: secrets[source]})
			if kind == 6 {
				// The first instruction succeeds; the second must roll back its
				// principal change as well as its own, while retaining exactly one fee.
				instruction, err = NewTransferInstruction(TransferParams{Lamports: math.MaxUint64})
				data = mustSystemInstructionBytes(t, instruction, err)
				indexes, err := AccountIndexMap(metas)
				if err != nil {
					t.Fatal(err)
				}
				compiled, err := CompileInstruction(DefaultBuiltinProgramIDs.System, []PublicKey{source, destination}, data, indexes)
				if err != nil {
					t.Fatal(err)
				}
				tx.Instructions = append(tx.Instructions, compiled)
				tx, err = tx.Sign(map[PublicKey][]byte{source: secrets[source]})
				if err != nil {
					t.Fatal(err)
				}
				rolledBack++
			}
			accounts := make([]AddressedAccount, 0, len(states))
			for address, account := range states {
				accounts = append(accounts, AddressedAccount{Address: address, Account: account})
			}
			beforeSource, beforeDestination := states[source].Lamports, states[destination].Lamports
			result, err := simulateWithDefaultPrograms(t, TransactionSimulationInput{
				Transaction: tx, Accounts: accounts, BlockhashQueue: newSimulationBlockhashQueue(t, blockhash, 1), CurrentSlot: 1,
			})
			if err != nil {
				t.Fatalf("seed=%d step=%d simulator: %v", seed, step, err)
			}
			if (result.Status == TransactionStatusFailed) != wantFailure || result.FeeDetails.TotalFee == 0 {
				t.Fatalf("seed=%d step=%d kind=%d unexpected status=%v error=%v", seed, step, kind, result.Status, result.Error)
			}
			if result.FeeDetails.TotalFee != result.FeeDetails.BurnedFee+result.FeeDetails.ValidatorFee {
				t.Fatal("fee partition created or lost lamports")
			}
			for _, written := range result.WrittenAccounts {
				states[written.Address] = written.Account
			}
			expected.Sub(expected, new(big.Int).SetUint64(result.FeeDetails.TotalFee))
			if actual := sequenceSupplyTotal(states); actual.Cmp(expected) != 0 {
				t.Fatalf("seed=%d step=%d native supply=%s want=%s", seed, step, actual, expected)
			}
			wantSource, wantDestination := beforeSource-result.FeeDetails.TotalFee, beforeDestination
			if !wantFailure && source != destination {
				wantSource -= amount
				wantDestination += amount
			}
			if states[source].Lamports != wantSource || (source != destination && states[destination].Lamports != wantDestination) {
				t.Fatalf("seed=%d step=%d instruction principal or failed-transaction rollback mismatch", seed, step)
			}
			if wantFailure {
				failed++
			} else {
				succeeded++
			}
		}
	}
	t.Logf("fixed seeds=%d signed transactions=%d succeeded=%d rejected=%d self transfers=%d multi-instruction rollback=%d", seeds, seeds*steps, succeeded, failed, selfTransfers, rolledBack)
}
