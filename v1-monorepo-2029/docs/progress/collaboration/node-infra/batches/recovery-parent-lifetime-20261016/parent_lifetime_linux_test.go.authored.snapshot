//go:build linux

package recovery

import (
	"bytes"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"testing"

	storage "superfast.local/node-storage"
	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/internal/protocol/durablelog"
)

// This is a bounded public consumer of the existing development fixtures. It
// neither signs/submits transactions nor substitutes a journal, boot core or IO
// implementation. Termination completes before any of the rejection samples;
// this test makes no claim about overlapping Snapshot/termination or failed IO.
func TestRecoveryParentLifetime(t *testing.T) {
	type termination struct {
		name string
		want error
	}
	terminations := []termination{
		{"Close", boot.ErrClosed},
		{"Abort", boot.ErrClosed},
		{"HaltKnownHistory", boot.ErrHalted},
		{"ReportDevelopmentFailure", boot.ErrUnknown},
	}
	cases := 0
	for _, sc := range facts(t).Scenarios {
		t.Run(sc.ID, func(t *testing.T) {
			for _, stop := range terminations {
				t.Run(stop.name, func(t *testing.T) {
					cases++
					root := filepath.Join(t.TempDir(), "node")
					cfg := decodeConfig(t, sc.Config)
					last := sc.States[len(sc.States)-1]
					fileBytes, err := hex.DecodeString(last.FileHex)
					if err != nil {
						t.Fatal(err)
					}
					revision, err := strconv.ParseUint(last.Revision, 10, 64)
					if err != nil || revision == 0 {
						t.Fatal("public fixture must contain signed records", err)
					}
					baseID, journalID, err := signedjournal.DevelopmentIdentity(cfg.Namespace, cfg.Given)
					if err != nil {
						t.Fatal(err)
					}
					// Complete expected values include every exported field. All
					// finality, production and funds booleans remain false.
					wantView := signedjournal.StateView{
						Scope: last.Given.Scope, Parameters: last.Given.Parameters,
						Accounts: append(last.Given.Accounts[:0:0], last.Given.Accounts...), FeeTotalLE: last.Given.FeeTotalLE,
						Revision: revision, Namespace: cfg.Namespace, BaseBootstrapID: baseID, JournalID: journalID,
						Meaning: "development_signed_journal_state", Trust: "unverified_development_state", LocalDurable: true,
					}
					wantStatus := Status{
						Meaning: "development_signed_state_recovery", Trust: "unverified_development_state",
						JournalID: hex.EncodeToString(journalID[:]), BootstrapID: hex.EncodeToString(baseID[:]),
						LocalStateID: last.StateID, Revision: last.Revision, AccountCount: len(last.Given.Accounts),
						FileBytes: strconv.Itoa(len(fileBytes)), FileHash: last.FileHash,
						Recovery: "replayed_same_prefix", LocalDurable: true,
					}
					n := cfg.Given.Scope.Network
					header := durablelog.Header{
						NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash, JournalID: journalID,
					}
					journalDir := filepath.Join(root, JournalDirectory)
					assertLocked := func(phase string) {
						t.Helper()
						other, openErr := durablelog.Open(journalDir, JournalName, header, durablelog.DefaultLimits())
						if other != nil {
							if closeErr := other.Close(); closeErr != nil {
								t.Error("unexpected competing log close", closeErr)
							}
						}
						if other != nil || !errors.Is(openErr, durablelog.ErrLocked) {
							t.Fatalf("%s: recovery did not retain the real log lock: %v", phase, openErr)
						}
					}

					// Establish real enrollment, then release the root to read the
					// exact existing checkpoint key through the existing adapter.
					// No private checkpoint codec or Pebble file parser is copied.
					initialBoot := bootOpen(t, root)
					seed(t, root, last.FileHex)
					initial := recoverOpen(t, root, cfg, true, initialBoot)
					assertState(t, initial, last, "enrolled")
					if err := initial.Close(); err != nil {
						t.Fatal(err)
					}
					if err := initialBoot.Close(); err != nil {
						t.Fatal(err)
					}
					checkpointBefore := checkpointBytes(t, root)
					identityBefore := parentLifetimeIdentityBytes(t, root)
					if len(checkpointBefore) == 0 {
						t.Fatal("empty enrolled checkpoint")
					}
					parent := bootOpen(t, root)
					r := recoverOpen(t, root, cfg, false, parent)
					copies := [3]Session{*r, *r, *r}
					aliases := []*Session{r, &copies[0], &copies[1], &copies[2]}
					liveSamples := 0
					for _, s := range aliases {
						v, status, err := s.Snapshot()
						if err != nil || !reflect.DeepEqual(v, wantView) || status != wantStatus {
							t.Fatal("live parent did not expose the complete public state/status", err)
						}
						liveSamples++
					}
					if _, err := parent.Snapshot(); err != nil {
						t.Fatal("parent was not alive before termination", err)
					}
					assertLocked("alive parent")
					t.Logf("public fixture enrolled/reopened: live-samples=%d aliases=%d records=%d revision=%s; trust=unverified_development_state finality/production/funds=false", liveSamples, len(aliases), revision, last.Revision)

					// The synthetic cause exercises only the public terminal-report
					// contract. It is not an injected failed write, sync or close.
					cause := errors.New("public parent-lifetime synthetic development failure")
					switch stop.name {
					case "Close":
						err = parent.Close()
					case "Abort":
						err = parent.Abort()
					case "HaltKnownHistory":
						err = parent.HaltKnownHistory()
					case "ReportDevelopmentFailure":
						err = parent.ReportDevelopmentFailure(cause)
					}
					if stop.name == "ReportDevelopmentFailure" {
						if !errors.Is(err, boot.ErrUnknown) || !errors.Is(err, cause) || errors.Is(err, boot.ErrFaultSave) {
							t.Fatal("public failure report lost its cause or did not acknowledge the terminal latch", err)
						}
					} else if err != nil {
						t.Fatal("parent termination did not complete", err)
					}
					// This return is the termination-complete barrier. Capture only
					// fixed protocol files; Pebble may rearrange its physical files.
					terminatedFiles := parentLifetimeFiles(t, root)
					assertParentStopped := func() {
						t.Helper()
						status, err := parent.Snapshot()
						if status != (boot.Status{}) || !errors.Is(err, stop.want) {
							t.Errorf("parent terminal identity changed: want %v, got %v", stop.want, err)
						}
					}
					assertParentStopped()
					const rounds = 3
					postSamples, rejectedSamples := 0, 0
					for round := 0; round < rounds; round++ {
						for alias, s := range aliases {
							v, status, err := s.Snapshot()
							postSamples++
							if !errors.Is(err, stop.want) || !reflect.DeepEqual(v, signedjournal.StateView{}) || status != (Status{}) {
								t.Errorf("termination-complete round=%d alias=%d exposed state/status or lost parent %v: %v", round, alias, stop.want, err)
							} else {
								rejectedSamples++
							}
						}
					}
					assertParentStopped()
					parentLifetimeSameFiles(t, terminatedFiles, parentLifetimeFiles(t, root), "rejected Snapshot calls")
					assertLocked("terminated parent, before child Close")

					// Refusal does not silently close the child. A value copy must
					// still release the actual journal once, with idempotent Close
					// shared by the original and every other existing value copy.
					closeCalls, closedSamples := 0, 0
					if err := copies[0].Close(); err != nil {
						t.Fatal("child Close after parent termination", err)
					}
					closeCalls++
					for round := 0; round < 2; round++ {
						for _, s := range aliases {
							if err := s.Close(); err != nil {
								t.Error("idempotent child Close", err)
							}
							closeCalls++
							v, status, err := s.Snapshot()
							if !errors.Is(err, ErrClosed) || !reflect.DeepEqual(v, signedjournal.StateView{}) || status != (Status{}) {
								t.Error("explicitly closed child copy exposed state/status", err)
							}
							closedSamples++
						}
					}
					assertParentStopped()
					log, err := durablelog.Open(journalDir, JournalName, header, durablelog.DefaultLimits())
					if err != nil {
						t.Fatal("child Close did not release the real log", err)
					}
					records, recordErr := log.Records()
					logCloseErr := log.Close()
					if recordErr != nil || logCloseErr != nil || uint64(len(records)) != revision {
						t.Fatal("released real log record count differs from fixture revision", len(records), recordErr, logCloseErr)
					}
					for i, record := range records {
						if record.Sequence() != uint64(i+1) {
							t.Fatal("released real log sequence changed", i, record.Sequence())
						}
					}
					if !bytes.Equal(terminatedFiles[filepath.Join(JournalDirectory, JournalName)], fileBytes) {
						t.Error("parent termination changed the public signed journal image")
					}
					parentLifetimeSameFiles(t, terminatedFiles, parentLifetimeFiles(t, root), "child Close and real log read")

					// HALT/unknown deliberately retain their parent identity through
					// all rejection samples above. Abort here is resource cleanup,
					// not a read clearing HALT/unknown and not a second clean stop.
					cleanupErr := parent.Abort()
					if stop.name == "ReportDevelopmentFailure" {
						if !errors.Is(cleanupErr, boot.ErrUnknown) || !errors.Is(cleanupErr, cause) {
							t.Error("parent cleanup lost the original public report", cleanupErr)
						}
					} else if cleanupErr != nil {
						t.Fatal("parent resource cleanup", cleanupErr)
					}
					checkpointAfter := checkpointBytes(t, root)
					if !bytes.Equal(checkpointBefore, checkpointAfter) {
						t.Error("parent lifetime/read/close changed the exact remembered checkpoint key")
					}
					if !bytes.Equal(identityBefore, parentLifetimeIdentityBytes(t, root)) {
						t.Error("parent lifetime/read/close changed the exact initialization identity key")
					}
					parentLifetimeSameFiles(t, terminatedFiles, parentLifetimeFiles(t, root), "parent Abort cleanup and checkpoint Get")

					// The immutable read-only interval ends above. These explicit
					// restart probes can write their normal running record; they are
					// not included in the no-write claim for rejected child reads.
					probe, probeErr := boot.Open(root, netContext())
					switch stop.name {
					case "HaltKnownHistory", "ReportDevelopmentFailure":
						want := boot.ErrHalted
						if stop.name == "ReportDevelopmentFailure" {
							want = boot.ErrFaultLatched
						}
						if probe != nil {
							probe.Abort()
						}
						if probe != nil || !errors.Is(probeErr, want) {
							t.Error("restart erased terminal responsibility", probeErr)
						}
						parentLifetimeSameFiles(t, terminatedFiles, parentLifetimeFiles(t, root), "terminal restart refusal")
					case "Close", "Abort":
						if probeErr != nil || probe == nil {
							t.Fatal("ordinary restart probe", probeErr)
						}
						t.Cleanup(func() { probe.Abort() })
						status, statusErr := probe.Snapshot()
						want := "clean_restart"
						if stop.name == "Abort" {
							want = "unclean_restart"
						}
						if statusErr != nil || status.Recovery != want {
							t.Error("child reads/Close changed parent stop classification", status.Recovery, statusErr)
						}
						if err := probe.Abort(); err != nil {
							t.Fatal("restart probe cleanup", err)
						}
					}
					if !bytes.Equal(checkpointBefore, checkpointBytes(t, root)) {
						t.Error("restart probe changed the remembered checkpoint")
					}
					if liveSamples != len(aliases) || postSamples != rounds*len(aliases) || closedSamples != 2*len(aliases) || closeCalls != 1+2*len(aliases) {
						t.Fatal("missing bounded parent-lifetime observations")
					}
					t.Logf("parent=%s complete: live=%d post-terminal=%d rejected=%d child-closed=%d close-calls=%d released-records=%d revision=%s fixed-files=%d checkpoint-bytes=%d; public synthetic report only, no IO injection or overlap claim", stop.name, liveSamples, postSamples, rejectedSamples, closedSamples, closeCalls, len(records), last.Revision, len(terminatedFiles), len(checkpointAfter))
				})
			}
		})
	}
	if cases != 8 {
		t.Fatal("expected two public scenarios and four parent terminations", cases)
	}
	t.Logf("public parent-lifetime subcases=%d (2 existing scenarios x 4 public terminal transitions)", cases)
}

// Snapshot only the root's fixed files and the actual development journal.
// Keeping the KV directory out is deliberate: Pebble's WAL/SST/MANIFEST files
// may change in the background without a logical-key change. The remembered
// checkpoint is compared separately through checkpointBytes, using only Get.
func parentLifetimeFiles(t *testing.T, root string) map[string][]byte {
	t.Helper()
	files := make(map[string][]byte)
	for _, dir := range []string{"", JournalDirectory} {
		entries, err := os.ReadDir(filepath.Join(root, dir))
		if err != nil {
			t.Fatal(err)
		}
		for _, entry := range entries {
			name := filepath.Join(dir, entry.Name())
			if dir == "" && (entry.Name() == "infra-kv-v1" || entry.Name() == JournalDirectory) && entry.IsDir() {
				continue
			}
			if !entry.Type().IsRegular() {
				t.Fatal("unexpected non-regular fixture artifact", name)
			}
			data, err := os.ReadFile(filepath.Join(root, name))
			if err != nil {
				t.Fatal(err)
			}
			files[name] = data
		}
	}
	for _, name := range []string{
		"infra-identity-v1", "infra-initialized-v1", "infra-enrollment-intent-v1", "infra-enrollment-image-v1",
		"infra-replay-enabled-v1", "infra-replay-writes-v1.log", filepath.Join(JournalDirectory, JournalName),
	} {
		if len(files[name]) == 0 {
			t.Fatal("missing nonempty enrolled fixture artifact", name)
		}
	}
	return files
}

func parentLifetimeSameFiles(t *testing.T, before, after map[string][]byte, phase string) {
	t.Helper()
	for name, data := range before {
		other, exists := after[name]
		if !exists || !bytes.Equal(data, other) {
			t.Errorf("%s changed or removed fixed artifact %s", phase, name)
		}
	}
	for name := range after {
		if _, existed := before[name]; !existed {
			t.Errorf("%s created fixed artifact %s", phase, name)
		}
	}
}

// Called only after releasing the real boot root/DB. Inspect the existing raw
// identity value through Get; never Apply, and never parse/re-encode boot data.
func parentLifetimeIdentityBytes(t *testing.T, root string) []byte {
	t.Helper()
	db, err := storage.Open(filepath.Join(root, "infra-kv-v1"))
	if err != nil {
		t.Fatal(err)
	}
	data, readErr := db.Get([]byte("superfast/infra/identity/v1"))
	closeErr := db.Close()
	if readErr != nil || closeErr != nil || len(data) == 0 {
		t.Fatal("read existing initialization identity key", readErr, closeErr)
	}
	return data
}
