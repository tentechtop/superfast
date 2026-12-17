//go:build linux

package boot

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestInitFaultProcessHelper(t *testing.T) {
	root, phase, mode := os.Getenv("SUPERFAST_PUBLIC_TEST_INIT_FAULT_ROOT"), os.Getenv("SUPERFAST_PUBLIC_TEST_INIT_FAULT_PHASE"), os.Getenv("SUPERFAST_PUBLIC_TEST_INIT_FAULT_MODE")
	if root == "" {
		t.Skip("process helper")
	}
	var counts [4]int
	hooks := initializationIOCase(phase, mode, &counts)
	leaseSeen := false
	wait := func(event string, extra map[string]any) {
		out := map[string]any{"event": event, "phase": phase, "mode": mode}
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
	hooks.faultObserver = func(stage string) error {
		if stage == "fault_ack" {
			leaseSeen = true
			if s, err := Open(root, network()); s != nil || !errors.Is(err, ErrLocked) {
				t.Fatal("lease not held through marker", err)
			}
		}
		if mode == "premarker_kill" && stage == "fault_before_open" {
			wait("init_fault_before_marker", nil)
		}
		return nil
	}
	if mode == "marker_open_fail" {
		hooks.faultIO = &faultLatchIO{open: func(string) (faultFile, error) { return nil, injectedStateFault }}
	}
	if mode == "marker_open_fail" || mode == "premarker_kill" {
		hooks.completion = anchorFaultOps("close", &counts)
	}
	var observer stageObserver
	if phase == "unsafe_root" {
		observer = func(stage string) error {
			if stage == "completion_written" {
				if err := os.Rename(root, root+".original"); err != nil {
					t.Fatal(err)
				}
				if err := os.Mkdir(root, 0700); err != nil {
					t.Fatal(err)
				}
				return injectedStateFault
			}
			return nil
		}
	}
	s, err := openInitializationObserved(root, network(), observer, hooks)
	if s != nil || err == nil {
		t.Fatal("initialization failure ACK")
	}
	if phase != "unsafe_root" && !errors.Is(err, injectedMarkerFault) {
		t.Fatal("original IO error lost", err)
	}
	_, markerErr := os.Lstat(filepath.Join(root, faultLatchName))
	out := map[string]any{"leaseHeldAtMarkerACK": leaseSeen, "markerPresent": markerErr == nil, "faultSaveError": errors.Is(err, ErrFaultSave)}
	for _, name := range []string{identityName, completionName} {
		if b, err := os.ReadFile(filepath.Join(root, name)); err == nil {
			out[name+"Bytes"] = len(b)
		}
	}
	wait("init_fault_returned", out)
}
