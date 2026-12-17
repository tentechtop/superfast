//go:build linux

package boot

import (
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	storage "superfast.local/node-storage"
)

func TestResourceFaultProcessHelper(t *testing.T) {
	root, mode := os.Getenv("SUPERFAST_PUBLIC_TEST_RESOURCE_ROOT"), os.Getenv("SUPERFAST_PUBLIC_TEST_RESOURCE_MODE")
	if root == "" {
		t.Skip("process helper")
	}
	wait := func(event string, extra map[string]any) {
		out := map[string]any{"event": event, "mode": mode}
		for k, v := range extra {
			out[k] = v
		}
		if err := json.NewEncoder(os.Stdout).Encode(out); err != nil {
			t.Fatal(err)
		}
		var b [1]byte
		_, _ = os.Stdin.Read(b[:])
		t.Fatal("parent must SIGKILL")
	}
	if strings.HasPrefix(mode, "startup-") {
		kind := strings.TrimPrefix(mode, "startup-")
		s, err := Open(root, network())
		if err != nil {
			t.Fatal(err)
		}
		enableReplay(t, s)
		s.Close()
		g, pending, err := prepareDirectories(root, network(), nil)
		if err != nil {
			t.Fatal(err)
		}
		real, err := storage.Open(g.kv)
		if err != nil {
			t.Fatal(err)
		}
		db := &resourceDBClose{storeIO: real, closeError: kind == "db" || kind == "boot_and_db"}
		c := &core{db: db, guard: g, current: g.first}
		c.hooks.intent = func(l replayIntentLog) replayIntentLog {
			return &resourceIntentFault{replayIntentLog: l, closeError: kind == "intent" || kind == "constructor"}
		}
		if kind == "constructor" {
			real.Apply([]storage.Mutation{{Key: []byte(replayKey), Value: encodeReplay(point())}})
		}
		if kind == "boot_and_db" {
			c.db = &terminalDB{storeIO: db, kind: faultBoot, written: true}
		}
		got, err := startOwned(c, pending, network(), func(stage string) error {
			if stage == "boot_before_write" && kind != "boot_and_db" {
				return initializationCut
			}
			return nil
		})
		if got != nil || err == nil {
			t.Fatal("startup false ACK")
		}
		err = c.closeFailedStart(err)
		if !errors.Is(err, injectedResourceClose) {
			t.Fatal(err)
		}
		if got, err := Open(root, network()); got != nil || !errors.Is(err, ErrLocked) {
			t.Fatal("cleanup lease order", err)
		}
		g.release()
		wait("resource_fault_returned", map[string]any{"leaseHeldThroughCleanup": true})
		return
	}
	s, err := Open(root, network())
	if err != nil {
		t.Fatal(err)
	}
	switch {
	case strings.HasPrefix(mode, "append-"):
		kind := strings.TrimPrefix(mode, "append-")
		s.core.hooks.intent = func(l replayIntentLog) replayIntentLog {
			return &resourceIntentFault{replayIntentLog: l, appendMode: kind}
		}
		err = s.CommitReplayPoint(ReplayPoint{}, false, point())
	case strings.HasPrefix(mode, "anchor-"):
		var counts [4]int
		s.core.hooks.anchorIO = anchorFaultOps(strings.TrimPrefix(mode, "anchor-"), &counts)
		err = s.CommitReplayPoint(ReplayPoint{}, false, point())
	case strings.HasPrefix(mode, "close-"):
		kind := strings.TrimPrefix(mode, "close-")
		w := enableReplay(t, s)
		l := &resourceIntentFault{replayIntentLog: w.log, closeError: kind == "intent" || kind == "both" || kind == "append_and_both"}
		w.log = l
		s.core.db = &resourceDBClose{storeIO: s.core.db, closeError: kind != "intent"}
		if kind == "append_and_both" {
			l.appendMode = "written_error"
			if err := s.CommitReplayPoint(ReplayPoint{}, false, point()); !errors.Is(err, injectedStateFault) {
				t.Fatal(err)
			}
		}
		if kind == "abort" {
			err = s.Abort()
		} else {
			err = s.Close()
		}
	case mode == "before-intent":
		s.core.replayObserver = func(stage string) error {
			if stage == "replay_before_intent" {
				return initializationCut
			}
			return nil
		}
		err = s.CommitReplayPoint(ReplayPoint{}, false, point())
	case mode == "r03-anchor":
		s.core.replayObserver = func(stage string) error {
			if stage == "replay_anchor_synced" {
				wait("resource_normal_cut", nil)
			}
			return nil
		}
		s.CommitReplayPoint(ReplayPoint{}, false, point())
		t.Fatal("missing normal cut")
	default:
		t.Fatal("invalid test mode")
	}
	if !errors.Is(err, ErrUnknown) {
		t.Fatal("failure false ACK", err)
	}
	s.Close()
	raw := readDiskRecord(t, root)
	r, err := decode(raw)
	if err != nil {
		t.Fatal(err)
	}
	wait("resource_fault_returned", map[string]any{"diskClean": r.Clean})
}
