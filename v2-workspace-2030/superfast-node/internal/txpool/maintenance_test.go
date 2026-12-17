package txpool

import "testing"

func TestMaintenanceMetadataIsOwnedAndRemovalVisible(t *testing.T) {
	p := New(16, 1<<20, nil)
	// Pool ownership fixture; cryptographic admission is tested by the host.
	tx := poolTransaction(1)
	if _, err := p.Add(tx); err != nil {
		t.Fatal(err)
	}
	id, _ := tx.TxIDString()
	entries := p.MaintenanceSnapshot()
	if len(entries) != 1 || entries[0].ID != id || entries[0].SubmitTime != tx.SubmitTime || !p.Contains(id) {
		t.Fatal("metadata mismatch")
	}
	entries[0].SubmitTime = -1
	if p.MaintenanceSnapshot()[0].SubmitTime != tx.SubmitTime {
		t.Fatal("metadata aliases pool")
	}
	if err := p.Remove([]string{id}); err != nil {
		t.Fatal(err)
	}
	if p.Contains(id) || len(p.MaintenanceSnapshot()) != 0 {
		t.Fatal("removed metadata remains")
	}
}
