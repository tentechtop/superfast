package pebble

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// The child exits without Close/Flush after a synced batch acknowledgement.
// This exercises WAL recovery with the larger bounded memtables, rather than
// relying on graceful Close to flush all pending data into SST files.
func TestSyncedBatchSurvivesAbruptExit(t *testing.T) {
	const variable = "SFAST_TEST_PEBBLE_WAL_RECOVERY_DIRECTORY"
	if path := os.Getenv(variable); path != "" {
		engine := NewEngineWithSyncWrites(true)
		if err := engine.Open(path, true); err != nil {
			panic(err)
		}
		batch, err := engine.NewBatch()
		if err != nil {
			panic(err)
		}
		for i := 0; i < 2048; i++ {
			if err = batch.Set([]byte(fmt.Sprintf("atomic/%04d", i)), bytes.Repeat([]byte{byte(i)}, 1024)); err != nil {
				panic(err)
			}
		}
		if err = batch.Delete([]byte("deleted")); err != nil {
			panic(err)
		}
		if err = batch.Set([]byte("overwritten"), []byte("new")); err != nil {
			panic(err)
		}
		if err = batch.Commit(); err != nil {
			panic(err)
		}
		os.Exit(23)
	}
	path := filepath.Join(t.TempDir(), "isolated-wal")
	engine := NewEngineWithSyncWrites(true)
	if err := engine.Open(path, true); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"deleted", "overwritten"} {
		if err := engine.Set([]byte(key), []byte("old")); err != nil {
			t.Fatal(err)
		}
	}
	if err := engine.Close(); err != nil {
		t.Fatal(err)
	}
	binary, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	child := exec.CommandContext(ctx, binary, "-test.run=^TestSyncedBatchSurvivesAbruptExit$")
	child.Env = append(os.Environ(), variable+"="+path)
	output, err := child.CombinedOutput()
	if exit, ok := err.(*exec.ExitError); !ok || exit.ExitCode() != 23 {
		t.Fatalf("child failed before synced acknowledgement: %v %s", err, output)
	}
	if err = engine.Open(path, true); err != nil {
		t.Fatal(err)
	}
	defer engine.Close()
	for i := 0; i < 2048; i++ {
		value, err := engine.Get([]byte(fmt.Sprintf("atomic/%04d", i)))
		if err != nil || !bytes.Equal(value, bytes.Repeat([]byte{byte(i)}, 1024)) {
			t.Fatalf("synced record %d lost: %v", i, err)
		}
	}
	if _, err = engine.Get([]byte("deleted")); !engine.IsNotFound(err) {
		t.Fatalf("deleted record recovered: %v", err)
	}
	if value, err := engine.Get([]byte("overwritten")); err != nil || string(value) != "new" {
		t.Fatalf("overwrite lost: %q %v", value, err)
	}
}
