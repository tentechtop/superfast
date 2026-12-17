//go:build linux && !android

package durablelog

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func ownerHeader() Header {
	var h Header
	for i := range h.NetworkID {
		h.NetworkID[i] = 0x11
		h.ChainIDLE[i] = 0x22
		h.GenesisHash[i] = 0x33
		h.JournalID[i] = 0x44
	}
	return h
}

func ownerDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	return dir
}

func ownerOpen(t *testing.T, dir string, limits Limits) *Log {
	t.Helper()
	l, err := Open(dir, "journal.bin", ownerHeader(), limits)
	if err != nil {
		t.Fatal(err)
	}
	return l
}

func ownerNoReceipt(t *testing.T, receipt Receipt) {
	t.Helper()
	if _, err := receipt.Sequence(); !errors.Is(err, ErrInvalidReceipt) {
		t.Fatalf("sequence: %v", err)
	}
	if _, err := receipt.Digest(); !errors.Is(err, ErrInvalidReceipt) {
		t.Fatalf("digest: %v", err)
	}
	if _, err := receipt.Payload(); !errors.Is(err, ErrInvalidReceipt) {
		t.Fatalf("payload: %v", err)
	}
}

func TestAppendCopiesAndReopen(t *testing.T) {
	dir := ownerDir(t)
	l := ownerOpen(t, dir, DefaultLimits())
	input := []byte{1, 2, 3}
	receipt, err := l.Append(input)
	if err != nil {
		t.Fatal(err)
	}
	sequence, err := receipt.Sequence()
	if err != nil || sequence != 1 {
		t.Fatalf("sequence %d: %v", sequence, err)
	}
	digest, err := receipt.Digest()
	if err != nil || digest == [32]byte{} {
		t.Fatalf("digest: %v", err)
	}
	input[0] = 9
	payload, err := receipt.Payload()
	if err != nil || !bytes.Equal(payload, []byte{1, 2, 3}) {
		t.Fatalf("receipt copy: %x %v", payload, err)
	}
	payload[0] = 8
	records, err := l.Records()
	if err != nil || len(records) != 1 {
		t.Fatalf("records: %v", err)
	}
	if records[0].Sequence() != 1 || records[0].Digest() != digest {
		t.Fatal("record identity")
	}
	copyPayload := records[0].Payload()
	copyPayload[0] = 7
	records[0] = Record{}
	again, err := l.Records()
	if err != nil || !bytes.Equal(again[0].Payload(), []byte{1, 2, 3}) {
		t.Fatalf("records copy: %v", err)
	}
	if _, err := l.Append(nil); err != nil {
		t.Fatal(err)
	}
	if err := l.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := l.Records(); !errors.Is(err, ErrClosed) {
		t.Fatalf("closed records: %v", err)
	}
	if err := l.Close(); !errors.Is(err, ErrClosed) {
		t.Fatalf("duplicate close: %v", err)
	}
	l = ownerOpen(t, dir, DefaultLimits())
	defer l.Close()
	replayed, err := l.Records()
	if err != nil || len(replayed) != 2 || replayed[1].Sequence() != 2 || len(replayed[1].Payload()) != 0 {
		t.Fatalf("replay: %v", err)
	}
	if replayed[0].Digest() != digest {
		t.Fatal("changed digest")
	}
	third, err := l.Append([]byte{4})
	if err != nil {
		t.Fatal(err)
	}
	if sequence, err := third.Sequence(); err != nil || sequence != 3 {
		t.Fatalf("reopen sequence: %d %v", sequence, err)
	}
	retained, err := receipt.Payload()
	if err != nil || !bytes.Equal(retained, []byte{1, 2, 3}) {
		t.Fatalf("retained receipt: %v", err)
	}
	ownerNoReceipt(t, Receipt{})
}

func TestLimitValidationAndExactBudgets(t *testing.T) {
	cases := []struct {
		name   string
		limits Limits
	}{
		{"zero-payload", Limits{0, 1, 138}},
		{"large-payload", Limits{maxPayload + 1, 1, 138}},
		{"zero-records", Limits{1, 0, 138}},
		{"large-records", Limits{1, maxRecords + 1, 138}},
		{"small-header", Limits{1, 1, HeaderSize - 1}},
		{"large-file", Limits{1, 1, maxLogBytes + 1}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dir := ownerDir(t)
			if _, err := Open(dir, "journal.bin", ownerHeader(), tc.limits); !errors.Is(err, ErrLimits) {
				t.Fatalf("limits: %v", err)
			}
			if _, err := os.Stat(filepath.Join(dir, "journal.bin")); !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("created on invalid limits: %v", err)
			}
		})
	}
	t.Run("header-only", func(t *testing.T) {
		l := ownerOpen(t, ownerDir(t), Limits{1, 1, HeaderSize})
		defer l.Close()
		receipt, err := l.Append(nil)
		if !errors.Is(err, ErrLimits) {
			t.Fatalf("header budget: %v", err)
		}
		ownerNoReceipt(t, receipt)
	})
	t.Run("exact-file-and-payload", func(t *testing.T) {
		l := ownerOpen(t, ownerDir(t), Limits{3, 2, HeaderSize + RecordOverhead + 3})
		defer l.Close()
		if _, err := l.Append([]byte{1, 2, 3, 4}); !errors.Is(err, ErrLimits) {
			t.Fatalf("payload budget: %v", err)
		}
		if _, err := l.Append([]byte{1, 2, 3}); err != nil {
			t.Fatal(err)
		}
		if _, err := l.Append(nil); !errors.Is(err, ErrLimits) {
			t.Fatalf("file budget: %v", err)
		}
		if _, err := l.Records(); err != nil {
			t.Fatal("validation poisoned instance", err)
		}
	})
	t.Run("exact-records", func(t *testing.T) {
		l := ownerOpen(t, ownerDir(t), Limits{1, 2, 1024})
		defer l.Close()
		for range 2 {
			if _, err := l.Append(nil); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := l.Append(nil); !errors.Is(err, ErrLimits) {
			t.Fatalf("record budget: %v", err)
		}
		if _, err := l.Records(); err != nil {
			t.Fatal("validation poisoned instance", err)
		}
	})
}

// Faults are injected into a wrapper around an actual open Linux file. They
// verify API ordering/error handling, not kernel power-loss/device behavior.
type ownerFaultFile struct {
	fileOps
	maxWrite                                                int
	writeError, zeroWrite, syncError, statError, closeError bool
	syncCalls                                               int
}

var ownerInjected = errors.New("public-test injected I/O failure")

func (f *ownerFaultFile) WriteAt(data []byte, offset int64) (int, error) {
	if f.zeroWrite {
		return 0, nil
	}
	if f.maxWrite > 0 && len(data) > f.maxWrite {
		data = data[:f.maxWrite]
	}
	n, err := f.fileOps.WriteAt(data, offset)
	if f.writeError && err == nil {
		return n, ownerInjected
	}
	return n, err
}
func (f *ownerFaultFile) Sync() error {
	f.syncCalls++
	if f.syncError {
		return ownerInjected
	}
	return f.fileOps.Sync()
}
func (f *ownerFaultFile) Stat() (os.FileInfo, error) {
	if f.statError {
		return nil, ownerInjected
	}
	return f.fileOps.Stat()
}
func (f *ownerFaultFile) Close() error {
	err := f.fileOps.Close()
	if f.closeError {
		return errors.Join(err, ownerInjected)
	}
	return err
}

func TestCompleteShortWritesSyncBeforeReceipt(t *testing.T) {
	l := ownerOpen(t, ownerDir(t), DefaultLimits())
	defer l.Close()
	f := &ownerFaultFile{fileOps: l.file, maxWrite: 3}
	l.file = f
	receipt, err := l.Append([]byte{1, 2, 3, 4})
	if err != nil {
		t.Fatal(err)
	}
	if f.syncCalls != 1 {
		t.Fatalf("sync before receipt: %d", f.syncCalls)
	}
	if _, err := receipt.Sequence(); err != nil {
		t.Fatal(err)
	}
}

func TestEveryOpenRequiresFileAndDirectorySync(t *testing.T) {
	for _, existing := range []bool{false, true} {
		for _, failAt := range []string{"file", "directory"} {
			name := failAt + "-created"
			if existing {
				name = failAt + "-existing-unacknowledged"
			}
			t.Run(name, func(t *testing.T) {
				dir := ownerDir(t)
				if existing {
					// Public test bytes mimic a complete creation before its sync
					// acknowledgement. Merely existing is not a sync boundary.
					header := encodeHeader(ownerHeader())
					if err := os.WriteFile(filepath.Join(dir, "journal.bin"), header[:], 0600); err != nil {
						t.Fatal(err)
					}
				}
				fileSyncCalls, dirSyncCalls := 0, 0
				closed := false
				opener := func(directory, name string) (fileOps, bool, func() error, func() error, func() error, error) {
					f, created, guard, cleanup, dsync, err := openPlatform(directory, name)
					if err != nil {
						return nil, false, nil, nil, nil, err
					}
					wrapped := &ownerOpenFaultFile{fileOps: f, onSync: func() error {
						fileSyncCalls++
						if failAt == "file" {
							return ownerInjected
						}
						return f.Sync()
					}, onClose: func() error { closed = true; return f.Close() }}
					return wrapped, created, guard, cleanup, func() error {
						dirSyncCalls++
						if fileSyncCalls != 1 {
							t.Fatal("directory sync preceded file sync")
						}
						if failAt == "directory" {
							return ownerInjected
						}
						return dsync()
					}, nil
				}
				l, err := openWithPlatform(dir, "journal.bin", ownerHeader(), DefaultLimits(), opener)
				if l != nil || !errors.Is(err, ErrIO) || !errors.Is(err, ownerInjected) {
					t.Fatalf("failed Open returned usable log: %v", err)
				}
				if fileSyncCalls != 1 || !closed {
					t.Fatalf("file sync/close: %d %v", fileSyncCalls, closed)
				}
				if failAt == "file" && dirSyncCalls != 0 {
					t.Fatal("directory sync after file sync failure")
				}
				if failAt == "directory" && dirSyncCalls != 1 {
					t.Fatal("missing directory sync")
				}
				// A failure leaves the complete public bytes intact. A new Open
				// must establish its own barrier, without recreating the file.
				before, err := os.ReadFile(filepath.Join(dir, "journal.bin"))
				if err != nil {
					t.Fatal(err)
				}
				header := encodeHeader(ownerHeader())
				if !bytes.Equal(before, header[:]) {
					t.Fatal("failed Open modified/deleted header")
				}
				good := ownerOpen(t, dir, DefaultLimits())
				defer good.Close()
			})
		}
	}
}

type ownerOpenFaultFile struct {
	fileOps
	onSync  func() error
	onClose func() error
}

func (f *ownerOpenFaultFile) Sync() error  { return f.onSync() }
func (f *ownerOpenFaultFile) Close() error { return f.onClose() }

func TestWriteFaultPoisonsWithoutReceipt(t *testing.T) {
	for _, name := range []string{"partial-error", "zero-progress", "stat-error"} {
		t.Run(name, func(t *testing.T) {
			dir := ownerDir(t)
			l := ownerOpen(t, dir, DefaultLimits())
			f := &ownerFaultFile{fileOps: l.file, maxWrite: 7}
			switch name {
			case "partial-error":
				f.writeError = true
			case "zero-progress":
				f.zeroWrite = true
			case "stat-error":
				f.statError = true
			}
			l.file = f
			receipt, err := l.Append([]byte{1, 2, 3})
			if !errors.Is(err, ErrIO) {
				t.Fatalf("write fault: %v", err)
			}
			ownerNoReceipt(t, receipt)
			if f.syncCalls != 0 {
				t.Fatal("synced after failed write/stat")
			}
			if _, err := l.Append(nil); !errors.Is(err, ErrPoisoned) {
				t.Fatalf("reuse: %v", err)
			}
			if _, err := l.Records(); !errors.Is(err, ErrPoisoned) {
				t.Fatalf("poison records: %v", err)
			}
			if err := l.Close(); err != nil {
				t.Fatal(err)
			}
			if name == "partial-error" {
				if _, err := Open(dir, "journal.bin", ownerHeader(), DefaultLimits()); !errors.Is(err, ErrCorrupt) {
					t.Fatalf("partial replay: %v", err)
				}
			}
		})
	}
}

func TestSyncFailureUnknownCompletionIsNotReceipt(t *testing.T) {
	dir := ownerDir(t)
	l := ownerOpen(t, dir, DefaultLimits())
	f := &ownerFaultFile{fileOps: l.file, syncError: true}
	l.file = f
	receipt, err := l.Append([]byte{0x50, 0x51})
	if !errors.Is(err, ErrIO) || !errors.Is(err, ownerInjected) {
		t.Fatalf("sync failure: %v", err)
	}
	ownerNoReceipt(t, receipt)
	if _, err := l.Append(nil); !errors.Is(err, ErrPoisoned) {
		t.Fatalf("reuse: %v", err)
	}
	if err := l.Close(); err != nil {
		t.Fatal(err)
	}
	// Page-cache bytes may be complete despite failed Sync. Reopen syncs a
	// current complete view, but cannot manufacture the failed Append receipt
	// or clear a host's known-unsafe/HALTED signing state.
	l = ownerOpen(t, dir, DefaultLimits())
	defer l.Close()
	records, err := l.Records()
	if err != nil || len(records) != 1 || !bytes.Equal(records[0].Payload(), []byte{0x50, 0x51}) {
		t.Fatalf("unknown completion: %v", err)
	}
	ownerNoReceipt(t, receipt)
}

func TestCloseFailureRemainsClosed(t *testing.T) {
	l := ownerOpen(t, ownerDir(t), DefaultLimits())
	l.file = &ownerFaultFile{fileOps: l.file, closeError: true}
	if err := l.Close(); !errors.Is(err, ErrIO) {
		t.Fatalf("close fault: %v", err)
	}
	if _, err := l.Append(nil); !errors.Is(err, ErrClosed) {
		t.Fatalf("close reuse: %v", err)
	}
}

func TestExternalFileChangePoisonsWithoutReceipt(t *testing.T) {
	t.Run("named-inode-replaced", func(t *testing.T) {
		dir := ownerDir(t)
		l := ownerOpen(t, dir, DefaultLimits())
		defer l.Close()
		if _, err := l.Append([]byte{1}); err != nil {
			t.Fatal(err)
		}
		original := filepath.Join(dir, "journal.bin")
		saved := filepath.Join(dir, "original.bin")
		before, err := os.ReadFile(original)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(original, saved); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(original, before, 0600); err != nil {
			t.Fatal(err)
		}
		receipt, err := l.Append([]byte{2})
		if !errors.Is(err, ErrPath) {
			t.Fatalf("inode replacement: %v", err)
		}
		ownerNoReceipt(t, receipt)
		if _, err := l.Append(nil); !errors.Is(err, ErrPoisoned) {
			t.Fatalf("replacement reuse: %v", err)
		}
		after, err := os.ReadFile(saved)
		if err != nil || !bytes.Equal(before, after) {
			t.Fatalf("old locked inode changed: %v", err)
		}
	})
	t.Run("external-size-append", func(t *testing.T) {
		dir := ownerDir(t)
		l := ownerOpen(t, dir, DefaultLimits())
		defer l.Close()
		path := filepath.Join(dir, "journal.bin")
		writer, err := os.OpenFile(path, os.O_WRONLY|os.O_APPEND, 0)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := writer.Write([]byte{0x99}); err != nil {
			t.Fatal(err)
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		receipt, err := l.Append([]byte{1})
		if !errors.Is(err, ErrCorrupt) {
			t.Fatalf("size change: %v", err)
		}
		ownerNoReceipt(t, receipt)
		if _, err := l.Records(); !errors.Is(err, ErrPoisoned) {
			t.Fatalf("size reuse: %v", err)
		}
		data, err := os.ReadFile(path)
		if err != nil || len(data) != HeaderSize+1 {
			t.Fatalf("wrote after external size change: %v", err)
		}
	})
}

func TestConcurrentAppendAndCopiedRead(t *testing.T) {
	l := ownerOpen(t, ownerDir(t), DefaultLimits())
	copyHandle := *l
	var wg sync.WaitGroup
	results := make(chan error, 16)
	for i := range 16 {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			handle := l
			if i%2 == 0 {
				handle = &copyHandle
			}
			if _, err := handle.Append([]byte{byte(i)}); err != nil {
				results <- err
				return
			}
			_, err := handle.Records()
			results <- err
		}(i)
	}
	wg.Wait()
	close(results)
	for err := range results {
		if err != nil {
			t.Fatal(err)
		}
	}
	records, err := l.Records()
	if err != nil || len(records) != 16 {
		t.Fatalf("concurrent records: %v", err)
	}
	seen := map[byte]bool{}
	for i, r := range records {
		if r.Sequence() != uint64(i+1) || len(r.Payload()) != 1 || seen[r.Payload()[0]] {
			t.Fatal("lost or duplicated serialized record")
		}
		seen[r.Payload()[0]] = true
	}
	if err := l.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := copyHandle.Append(nil); !errors.Is(err, ErrClosed) {
		t.Fatalf("copied closed handle: %v", err)
	}
	var zero Log
	if _, err := zero.Append(nil); !errors.Is(err, ErrClosed) {
		t.Fatalf("zero append: %v", err)
	}
	if _, err := zero.Records(); !errors.Is(err, ErrClosed) {
		t.Fatalf("zero records: %v", err)
	}
	if err := zero.Close(); !errors.Is(err, ErrClosed) {
		t.Fatalf("zero close: %v", err)
	}
}
