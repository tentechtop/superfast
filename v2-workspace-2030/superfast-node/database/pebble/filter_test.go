package pebble

import "testing"

func TestFiltersPreserveSnapshotsDeletionAndReopen(t *testing.T) {
	path := t.TempDir()
	e := NewEngineWithSyncWrites(true)
	if err := e.Open(path, true); err != nil {
		t.Fatal(err)
	}
	if err := e.Set([]byte("existing"), []byte("value")); err != nil {
		t.Fatal(err)
	}
	if err := e.Flush(); err != nil {
		t.Fatal(err)
	}
	snapshot, err := e.NewSnapshot()
	if err != nil {
		t.Fatal(err)
	}
	if _, err = snapshot.Get([]byte("new")); !snapshot.IsNotFound(err) {
		t.Fatalf("initial missing: %v", err)
	}
	if err = e.Set([]byte("new"), []byte("new-value")); err != nil {
		t.Fatal(err)
	}
	if err = e.Delete([]byte("existing")); err != nil {
		t.Fatal(err)
	}
	if err = e.Flush(); err != nil {
		t.Fatal(err)
	}
	if value, err := snapshot.Get([]byte("existing")); err != nil || string(value) != "value" {
		t.Fatalf("snapshot lost prior value: %q %v", value, err)
	}
	if _, err = snapshot.Get([]byte("new")); !snapshot.IsNotFound(err) {
		t.Fatalf("snapshot leaked later insert: %v", err)
	}
	if err = snapshot.Close(); err != nil {
		t.Fatal(err)
	}
	if err = e.Close(); err != nil {
		t.Fatal(err)
	}
	if err = e.Open(path, true); err != nil {
		t.Fatal(err)
	}
	defer e.Close()
	if _, err = e.Get([]byte("existing")); !e.IsNotFound(err) {
		t.Fatalf("deleted record resurrected: %v", err)
	}
	if value, err := e.Get([]byte("new")); err != nil || string(value) != "new-value" {
		t.Fatalf("filtered hit lost: %q %v", value, err)
	}
}
