package txpool

import (
	"errors"
	"fmt"
	"sync"
	"testing"

	"superfast-node/structure"
)

type failingStore struct {
	putErr, deleteErr error
	puts, deletes     int
}

func (s *failingStore) Put(_ string, _ structure.Transaction) error { s.puts++; return s.putErr }
func (s *failingStore) Delete(_ []string) error                     { s.deletes++; return s.deleteErr }
func poolTransaction(n int) structure.Transaction {
	var sig structure.Signature
	sig[0], sig[1] = byte(n), byte(n>>8)
	var key structure.PublicKey
	key[0] = 1
	return structure.Transaction{Signatures: []structure.Signature{sig}, Message: structure.SuperfastMessage{Header: structure.MessageHeader{NumRequiredSignatures: 1}, AccountKeys: []structure.PublicKey{key}, RecentBlockhash: structure.Hash{1}, Instructions: []structure.CompiledInstruction{{ProgramIDIndex: 0, Data: []byte{1, 2, 3}}}}, Fee: uint64(n % 7), SubmitTime: int64(n)}
}
func TestPoolPublishesOnlyAfterDurableAdmissionAndRemoval(t *testing.T) {
	failure := errors.New("disk unavailable")
	store := &failingStore{putErr: failure}
	p := New(10, 1<<20, store)
	tx := poolTransaction(1)
	id, _ := tx.TxIDString()
	if added, err := p.Add(tx); added || !errors.Is(err, failure) || p.Len() != 0 || p.Bytes() != 0 {
		t.Fatal("published failed write", added, err)
	}
	store.putErr = nil
	if added, err := p.Add(tx); !added || err != nil {
		t.Fatal(added, err)
	}
	before := p.Bytes()
	if added, err := p.Add(tx); added || err != nil || store.puts != 2 {
		t.Fatal("duplicate persisted", added, err, store.puts)
	}
	store.deleteErr = failure
	if err := p.Remove([]string{id, id}); !errors.Is(err, failure) {
		t.Fatal(err)
	}
	if p.Len() != 1 || p.Bytes() != before {
		t.Fatal("removed before durable delete")
	}
	store.deleteErr = nil
	if err := p.Remove([]string{id, id}); err != nil {
		t.Fatal(err)
	}
	if p.Len() != 0 || p.Bytes() != 0 {
		t.Fatal("removal left stale index")
	}
}
func TestPoolSnapshotsDoNotCorruptHeapOrExposeMutableState(t *testing.T) {
	p := New(100, 1<<20, nil)
	for i := 1; i < 80; i++ {
		if _, err := p.Add(poolTransaction(i)); err != nil {
			t.Fatal(err)
		}
	}
	for round := 0; round < 40; round++ {
		snapshot := p.Snapshot()
		for i := 1; i < len(snapshot); i++ {
			if snapshot[i-1].Fee < snapshot[i].Fee {
				t.Fatal("incorrect priority")
			}
		}
		for _, tx := range snapshot {
			id, _ := tx.TxIDString()
			tx.Message.Instructions[0].Data[0] = 255
			stored, ok := p.Get(id)
			if !ok || stored.Message.Instructions[0].Data[0] != 1 {
				t.Fatal("mutable alias escaped")
			}
		}
		id, _ := snapshot[len(snapshot)/2].TxIDString()
		if err := p.Remove([]string{id}); err != nil {
			t.Fatal(err)
		}
		if _, ok := p.Get(id); ok {
			t.Fatal("removed wrong heap entry")
		}
		for i, e := range p.order {
			if e.index != i || p.items[e.id] != e {
				t.Fatalf("heap index corrupted at %d", i)
			}
		}
	}
}
func TestPoolConcurrentDuplicateAndByteBudget(t *testing.T) {
	tx := poolTransaction(1)
	wire, _ := tx.MarshalBinary()
	p := New(10, int64(len(wire)), nil)
	var wg sync.WaitGroup
	errorsOut := make(chan error, 32)
	for i := 0; i < 32; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := p.Add(tx); err != nil {
				errorsOut <- err
			}
		}()
	}
	wg.Wait()
	close(errorsOut)
	for err := range errorsOut {
		t.Fatal(err)
	}
	if p.Len() != 1 || p.Bytes() != int64(len(wire)) {
		t.Fatal("duplicate consumed capacity")
	}
	if _, err := p.Add(poolTransaction(2)); !errors.Is(err, ErrFull) {
		t.Fatal("byte budget not enforced", fmt.Sprint(err))
	}
}
