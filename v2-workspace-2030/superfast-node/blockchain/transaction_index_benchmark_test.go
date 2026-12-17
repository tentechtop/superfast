package blockchain

import (
	"fmt"
	"testing"

	"superfast-node/database"
	"superfast-node/structure"
)

func benchmarkPersistentIndex(b *testing.B, count int) (*Ledger, string) {
	b.Helper()
	db := openIndexTestDatabase(b, database.EnginePebble)
	var hash structure.Hash
	hash[0] = 1
	operations := make([]database.DBOperation, 0, 128)
	for index := 0; index < count; index++ {
		key := []byte(fmt.Sprintf("benchmark-transaction-%08d", index))
		operations = append(operations, database.NewUpdateOperation(database.TableTxToBlock, key, hash[:]))
		if len(operations) == 128 {
			if err := db.DataTransaction(operations); err != nil {
				b.Fatal(err)
			}
			operations = operations[:0]
		}
	}
	if len(operations) > 0 {
		if err := db.DataTransaction(operations); err != nil {
			b.Fatal(err)
		}
	}
	if err := markTransactionIndexReady(db); err != nil {
		b.Fatal(err)
	}
	return &Ledger{db: db}, fmt.Sprintf("benchmark-transaction-%08d", count/2)
}

func BenchmarkPersistentTransactionIndexLookup(b *testing.B) {
	for _, count := range []int{1000, 100000} {
		b.Run(fmt.Sprint(count), func(b *testing.B) {
			ledger, id := benchmarkPersistentIndex(b, count)
			b.ReportAllocs()
			b.ResetTimer()
			for index := 0; index < b.N; index++ {
				if found, err := ledger.HasCommittedTransaction(id); err != nil || !found {
					b.Fatalf("lookup: %v, %v", found, err)
				}
			}
		})
	}
}

func BenchmarkPersistentTransactionIndexReadyStartup(b *testing.B) {
	for _, count := range []int{1000, 100000} {
		b.Run(fmt.Sprint(count), func(b *testing.B) {
			ledger, _ := benchmarkPersistentIndex(b, count)
			b.ReportAllocs()
			b.ResetTimer()
			for index := 0; index < b.N; index++ {
				if err := ensureCommittedTransactionIndex(ledger.db, Head{Height: uint64(count)}); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
