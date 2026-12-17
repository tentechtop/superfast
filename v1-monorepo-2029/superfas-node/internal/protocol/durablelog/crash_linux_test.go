//go:build linux && !android

package durablelog_test

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/durablelog"
)

// All IDs and payloads are public synthetic oracle bytes, with no key or chain
// state. These tests concern process death and local files, not power failure,
// durable signer fencing, authenticated history or blockchain finality.
type storageFixture struct {
	Format             string `json:"format"`
	Version            string `json:"version"`
	HeaderHex          string `json:"headerHex"`
	HeaderDigestHex    string `json:"headerDigestHex"`
	ValidLogHex        string `json:"validLogHex"`
	ValidPrefixLengths []int  `json:"validPrefixLengths"`
	Limits             struct {
		MaxPayloadBytes uint32 `json:"maxPayloadBytes"`
		MaxRecords      uint64 `json:"maxRecords"`
		MaxLogBytes     uint64 `json:"maxLogBytes"`
	} `json:"limits"`
	Records []struct {
		Sequence   uint64 `json:"sequence"`
		PayloadHex string `json:"payloadHex"`
		DigestHex  string `json:"digestHex"`
		FrameHex   string `json:"frameHex"`
	} `json:"records"`
	Cases []struct {
		ID              string `json:"id"`
		Hex             string `json:"hex"`
		Accepted        bool   `json:"accepted"`
		ExpectedFailure string `json:"expectedFailure"`
	} `json:"cases"`
}

func bytesFromHex(t *testing.T, value string) []byte {
	t.Helper()
	raw, err := hex.DecodeString(value)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func readFixture(t *testing.T) storageFixture {
	t.Helper()
	path := os.Getenv("SUPERFAST_DURABLELOG_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "..", "..", "tests", "vectors", "storage", "durable-log-v0.1.json")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var fixture storageFixture
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	if fixture.Format != "superfast.f7.durable-log-vectors.v1" || fixture.Version != "0.1.0" || len(fixture.Records) != 3 || len(fixture.Cases) != 26 {
		t.Fatal("unexpected independent storage fixture")
	}
	return fixture
}

func fixtureHeader() durablelog.Header {
	var header durablelog.Header
	for i := 0; i < 32; i++ {
		header.NetworkID[i], header.ChainIDLE[i], header.GenesisHash[i], header.JournalID[i] = 0x11, 0x22, 0x33, 0x44
	}
	return header
}

func fixtureLimits(fixture storageFixture) durablelog.Limits {
	return durablelog.Limits{MaxPayloadBytes: fixture.Limits.MaxPayloadBytes, MaxRecords: fixture.Limits.MaxRecords, MaxLogBytes: fixture.Limits.MaxLogBytes}
}

func privateDirectory(t *testing.T) string {
	t.Helper()
	directory := t.TempDir()
	if err := os.Chmod(directory, 0700); err != nil {
		t.Fatal(err)
	}
	var filesystem syscall.Statfs_t
	if err := syscall.Statfs(directory, &filesystem); err != nil {
		t.Fatal(err)
	}
	// WSL's host-mounted 9p/DrvFS path is excluded. Journals must exercise
	// the actual Linux filesystem; repository source may reside on /mnt/f.
	if filesystem.Type == 0x01021997 {
		t.Fatal("journal test directory is on a 9p/DrvFS host mount")
	}
	t.Logf("Linux private journal filesystem type %#x", filesystem.Type)
	return directory
}

func readUnchanged(t *testing.T, path string, before []byte) {
	t.Helper()
	after, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(after, before) {
		t.Fatal("recovery changed rejected file bytes")
	}
}

func assertRecords(t *testing.T, fixture storageFixture, log *durablelog.Log, count int) {
	t.Helper()
	records, err := log.Records()
	if err != nil {
		t.Fatal(err)
	}
	if len(records) != count {
		t.Fatalf("records count = %d, want %d", len(records), count)
	}
	for index, record := range records {
		want := fixture.Records[index]
		digest := record.Digest()
		if record.Sequence() != want.Sequence || hex.EncodeToString(digest[:]) != want.DigestHex || !bytes.Equal(record.Payload(), bytesFromHex(t, want.PayloadHex)) {
			t.Fatalf("record %d differs from independently constructed bytes", index+1)
		}
	}
}

func TestIndependentStorageVectorsOnLinuxFiles(t *testing.T) {
	fixture := readFixture(t)
	for _, test := range fixture.Cases {
		t.Run(test.ID, func(t *testing.T) {
			directory := privateDirectory(t)
			path := filepath.Join(directory, "journal")
			raw := bytesFromHex(t, test.Hex)
			if err := os.WriteFile(path, raw, 0600); err != nil {
				t.Fatal(err)
			}
			log, err := durablelog.Open(directory, "journal", fixtureHeader(), fixtureLimits(fixture))
			if test.Accepted {
				if err != nil {
					t.Fatal(err)
				}
				defer log.Close()
				count := -1
				for index, boundary := range fixture.ValidPrefixLengths {
					if len(raw) == boundary {
						count = index
					}
				}
				if count < 0 {
					t.Fatal("accepted fixture lacks a fixed frame boundary")
				}
				assertRecords(t, fixture, log, count)
			} else if err == nil || log != nil {
				if log != nil {
					_ = log.Close()
				}
				t.Fatal("invalid independent fixture was accepted")
			} else {
				want := map[string]error{"header": durablelog.ErrHeader, "corrupt": durablelog.ErrCorrupt, "limits": durablelog.ErrLimits}[test.ExpectedFailure]
				if want == nil || !errors.Is(err, want) {
					t.Fatalf("error classification differs from independent fixture: got %v, want %s", err, test.ExpectedFailure)
				}
			}
			readUnchanged(t, path, raw)
		})
	}
}

func TestEveryShortPrefixRejectedWithoutRepair(t *testing.T) {
	fixture := readFixture(t)
	raw := bytesFromHex(t, fixture.ValidLogHex)
	boundaries := make(map[int]int)
	for index, length := range fixture.ValidPrefixLengths {
		boundaries[length] = index
	}
	// A single directory is reused only after successful handles are closed;
	// each file image is an explicit external replacement, never production
	// recovery. In particular, zero bytes represent an existing corrupt file.
	directory := privateDirectory(t)
	path := filepath.Join(directory, "journal")
	accepted := []int{}
	for length := 0; length < len(raw); length++ {
		prefix := raw[:length]
		if err := os.WriteFile(path, prefix, 0600); err != nil {
			t.Fatal(err)
		}
		log, err := durablelog.Open(directory, "journal", fixtureHeader(), fixtureLimits(fixture))
		count, complete := boundaries[length]
		if complete {
			if err != nil {
				t.Fatalf("complete prefix %d: %v", length, err)
			}
			assertRecords(t, fixture, log, count)
			if err := log.Close(); err != nil {
				t.Fatal(err)
			}
			accepted = append(accepted, length)
		} else if err == nil || log != nil {
			if log != nil {
				_ = log.Close()
			}
			t.Fatalf("incomplete prefix %d accepted", length)
		}
		readUnchanged(t, path, prefix)
	}
	if !reflect.DeepEqual(accepted, fixture.ValidPrefixLengths[:len(fixture.ValidPrefixLengths)-1]) {
		t.Fatal("short-prefix accepted boundaries differ from independent fixture")
	}
	t.Logf("%d actual Linux file prefixes checked; complete-prefix rollback remains undetectable", len(raw))
}

func TestUnsafeLinuxFilesRejectedWithoutMutation(t *testing.T) {
	fixture := readFixture(t)
	for _, kind := range []string{"directory-permissions", "file-permissions", "file-symlink", "ancestor-symlink", "hardlink"} {
		t.Run(kind, func(t *testing.T) {
			directory := privateDirectory(t)
			openDirectory := directory
			actual := filepath.Join(directory, "journal")
			if kind == "file-symlink" {
				actual = filepath.Join(directory, "target")
			}
			if kind == "ancestor-symlink" {
				actualDirectory := filepath.Join(directory, "real")
				if err := os.Mkdir(actualDirectory, 0700); err != nil {
					t.Fatal(err)
				}
				openDirectory = filepath.Join(directory, "alias")
				if err := os.Symlink(actualDirectory, openDirectory); err != nil {
					t.Fatal(err)
				}
				actual = filepath.Join(actualDirectory, "journal")
			}
			raw := bytesFromHex(t, fixture.HeaderHex)
			if err := os.WriteFile(actual, raw, 0600); err != nil {
				t.Fatal(err)
			}
			switch kind {
			case "directory-permissions":
				if err := os.Chmod(directory, 0755); err != nil {
					t.Fatal(err)
				}
			case "file-permissions":
				if err := os.Chmod(actual, 0644); err != nil {
					t.Fatal(err)
				}
			case "file-symlink":
				if err := os.Symlink("target", filepath.Join(directory, "journal")); err != nil {
					t.Fatal(err)
				}
			case "hardlink":
				if err := os.Link(actual, filepath.Join(directory, "alias")); err != nil {
					t.Fatal(err)
				}
			}
			beforeFile, err := os.Stat(actual)
			if err != nil {
				t.Fatal(err)
			}
			beforeDirectory, err := os.Stat(directory)
			if err != nil {
				t.Fatal(err)
			}
			log, err := durablelog.Open(openDirectory, "journal", fixtureHeader(), fixtureLimits(fixture))
			if log != nil || !errors.Is(err, durablelog.ErrPath) {
				if log != nil {
					_ = log.Close()
				}
				t.Fatalf("unsafe path was not rejected: %v", err)
			}
			readUnchanged(t, actual, raw)
			afterFile, err := os.Stat(actual)
			if err != nil {
				t.Fatal(err)
			}
			afterDirectory, err := os.Stat(directory)
			if err != nil {
				t.Fatal(err)
			}
			if beforeFile.Mode() != afterFile.Mode() || beforeDirectory.Mode() != afterDirectory.Mode() {
				t.Fatal("rejected Open repaired permissions")
			}
			beforeStat, okBefore := beforeFile.Sys().(*syscall.Stat_t)
			afterStat, okAfter := afterFile.Sys().(*syscall.Stat_t)
			if !okBefore || !okAfter || beforeStat.Ino != afterStat.Ino || beforeStat.Nlink != afterStat.Nlink {
				t.Fatal("rejected Open changed the inode or hardlink count")
			}
			if kind == "file-symlink" || kind == "ancestor-symlink" {
				alias := filepath.Join(directory, "journal")
				want := "target"
				if kind == "ancestor-symlink" {
					alias, want = openDirectory, filepath.Join(directory, "real")
				}
				link, err := os.Readlink(alias)
				if err != nil || link != want {
					t.Fatal("rejected Open changed the symlink")
				}
			}
		})
	}
}

func TestUnsafeNamesAndLinuxFileTypes(t *testing.T) {
	fixture := readFixture(t)
	for _, name := range []string{"", ".", "..", "../other", "nested/name", "back\\slash", "nul\x00name", "/"} {
		t.Run("name-"+strconv.Quote(name), func(t *testing.T) {
			directory := privateDirectory(t)
			raw := bytesFromHex(t, fixture.HeaderHex)
			path := filepath.Join(directory, "journal")
			if err := os.WriteFile(path, raw, 0600); err != nil {
				t.Fatal(err)
			}
			log, err := durablelog.Open(directory, name, fixtureHeader(), fixtureLimits(fixture))
			if log != nil || !errors.Is(err, durablelog.ErrPath) {
				if log != nil {
					_ = log.Close()
				}
				t.Fatalf("unsafe name accepted: %v", err)
			}
			readUnchanged(t, path, raw)
			entries, err := os.ReadDir(directory)
			if err != nil || len(entries) != 1 || entries[0].Name() != "journal" {
				t.Fatal("unsafe name Open changed directory entries")
			}
		})
	}
	for _, kind := range []string{"file-is-fifo", "file-is-directory", "directory-is-file"} {
		t.Run(kind, func(t *testing.T) {
			directory := privateDirectory(t)
			openDirectory := directory
			path := filepath.Join(directory, "journal")
			switch kind {
			case "file-is-fifo":
				if err := syscall.Mkfifo(path, 0600); err != nil {
					t.Fatal(err)
				}
			case "file-is-directory":
				if err := os.Mkdir(path, 0700); err != nil {
					t.Fatal(err)
				}
			case "directory-is-file":
				if err := os.WriteFile(path, bytesFromHex(t, fixture.HeaderHex), 0600); err != nil {
					t.Fatal(err)
				}
				openDirectory = path
			}
			before, err := os.Lstat(path)
			if err != nil {
				t.Fatal(err)
			}
			log, err := durablelog.Open(openDirectory, "journal", fixtureHeader(), fixtureLimits(fixture))
			if log != nil || !errors.Is(err, durablelog.ErrPath) {
				if log != nil {
					_ = log.Close()
				}
				t.Fatalf("unsafe Linux file type accepted: %v", err)
			}
			after, err := os.Lstat(path)
			if err != nil || before.Mode() != after.Mode() {
				t.Fatal("unsafe type Open changed file mode or type")
			}
			if kind == "directory-is-file" {
				readUnchanged(t, path, bytesFromHex(t, fixture.HeaderHex))
			}
		})
	}
}

type childReady struct {
	Mode      string `json:"mode"`
	Sequence  uint64 `json:"sequence"`
	DigestHex string `json:"digestHex"`
}

// TestDurableLogChildProcess is invoked by separate OS processes below. A
// ready line is emitted only after Open or all Append calls actually return.
func TestDurableLogChildProcess(t *testing.T) {
	mode := os.Getenv("SUPERFAST_DURABLELOG_CHILD")
	if mode == "" {
		return
	}
	fixture := readFixture(t)
	directory := os.Getenv("SUPERFAST_DURABLELOG_CHILD_DIRECTORY")
	log, err := durablelog.Open(directory, "journal", fixtureHeader(), fixtureLimits(fixture))
	if mode == "contend" {
		if !errors.Is(err, durablelog.ErrLocked) || log != nil {
			if log != nil {
				_ = log.Close()
			}
			fmt.Fprintln(os.Stderr, "contender did not receive ErrLocked:", err)
			os.Exit(2)
		}
		fmt.Fprintln(os.Stdout, "LOCKED")
		os.Exit(0)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "child open failed:", err)
		os.Exit(2)
	}
	ready := childReady{Mode: mode, DigestHex: fixture.HeaderDigestHex}
	if mode == "append" {
		for _, row := range fixture.Records {
			receipt, err := log.Append(bytesFromHex(t, row.PayloadHex))
			if err != nil {
				fmt.Fprintln(os.Stderr, "child append failed:", err)
				os.Exit(2)
			}
			sequence, sequenceError := receipt.Sequence()
			digest, digestError := receipt.Digest()
			payload, payloadError := receipt.Payload()
			if sequenceError != nil || digestError != nil || payloadError != nil || sequence != row.Sequence || hex.EncodeToString(digest[:]) != row.DigestHex || !bytes.Equal(payload, bytesFromHex(t, row.PayloadHex)) {
				fmt.Fprintln(os.Stderr, "child receipt differs from independent expected bytes")
				os.Exit(2)
			}
			ready.Sequence, ready.DigestHex = sequence, hex.EncodeToString(digest[:])
		}
	} else if mode != "header" && mode != "hold" {
		fmt.Fprintln(os.Stderr, "unexpected child mode")
		os.Exit(2)
	}
	encoded, err := json.Marshal(ready)
	if err != nil {
		os.Exit(2)
	}
	if _, err := fmt.Fprintln(os.Stdout, string(encoded)); err != nil {
		os.Exit(2)
	}
	// No Close, exit hook or deferred flush is used. The parent SIGKILLs this
	// live process only after independently observing the ready line.
	for {
		time.Sleep(time.Hour)
	}
}

type runningChild struct {
	command *exec.Cmd
	stderr  *bytes.Buffer
	waited  bool
}

func childCommand(t *testing.T, mode, directory string) *exec.Cmd {
	t.Helper()
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	command := exec.Command(executable, "-test.run=^TestDurableLogChildProcess$", "-test.timeout=30s")
	command.Env = append(os.Environ(), "SUPERFAST_DURABLELOG_CHILD="+mode, "SUPERFAST_DURABLELOG_CHILD_DIRECTORY="+directory)
	return command
}

func startChild(t *testing.T, mode, directory string) (*runningChild, childReady) {
	t.Helper()
	command := childCommand(t, mode, directory)
	stdout, err := command.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	child := &runningChild{command: command, stderr: new(bytes.Buffer)}
	command.Stderr = child.stderr
	if err := command.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if !child.waited {
			_ = command.Process.Kill()
			_ = command.Wait()
			child.waited = true
		}
	})
	type lineResult struct {
		line string
		err  error
	}
	readyLine := make(chan lineResult, 1)
	go func() {
		line, err := bufio.NewReader(stdout).ReadString('\n')
		readyLine <- lineResult{line, err}
	}()
	var ready childReady
	select {
	case result := <-readyLine:
		if result.err != nil {
			// Wait before reading stderr's bytes.Buffer: the OS copy goroutine
			// must be joined to avoid a test-side concurrent read/write.
			_ = command.Process.Kill()
			_ = command.Wait()
			child.waited = true
			t.Fatalf("child ready read: %v; stderr=%s", result.err, child.stderr.String())
		}
		if err := json.Unmarshal([]byte(result.line), &ready); err != nil || ready.Mode != mode {
			t.Fatalf("invalid child ready line: %q; decode=%v", result.line, err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("child did not acknowledge a returned durable operation")
	}
	return child, ready
}

func killChild(t *testing.T, child *runningChild) {
	t.Helper()
	if err := child.command.Process.Kill(); err != nil {
		t.Fatal(err)
	}
	err := child.command.Wait()
	child.waited = true
	var exitError *exec.ExitError
	if !errors.As(err, &exitError) {
		t.Fatalf("child did not terminate via SIGKILL: %v", err)
	}
	status, ok := exitError.Sys().(syscall.WaitStatus)
	if !ok || !status.Signaled() || status.Signal() != syscall.SIGKILL {
		t.Fatalf("unexpected child exit status: %v", err)
	}
	if child.stderr.Len() != 0 {
		t.Fatalf("child emitted errors before SIGKILL: %s", child.stderr.String())
	}
}

func TestAcknowledgedFileSurvivesProcessSIGKILL(t *testing.T) {
	fixture := readFixture(t)
	for _, mode := range []string{"header", "append"} {
		t.Run(mode, func(t *testing.T) {
			directory := privateDirectory(t)
			child, ready := startChild(t, mode, directory)
			count, expectedWire := 0, fixture.HeaderHex
			expectedDigest := fixture.HeaderDigestHex
			if mode == "append" {
				count, expectedWire = len(fixture.Records), fixture.ValidLogHex
				expectedDigest = fixture.Records[count-1].DigestHex
			}
			if ready.Sequence != uint64(count) || ready.DigestHex != expectedDigest {
				t.Fatal("observed child ACK does not match independently fixed operation")
			}
			killChild(t, child)
			path := filepath.Join(directory, "journal")
			readUnchanged(t, path, bytesFromHex(t, expectedWire))
			log, err := durablelog.Open(directory, "journal", fixtureHeader(), fixtureLimits(fixture))
			if err != nil {
				t.Fatal(err)
			}
			assertRecords(t, fixture, log, count)
			if err := log.Close(); err != nil {
				t.Fatal(err)
			}
			t.Logf("real Linux child pid %d: returned %s -> observed ACK -> SIGKILL -> exact reopen", child.command.Process.Pid, mode)
		})
	}
}

func TestSameJournalProcessLockAndCrashRelease(t *testing.T) {
	fixture := readFixture(t)
	directory := privateDirectory(t)
	holder, _ := startChild(t, "hold", directory)
	contender := childCommand(t, "contend", directory)
	output, err := contender.CombinedOutput()
	if err != nil || strings.TrimSpace(string(output)) != "LOCKED" {
		t.Fatalf("second Linux process was not fenced: output=%q, err=%v", output, err)
	}
	readUnchanged(t, filepath.Join(directory, "journal"), bytesFromHex(t, fixture.HeaderHex))
	killChild(t, holder)
	log, err := durablelog.Open(directory, "journal", fixtureHeader(), fixtureLimits(fixture))
	if err != nil {
		t.Fatalf("kernel did not release holder's lock on SIGKILL: %v", err)
	}
	assertRecords(t, fixture, log, 0)
	if err := log.Close(); err != nil {
		t.Fatal(err)
	}
	t.Logf("actual two-process contention and holder pid %d SIGKILL release; same-inode scope only", holder.command.Process.Pid)
}

func TestCompletePrefixRollbackAndCrossDirectoryCloneLimitations(t *testing.T) {
	fixture := readFixture(t)
	raw := bytesFromHex(t, fixture.ValidLogHex)
	one, two := privateDirectory(t), privateDirectory(t)
	for _, directory := range []string{one, two} {
		if err := os.WriteFile(filepath.Join(directory, "journal"), raw, 0600); err != nil {
			t.Fatal(err)
		}
	}
	first, err := durablelog.Open(one, "journal", fixtureHeader(), fixtureLimits(fixture))
	if err != nil {
		t.Fatal(err)
	}
	defer first.Close()
	second, err := durablelog.Open(two, "journal", fixtureHeader(), fixtureLimits(fixture))
	if err != nil {
		t.Fatal(err)
	}
	assertRecords(t, fixture, first, 3)
	assertRecords(t, fixture, second, 3)
	if err := second.Close(); err != nil {
		t.Fatal(err)
	}
	prefixLength := fixture.ValidPrefixLengths[2]
	if err := os.Truncate(filepath.Join(two, "journal"), int64(prefixLength)); err != nil {
		t.Fatal(err)
	}
	rolledBack, err := durablelog.Open(two, "journal", fixtureHeader(), fixtureLimits(fixture))
	if err != nil {
		t.Fatalf("byte-integrity parser unexpectedly claims freshness knowledge: %v", err)
	}
	defer rolledBack.Close()
	assertRecords(t, fixture, rolledBack, 2)
	readUnchanged(t, filepath.Join(two, "journal"), raw[:prefixLength])
	// This observed acceptance is a limitation witness, never a security pass:
	// neither inode locks nor a self-contained hash chain proves key uniqueness
	// across copies, nor the freshness of an internally consistent prefix.
	t.Log("EXPECTED LIMITATION: independent clone accepted concurrently; complete valid prefix rollback accepted")
}

func TestFileOutputsHaveCanonicalIndependentHashes(t *testing.T) {
	fixture := readFixture(t)
	directory := privateDirectory(t)
	log, err := durablelog.Open(directory, "journal", fixtureHeader(), fixtureLimits(fixture))
	if err != nil {
		t.Fatal(err)
	}
	defer log.Close()
	for _, row := range fixture.Records {
		receipt, err := log.Append(bytesFromHex(t, row.PayloadHex))
		if err != nil {
			t.Fatal(err)
		}
		sequence, err := receipt.Sequence()
		if err != nil || sequence != row.Sequence {
			t.Fatalf("receipt sequence %s: %v", strconv.FormatUint(row.Sequence, 10), err)
		}
	}
	assertRecords(t, fixture, log, len(fixture.Records))
	raw, err := os.ReadFile(filepath.Join(directory, "journal"))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(raw, bytesFromHex(t, fixture.ValidLogHex)) {
		t.Fatal("actual disk serialization differs from independent Python fixture")
	}
	if digest := sha256.Sum256(raw[:138]); hex.EncodeToString(digest[:]) != fixture.HeaderDigestHex {
		t.Fatal("actual header digest differs")
	}
	t.Logf("exact %d-byte file independently matched; this is not a power-loss test", len(raw))
}
