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
	"sync"
	"testing"

	signedjournal "superfast.local/node/account-signed-journal-candidate"
	"superfast.local/node/internal/protocol/durablelog"
)

func TestRecoverySessionCopiesSnapshotAndClose(t *testing.T) {
	for _, sc := range facts(t).Scenarios {
		t.Run(sc.ID, func(t *testing.T) {
			root := filepath.Join(t.TempDir(), "node")
			cfg := decodeConfig(t, sc.Config)
			last := sc.States[len(sc.States)-1]
			fileBytes, err := hex.DecodeString(last.FileHex)
			if err != nil {
				t.Fatal(err)
			}
			revision, err := strconv.ParseUint(last.Revision, 10, 64)
			if err != nil || revision == 0 {
				t.Fatal("public fixture revision", err)
			}
			baseID, journalID, err := signedjournal.DevelopmentIdentity(cfg.Namespace, cfg.Given)
			if err != nil {
				t.Fatal(err)
			}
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
			// Enroll once using the existing public signed file, then exercise a
			// genuinely reopened recovery session. No Submit or signer is exposed.
			initialBoot := bootOpen(t, root)
			seed(t, root, last.FileHex)
			initial := recoverOpen(t, root, cfg, true, initialBoot)
			if err := initial.Close(); err != nil {
				t.Fatal(err)
			}
			if err := initialBoot.Close(); err != nil {
				t.Fatal(err)
			}
			storage := bootOpen(t, root)
			r := recoverOpen(t, root, cfg, false, storage)
			pointBefore, exists, err := storage.LoadReplayPoint()
			if err != nil || !exists {
				t.Fatal("missing existing replay point", err)
			}
			copies := [4]Session{*r, *r, *r, *r}
			aliases := []*Session{r, &copies[0], &copies[1], &copies[2], &copies[3]}
			const readers = 8
			type observation struct {
				phase string
				ok    bool
				err   error
			}
			observations := make(chan observation, readers*3+1)
			observe := func(phase string, s *Session) signedjournal.StateView {
				v, status, err := s.Snapshot()
				complete := err == nil && reflect.DeepEqual(v, wantView) && reflect.DeepEqual(status, wantStatus)
				closed := errors.Is(err, ErrClosed) && reflect.DeepEqual(v, signedjournal.StateView{}) && status == (Status{})
				ok := complete
				if phase == "contending" {
					ok = complete || closed
				} else if phase == "after" {
					ok = closed
				}
				observations <- observation{phase, ok, err}
				return v
			}
			start, closed := make(chan struct{}), make(chan struct{})
			entered := make(chan struct{}, readers+len(aliases))
			var ready, readDone, closeDone sync.WaitGroup
			ready.Add(readers + len(aliases))
			readDone.Add(readers)
			closeDone.Add(len(aliases))
			for i := 0; i < readers; i++ {
				go func(i int) {
					defer readDone.Done()
					v := observe("before", aliases[i%len(aliases)])
					if i == 0 && len(v.Accounts) > 0 {
						// Extend the old serial alias check to another live value
						// copy while the other readers are active. Only mutate the
						// caller-owned returned slice, never fixture/expected state.
						v.Accounts[0].BalanceLE[0] ^= 1
						observe("isolation", aliases[1])
					}
					ready.Done()
					<-start
					entered <- struct{}{}
					observe("contending", aliases[i%len(aliases)])
					<-closed
					observe("after", aliases[i%len(aliases)])
				}(i)
			}
			closeErrors := make(chan error, len(aliases))
			for _, s := range aliases {
				go func(s *Session) {
					defer closeDone.Done()
					ready.Done()
					<-start
					entered <- struct{}{}
					closeErrors <- s.Close()
				}(s)
			}
			ready.Wait() // Every reader must first obtain a real successful sample.
			// Queue competing public calls behind the existing shared mutex; do
			// not substitute a journal/storage interface or change Session state.
			r.core.mu.Lock()
			close(start)
			for i := 0; i < readers+len(aliases); i++ {
				<-entered
			}
			r.core.mu.Unlock()
			closeDone.Wait()
			close(closed)
			readDone.Wait()
			close(observations)
			close(closeErrors)
			counts := map[string]int{}
			contendingSuccess := 0
			for o := range observations {
				counts[o.phase]++
				if !o.ok {
					t.Errorf("%s snapshot is neither the complete public expectation nor allowed zero ErrClosed: %v", o.phase, o.err)
				}
				if o.phase == "contending" && o.err == nil {
					contendingSuccess++
				}
			}
			if counts["before"] != readers || counts["contending"] != readers || counts["after"] != readers || counts["isolation"] != 1 {
				t.Fatal("missing lifecycle observations", counts)
			}
			for err := range closeErrors {
				if err != nil {
					t.Error("concurrent Close result", err)
				}
			}
			for _, s := range aliases {
				if err := s.Close(); err != nil {
					t.Error("shared repeated Close result", err)
				}
				v, status, err := s.Snapshot()
				if !errors.Is(err, ErrClosed) || !reflect.DeepEqual(v, signedjournal.StateView{}) || status != (Status{}) {
					t.Fatal("closed alias exposed state", err)
				}
			}
			// Snapshot has no RecordCount field. Reuse the real existing log
			// reader after Session releases it, rather than adding a public API
			// or copying a frame parser into this consumer.
			n := cfg.Given.Scope.Network
			log, err := durablelog.Open(filepath.Join(root, JournalDirectory), JournalName, durablelog.Header{
				NetworkID: n.NetworkID, ChainIDLE: n.ChainIDLE, GenesisHash: n.GenesisHash, JournalID: journalID,
			}, durablelog.DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			records, recordErr := log.Records()
			logCloseErr := log.Close()
			if recordErr != nil || logCloseErr != nil || uint64(len(records)) != revision {
				t.Fatal("public record count changed", len(records), recordErr, logCloseErr)
			}
			journalPath := filepath.Join(root, JournalDirectory, JournalName)
			data, err := os.ReadFile(journalPath)
			if err != nil || !bytes.Equal(data, fileBytes) {
				t.Fatal("read/close added or changed a record", err)
			}
			if _, err := storage.Snapshot(); err != nil {
				t.Fatal("read/close caused a boot fault", err)
			}
			if err := storage.Close(); err != nil {
				t.Fatal(err)
			}
			restartedBoot := bootOpen(t, root)
			bootStatus, err := restartedBoot.Snapshot()
			if err != nil || bootStatus.Recovery != "clean_restart" {
				t.Fatal("ordinary root restart refused", err)
			}
			pointAfter, exists, err := restartedBoot.LoadReplayPoint()
			if err != nil || !exists || pointAfter != pointBefore {
				t.Fatal("lifecycle changed remembered history", err)
			}
			restarted := recoverOpen(t, root, cfg, false, restartedBoot)
			v, status, err := restarted.Snapshot()
			if err != nil || !reflect.DeepEqual(v, wantView) || !reflect.DeepEqual(status, wantStatus) {
				t.Fatal("restart changed the complete public state/status", err)
			}
			if err := restarted.Close(); err != nil {
				t.Fatal(err)
			}
			if err := restartedBoot.Close(); err != nil {
				t.Fatal(err)
			}
			t.Logf("public lifecycle: pre-success=%d contending-success=%d contending-closed=%d post-closed=%d closers=%d records=%d revision=%s; unverified, finalized/production/funds=false", counts["before"], contendingSuccess, readers-contendingSuccess, counts["after"], len(aliases), len(records), last.Revision)
		})
	}
}
