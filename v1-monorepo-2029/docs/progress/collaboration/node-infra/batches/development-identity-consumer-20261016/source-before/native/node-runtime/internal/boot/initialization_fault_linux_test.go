//go:build linux

package boot

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func initializationIOCase(phase, mode string, counts *[4]int) *initializationHooks {
	h := &initializationHooks{}
	if phase == "identity" {
		h.identity = anchorFaultOps(mode, counts)
	}
	if phase == "completion" {
		h.completion = anchorFaultOps(mode, counts)
	}
	if phase == "root" || phase == "kv" {
		h.mkdir = func(kind, p string, m os.FileMode) error {
			err := os.Mkdir(p, m)
			if err == nil && kind == phase {
				return injectedMarkerFault
			}
			return err
		}
	}
	if phase == "root_parent" || phase == "kv_parent" {
		h.syncDir = func(kind, p string) error {
			err := syncDirectory(p)
			if kind == phase {
				return errors.Join(err, injectedMarkerFault)
			}
			return err
		}
	}
	return h
}
func TestInitFaultCompleteIdentityAndCompletionIO(t *testing.T) {
	for _, phase := range []string{"identity", "completion"} {
		for _, mode := range []string{"full_error", "sync_before", "sync_after", "directory_sync", "close"} {
			t.Run(phase+"/"+mode, func(t *testing.T) {
				root := path(t)
				var counts [4]int
				hooks := initializationIOCase(phase, mode, &counts)
				leaseSeen := false
				hooks.faultObserver = func(stage string) error {
					if stage == "fault_ack" {
						leaseSeen = true
						if s, err := Open(root, network()); s != nil || !errors.Is(err, ErrLocked) {
							t.Fatal("lease released before saving responsibility", err)
						}
					}
					return nil
				}
				s, err := openInitializationObserved(root, network(), nil, hooks)
				if s != nil || !errors.Is(err, injectedMarkerFault) || !errors.Is(err, ErrUnknown) || errors.Is(err, ErrFaultSave) || !leaseSeen {
					t.Fatal("complete image error not saved", err, leaseSeen)
				}
				if counts[2] != 1 {
					t.Fatal("identity writer Close retried", counts)
				}
				name := identityName
				if phase == "completion" {
					name = completionName
				}
				raw, err := os.ReadFile(filepath.Join(root, name))
				if err != nil || len(raw) != 211 {
					t.Fatal("actual complete image", err, len(raw))
				}
				marker := assertLatch(t, root, faultBoot)
				for i := 0; i < 2; i++ {
					s, err := Open(root, network())
					if s != nil || !errors.Is(err, ErrFaultLatched) {
						t.Fatal("observed image error resurrected", err)
					}
				}
				after, _ := os.ReadFile(filepath.Join(root, faultLatchName))
				if !bytes.Equal(marker, after) {
					t.Fatal("responsibility changed")
				}
				if phase == "identity" {
					if _, err := os.Lstat(filepath.Join(root, "infra-kv-v1")); !errors.Is(err, os.ErrNotExist) {
						t.Fatal("created KV merely to save/observe marker", err)
					}
				}
			})
		}
	}
}
func TestInitFaultDirectoriesAndExistingStrictRefusals(t *testing.T) {
	for _, phase := range []string{"root", "root_parent", "kv", "kv_parent"} {
		t.Run(phase, func(t *testing.T) {
			root := path(t)
			var counts [4]int
			hooks := initializationIOCase(phase, "", &counts)
			s, err := openInitializationObserved(root, network(), nil, hooks)
			if s != nil || !errors.Is(err, injectedMarkerFault) {
				t.Fatal(err)
			}
			if phase == "root" || phase == "root_parent" {
				if _, err := os.Lstat(filepath.Join(root, faultLatchName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("no complete first yet")
				}
				for i := 0; i < 2; i++ {
					s, err := Open(root, network())
					if s != nil || !errors.Is(err, ErrIdentity) {
						t.Fatal("root-only image recovered", err)
					}
				}
			} else {
				assertResourceRefuses(t, root, faultBoot)
			}
		})
	}
	for _, phase := range []string{"identity", "completion"} {
		t.Run(phase+"_partial", func(t *testing.T) {
			root := path(t)
			var counts [4]int
			s, err := openInitializationObserved(root, network(), nil, initializationIOCase(phase, "partial", &counts))
			if s != nil || !errors.Is(err, injectedMarkerFault) {
				t.Fatal(err)
			}
			if _, err := os.Lstat(filepath.Join(root, faultLatchName)); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("partial identity promoted")
			}
			for i := 0; i < 2; i++ {
				s, err := Open(root, network())
				if s != nil || !errors.Is(err, ErrIdentity) {
					t.Fatal(err)
				}
			}
		})
	}
}
func TestInitFaultProofDoesNotPromoteRuntimeGuard(t *testing.T) {
	root := path(t)
	g, _, err := prepareTest(t, root)
	if err != nil {
		t.Fatal(err)
	}
	var counts [4]int
	hooks := initializationIOCase("completion", "close", &counts)
	if err := g.completeObserved(nil, hooks); !errors.Is(err, injectedMarkerFault) {
		t.Fatal(err)
	}
	if !g.pending || g.check() == nil {
		t.Fatal("runtime incomplete guard was relaxed")
	}
	validate, err := initializationFaultValidator(g)
	if err != nil || validate() != nil {
		t.Fatal("complete original-inode proof failed", err)
	}
	if err := saveInitializationFault(g, g.first, injectedStateFault, nil, nil); !errors.Is(err, injectedStateFault) || errors.Is(err, ErrFaultSave) {
		t.Fatal(err)
	}
	if !g.pending || g.check() == nil {
		t.Fatal("saving marker promoted initialization")
	}
}
func TestInitFaultUnsafeRootMetadataAndPhaseDrift(t *testing.T) {
	for _, mode := range []string{"root_rename", "root_mode", "identity_copy", "completion_copy", "completion_mode", "completion_link", "kv_mode", "marker_before_open"} {
		t.Run(mode, func(t *testing.T) {
			root := path(t)
			targetStage := "completion_written"
			if mode == "identity_copy" {
				targetStage = "intent_written"
			}
			changed := false
			change := func() {
				if changed {
					return
				}
				changed = true
				switch mode {
				case "root_rename", "marker_before_open":
					if err := os.Rename(root, root+".original"); err != nil {
						t.Fatal(err)
					}
					if err := os.Mkdir(root, 0700); err != nil {
						t.Fatal(err)
					}
				case "root_mode":
					os.Chmod(root, 0755)
				case "identity_copy", "completion_copy":
					name := identityName
					if mode == "completion_copy" {
						name = completionName
					}
					p := filepath.Join(root, name)
					b, _ := os.ReadFile(p)
					os.Rename(p, p+".original")
					os.WriteFile(p, b, 0600)
				case "completion_mode":
					os.Chmod(filepath.Join(root, completionName), 0644)
				case "completion_link":
					os.Link(filepath.Join(root, completionName), filepath.Join(root, "completion-linked"))
				case "kv_mode":
					os.Chmod(filepath.Join(root, "infra-kv-v1"), 0755)
				}
			}
			hooks := &initializationHooks{}
			if mode == "marker_before_open" {
				hooks.faultObserver = func(stage string) error {
					if stage == "fault_before_open" {
						change()
					}
					return nil
				}
			}
			observer := func(stage string) error {
				if stage == targetStage {
					if mode != "marker_before_open" {
						change()
					}
					return injectedStateFault
				}
				return nil
			}
			s, err := openInitializationObserved(root, network(), observer, hooks)
			if s != nil || !errors.Is(err, injectedStateFault) || !errors.Is(err, ErrFaultSave) || !changed {
				t.Fatal("unsafe state acknowledged", err, changed)
			}
			for _, r := range []string{root, root + ".original"} {
				if _, err := os.Lstat(filepath.Join(r, faultLatchName)); !errors.Is(err, os.ErrNotExist) {
					t.Fatal("marker written into unsafe/replaced root", r, err)
				}
			}
		})
	}
}
func TestInitFaultMarkerFailureAndSharedStop(t *testing.T) {
	root := path(t)
	g, pending, err := prepareTest(t, root)
	if err != nil {
		t.Fatal(err)
	}
	f := &checkpointFault{values: map[string][]byte{}}
	var counts [4]int
	c := &core{db: f, guard: g, current: g.first, initializationHooks: initializationIOCase("completion", "close", &counts)}
	if s, err := startOwned(c, pending, network(), nil); s != nil || !errors.Is(err, injectedMarkerFault) {
		t.Fatal(err)
	}
	copySession := Session{core: c}
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := copySession.Snapshot(); !errors.Is(err, ErrUnknown) {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	c.closeFailedStart(injectedStateFault)
	g.release()
	if f.applies != 1 || f.closes != 1 {
		t.Fatal("startup retried", f.applies, f.closes)
	}
	// Complete seal exists but marker Open itself cannot persist. The old
	// complete image can still resume; this remains an explicit bounded gap.
	root = path(t)
	counts = [4]int{}
	hooks := initializationIOCase("completion", "close", &counts)
	hooks.faultIO = &faultLatchIO{open: func(string) (faultFile, error) { return nil, injectedStateFault }}
	if s, err := openInitializationObserved(root, network(), nil, hooks); s != nil || !errors.Is(err, injectedMarkerFault) || !errors.Is(err, injectedStateFault) || !errors.Is(err, ErrFaultSave) {
		t.Fatal(err)
	}
	if _, err := os.Lstat(filepath.Join(root, faultLatchName)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	s := open(t, root)
	if snapshot(t, s).Recovery != "unclean_restart" {
		t.Fatal("absent marker guarantee invented")
	}
	s.Abort()
}
