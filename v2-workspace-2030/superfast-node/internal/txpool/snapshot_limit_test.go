package txpool

import "testing"

func TestSnapshotExcludingAncestorsStillFillsPrefixAndPreservesPool(t *testing.T) {
	p := New(16, 1<<20, nil)
	for i := 1; i <= 4; i++ {
		if _, err := p.Add(poolTransaction(i)); err != nil {
			t.Fatal(err)
		}
	}
	excluded := map[string]struct{}{}
	for _, i := range []int{3, 4} {
		id, _ := poolTransaction(i).TxIDString()
		excluded[id] = struct{}{}
	}
	selected := p.SnapshotExcluding(2, excluded)
	if len(selected) != 2 || p.Len() != 4 {
		t.Fatal("excluded ancestors consumed prefix capacity or were removed")
	}
	for _, tx := range selected {
		id, _ := tx.TxIDString()
		if _, bad := excluded[id]; bad {
			t.Fatal("ancestor remained in selected prefix")
		}
	}
}

func TestLimitedSnapshotKeepsPriorityAndOwnership(t *testing.T) {
	pool := New(100, 1<<20, nil)
	for i := 1; i <= 80; i++ {
		if _, err := pool.Add(poolTransaction(i)); err != nil {
			t.Fatal(err)
		}
	}
	full := pool.Snapshot()
	for _, limit := range []int{0, 1, 17, 500} {
		prefix := pool.SnapshotLimit(limit)
		if len(prefix) != min(limit, len(full)) {
			t.Fatal("limited snapshot has wrong length")
		}
		for i, tx := range prefix {
			got, _ := tx.TxIDString()
			want, _ := full[i].TxIDString()
			if got != want {
				t.Fatal("limited snapshot reordered priority")
			}
			prefix[i].Message.Instructions[0].Data[0] = 99
		}
	}
	for _, tx := range pool.Snapshot() {
		if tx.Message.Instructions[0].Data[0] != 1 {
			t.Fatal("limited snapshot leaked mutable data")
		}
	}
}
