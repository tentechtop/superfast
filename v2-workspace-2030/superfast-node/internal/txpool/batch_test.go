package txpool

import (
	"errors"
	"testing"

	"superfast-node/structure"
)

type atomicBatchStore struct {
	failingStore
	batches int
	fail    error
}

func (s *atomicBatchStore) PutBatch(transactions []structure.Transaction) error {
	s.batches++
	if len(transactions) > 0 {
		transactions[0].Message.Instructions[0].Data[0] = 255
	}
	return s.fail
}
func TestBatchAdmissionIsAtomicBoundedAndOwnsData(t *testing.T) {
	failure := errors.New("fsync unavailable")
	store := &atomicBatchStore{fail: failure}
	pool := New(3, 1<<20, store)
	txs := []structure.Transaction{poolTransaction(1), poolTransaction(2)}
	if count, err := pool.AddBatch(txs); count != 0 || !errors.Is(err, failure) || pool.Len() != 0 || pool.Bytes() != 0 {
		t.Fatal("failed group became visible", count, err)
	}
	store.fail = nil
	if count, err := pool.AddBatch(txs); count != 2 || err != nil {
		t.Fatal(count, err)
	}
	txs[0].Message.Instructions[0].Data[0] = 77
	for _, tx := range pool.Snapshot() {
		if tx.Message.Instructions[0].Data[0] != 1 {
			t.Fatal("batch store or caller mutated published data")
		}
	}
	before := pool.Bytes()
	if count, err := pool.AddBatch([]structure.Transaction{poolTransaction(3), poolTransaction(4)}); count != 0 || !errors.Is(err, ErrFull) || pool.Len() != 2 || pool.Bytes() != before {
		t.Fatal("oversize group partially published", count, err)
	}
	if store.batches != 2 {
		t.Fatal("capacity rejection reached storage")
	}
	if count, err := pool.AddBatch([]structure.Transaction{poolTransaction(1), poolTransaction(3), poolTransaction(3)}); count != 1 || err != nil {
		t.Fatal("duplicate consumed capacity", count, err)
	}
}
func TestBatchAdmissionNeverFallsBackToPartialWrites(t *testing.T) {
	store := &failingStore{}
	pool := New(10, 1<<20, store)
	if _, err := pool.AddBatch([]structure.Transaction{poolTransaction(1)}); err == nil || store.puts != 0 || pool.Len() != 0 {
		t.Fatal("non-atomic store used")
	}
}
