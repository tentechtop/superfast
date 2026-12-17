package storage

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

func TestAtomicBatchAndReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "kv")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Apply([]Mutation{{Key: []byte("a"), Value: []byte("old")}}); err != nil {
		t.Fatal(err)
	}
	// A late malformed operation must not publish the earlier valid operation.
	if err = s.Apply([]Mutation{{Key: []byte("a"), Value: []byte("bad")}, {Key: nil}}); !errors.Is(err, ErrInvalidBatch) {
		t.Fatalf("invalid batch: %v", err)
	}
	v, err := s.Get([]byte("a"))
	if err != nil || string(v) != "old" {
		t.Fatalf("partial write %q %v", v, err)
	}
	v[0] = 'X'
	v, err = s.Get([]byte("a"))
	if err != nil || string(v) != "old" {
		t.Fatal("read aliases database")
	}
	if err = s.Apply([]Mutation{{Key: []byte("a"), Delete: true}, {Key: []byte("b"), Value: []byte("new")}}); err != nil {
		t.Fatal(err)
	}
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Get([]byte("b")); !errors.Is(err, ErrClosed) {
		t.Fatal(err)
	}
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if _, err = s.Get([]byte("a")); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
	v, err = s.Get([]byte("b"))
	if err != nil || string(v) != "new" {
		t.Fatalf("reopen %q %v", v, err)
	}
	if other, err := Open(path); err == nil {
		other.Close()
		t.Fatal("second owner opened database")
	}
}

func TestConcurrentUseAndClose(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "kv"))
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(n int) {
			defer wg.Done()
			for j := 0; j < 20; j++ {
				key := []byte(fmt.Sprintf("public/%d/%d", n, j))
				err := s.Apply([]Mutation{{Key: key, Value: []byte("value")}})
				if err != nil && !errors.Is(err, ErrClosed) {
					t.Error(err)
				}
				_, err = s.Get(key)
				if err != nil && !errors.Is(err, ErrClosed) {
					t.Error(err)
				}
			}
		}(i)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	wg.Wait()
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestDurableAckSurvivesProcessKill(t *testing.T) {
	path := filepath.Join(t.TempDir(), "kv")
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(exe, "-test.run=^TestWriterProcess$", "-test.v")
	cmd.Env = append(os.Environ(), "SUPERFAST_STORAGE_PUBLIC_CHILD="+path)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stderr = os.Stderr
	if err = cmd.Start(); err != nil {
		t.Fatal(err)
	}
	waited := false
	defer func() {
		if !waited {
			cmd.Process.Kill()
			cmd.Wait()
		}
	}()
	ack := make(chan bool, 1)
	go func() {
		scan := bufio.NewScanner(stdout)
		for scan.Scan() {
			if scan.Text() == "SYNC_ACK" {
				ack <- true
				return
			}
		}
		ack <- false
	}()
	select {
	case ok := <-ack:
		if !ok {
			t.Fatal("child exited without durable ACK")
		}
	case <-time.After(20 * time.Second):
		t.Fatal("ACK timeout")
	}
	if err = cmd.Process.Kill(); err != nil {
		t.Fatal(err)
	}
	err = cmd.Wait()
	waited = true
	if err == nil {
		t.Fatal("child was not forcibly stopped")
	}
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for _, key := range []string{"public/head", "public/state"} {
		v, err := s.Get([]byte(key))
		if err != nil || string(v) != "same-batch" {
			t.Fatalf("ACK lost: %s %q %v", key, v, err)
		}
	}
}

func TestWriterProcess(t *testing.T) {
	path := os.Getenv("SUPERFAST_STORAGE_PUBLIC_CHILD")
	if path == "" {
		return
	}
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Apply([]Mutation{{Key: []byte("public/head"), Value: []byte("same-batch")}, {Key: []byte("public/state"), Value: []byte("same-batch")}}); err != nil {
		t.Fatal(err)
	}
	fmt.Println("SYNC_ACK")
	// Parent kills this process only after observing the synchronization ACK.
	for {
		time.Sleep(time.Hour)
	}
}
