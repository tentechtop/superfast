//go:build linux && !android

package consensuscore_test

import (
	"errors"
	"fmt"
	"reflect"
	"sync/atomic"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/safetyrecord"
	core "superfast.local/node/tests/consensus-core-candidate"
)

// These are boundary regressions for the public candidate API. All successful
// store replies are the existing assumed in-memory structural echo: no disk
// durability, trusted recovery, signing permission or finality is established.
// The two individually selectable old-source counterexamples are:
//   ^TestBoundaryErrorIsPanicIsContained$
//   ^TestPendingConflictRevokesPreparedRequest$
// The selectors expect the repaired contract and must fail on the fixed old
// source; the remaining matrix is intended for the repaired source only.

type boundaryError struct {
	isCalls     atomic.Int32
	unwrapCalls atomic.Int32
	errorCalls  atomic.Int32
	is          func(error) bool
	unwrap      func() error
}

func (e *boundaryError) Error() string {
	e.errorCalls.Add(1)
	panic("PUBLIC_EXTERNAL_ERROR_TEXT_MUST_NOT_BE_READ")
}
func (e *boundaryError) Is(target error) bool {
	e.isCalls.Add(1)
	if e.is != nil {
		return e.is(target)
	}
	return false
}
func (e *boundaryError) Unwrap() error {
	e.unwrapCalls.Add(1)
	if e.unwrap != nil {
		return e.unwrap()
	}
	return nil
}

type boundaryPersistResult struct {
	receipt  core.Receipt
	err      error
	panicked bool
}

// Recover here is a test observation, not the implementation fix. It lets the
// old Is-panic selector record a real failure instead of crashing unrelated
// tests. A deadlocking reentrant error method also has a finite test boundary.
func persistWithinBoundary(t *testing.T, m *core.Machine, request core.Request, store core.GivenResponsibilityStore) boundaryPersistResult {
	t.Helper()
	done := make(chan boundaryPersistResult, 1)
	go func() {
		result := boundaryPersistResult{}
		defer func() {
			if recover() != nil {
				result.panicked = true
			}
			done <- result
		}()
		result.receipt, result.err = m.Persist(request, store)
	}()
	select {
	case result := <-done:
		return result
	case <-time.After(5 * time.Second):
		t.Fatal("Persist failed to return within the external-method reentry boundary")
		return boundaryPersistResult{}
	}
}

func fixedBoundaryError(t *testing.T, err error, code string) {
	t.Helper()
	// Do not invoke arbitrary Error/Is/Unwrap from the test assertion itself.
	value, ok := err.(*core.CoreError)
	if !ok || value.Code != code {
		t.Fatalf("expected normalized internal error category %s", code)
	}
}

func errorMethodCounts(t *testing.T, probe *boundaryError, is, unwrap int32) {
	t.Helper()
	if probe.errorCalls.Load() != 0 || probe.isCalls.Load() != is || probe.unwrapCalls.Load() != unwrap {
		t.Fatal("classification read external Error or repeated/skipped an expected error method")
	}
}

func newBoundaryPrepare(t *testing.T, f *fixture) (*core.Machine, core.Request) {
	t.Helper()
	m := machine(f)
	r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	if err != nil {
		t.Fatal(err)
	}
	return m, r
}

func boundaryFailureState(t *testing.T, m *core.Machine, before core.Snapshot, mode core.Mode, reason string) {
	t.Helper()
	after := state(t, m)
	if after.State.Mode != mode || after.State.Reason != reason || after.Pending == nil || !reflect.DeepEqual(after.Pending, before.Pending) || after.State.Revision != before.State.Revision || !reflect.DeepEqual(after.State.Intents, before.State.Intents) || !reflect.DeepEqual(after.State.Locked, before.State.Locked) {
		t.Fatal("external error changed accepted responsibility or lost its pending image")
	}
}

func TestBoundaryErrorIsPanicIsContained(t *testing.T) {
	f := loadFixture(t)
	m, r := newBoundaryPrepare(t, f)
	before := state(t, m)
	probe := &boundaryError{is: func(error) bool { panic("PUBLIC_IS_PANIC") }}
	result := persistWithinBoundary(t, m, r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
		return core.ResponsibilitySnapshot{}, probe
	}})
	if result.panicked {
		t.Fatal("external error Is panic escaped Persist")
	}
	fixedBoundaryError(t, result.err, "RESPONSIBILITY_PANIC")
	errorMethodCounts(t, probe, 1, 0)
	boundaryFailureState(t, m, before, core.Unknown, "WRITE_UNKNOWN")
	candidate, err := m.Acknowledge(result.receipt)
	requireError(t, err)
	noCandidate(t, candidate)
}

func TestBoundaryErrorUnwrapPanicIsContained(t *testing.T) {
	f := loadFixture(t)
	m, r := newBoundaryPrepare(t, f)
	before := state(t, m)
	probe := &boundaryError{unwrap: func() error { panic("PUBLIC_UNWRAP_PANIC") }}
	result := persistWithinBoundary(t, m, r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
		return core.ResponsibilitySnapshot{}, probe
	}})
	if result.panicked {
		t.Fatal("external error Unwrap panic escaped Persist")
	}
	fixedBoundaryError(t, result.err, "RESPONSIBILITY_PANIC")
	errorMethodCounts(t, probe, 1, 1)
	boundaryFailureState(t, m, before, core.Unknown, "WRITE_UNKNOWN")
}

func TestBoundaryErrorMethodsCanReenterStopAndSnapshot(t *testing.T) {
	f := loadFixture(t)
	for _, method := range []string{"Is", "Unwrap"} {
		for _, operation := range []string{"Stop", "Snapshot"} {
			t.Run(method+"-"+operation, func(t *testing.T) {
				m, r := newBoundaryPrepare(t, f)
				before := state(t, m)
				observedSnapshot := false
				reenter := func() {
					if operation == "Stop" {
						m.Stop()
						return
					}
					view, err := m.Snapshot()
					observedSnapshot = err == nil && view.State.Mode == core.Development && view.Pending != nil && view.State.Revision == before.State.Revision
				}
				probe := &boundaryError{}
				if method == "Is" {
					probe.is = func(error) bool { reenter(); return false }
				} else {
					probe.unwrap = func() error { reenter(); return nil }
				}
				result := persistWithinBoundary(t, m, r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
					return core.ResponsibilitySnapshot{}, probe
				}})
				if result.panicked {
					t.Fatal("reentrant external classification panicked")
				}
				fixedBoundaryError(t, result.err, "RESPONSIBILITY_FAILED")
				errorMethodCounts(t, probe, 1, 1)
				if operation == "Stop" {
					boundaryFailureState(t, m, before, core.Halted, "OPERATOR_STOP")
				} else {
					if !observedSnapshot {
						t.Fatal("error method could not inspect the active pending request")
					}
					boundaryFailureState(t, m, before, core.Unknown, "WRITE_UNKNOWN")
				}
				candidate, err := m.Acknowledge(result.receipt)
				requireError(t, err)
				noCandidate(t, candidate)
			})
		}
	}
}

func TestBoundaryStoppedClassificationCannotReplaceTerminalReason(t *testing.T) {
	f := loadFixture(t)
	for _, method := range []string{"Is", "Unwrap"} {
		t.Run(method, func(t *testing.T) {
			m, r := newBoundaryPrepare(t, f)
			before := state(t, m)
			probe := &boundaryError{}
			if method == "Is" {
				probe.is = func(target error) bool { m.Stop(); return target == core.ErrUnsupportedAtomicState }
			} else {
				probe.unwrap = func() error { m.Stop(); return core.ErrUnsupportedAtomicState }
			}
			result := persistWithinBoundary(t, m, r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
				m.Stop()
				return core.ResponsibilitySnapshot{}, probe
			}})
			if result.panicked || result.err != core.ErrUnsupportedAtomicState {
				t.Fatal("stopped callback did not return normalized unsupported category")
			}
			wantUnwrap := int32(0)
			if method == "Unwrap" {
				wantUnwrap = 1
			}
			errorMethodCounts(t, probe, 1, wantUnwrap)
			boundaryFailureState(t, m, before, core.Halted, "OPERATOR_STOP")
			candidate, err := m.Acknowledge(result.receipt)
			requireError(t, err)
			noCandidate(t, candidate)
		})
	}
}

func TestBoundaryWrappedUnsupportedAndUnknownErrorsAreNormalizedOnce(t *testing.T) {
	f := loadFixture(t)
	t.Run("ordinary-unknown", func(t *testing.T) {
		m, r := newBoundaryPrepare(t, f)
		before := state(t, m)
		probe := &boundaryError{}
		result := persistWithinBoundary(t, m, r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
			return core.ResponsibilitySnapshot{}, probe
		}})
		if result.panicked {
			t.Fatal("ordinary external classification panicked")
		}
		fixedBoundaryError(t, result.err, "RESPONSIBILITY_FAILED")
		errorMethodCounts(t, probe, 1, 1)
		boundaryFailureState(t, m, before, core.Unknown, "WRITE_UNKNOWN")
	})
	t.Run("standard-wrapped-unsupported", func(t *testing.T) {
		m, r := newBoundaryPrepare(t, f)
		before := state(t, m)
		wrapped := fmt.Errorf("public assumed store: %w", core.ErrUnsupportedAtomicState)
		result := persistWithinBoundary(t, m, r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
			return core.ResponsibilitySnapshot{}, wrapped
		}})
		if result.panicked || !errors.Is(result.err, core.ErrUnsupportedAtomicState) || result.err != core.ErrUnsupportedAtomicState {
			t.Fatal("legitimate wrapped unsupported lost its normalized sentinel")
		}
		boundaryFailureState(t, m, before, core.Halted, "UNSUPPORTED_ATOMIC_STATE")
	})
}

func pendingConflictObservation(t *testing.T, m *core.Machine, old, incoming core.CandidateQC1, before core.Snapshot) {
	t.Helper()
	after := state(t, m)
	if after.State.Mode != core.Halted || after.State.Reason != "CONFLICTING_QC1" || after.State.Revision != before.State.Revision {
		t.Fatal("pending valid conflict did not halt before applying candidate state")
	}
	if len(after.State.ConflictingQC1) != 2 || !reflect.DeepEqual(after.State.ConflictingQC1[0], fQC(t, old)) || !reflect.DeepEqual(after.State.ConflictingQC1[1], fQC(t, incoming)) {
		t.Fatal("pending conflict did not retain both complete verified public proofs")
	}
	if !reflect.DeepEqual(after.State.Locked, before.State.Locked) || !reflect.DeepEqual(after.State.Highest, before.State.Highest) || !reflect.DeepEqual(after.State.KnownQC1, before.State.KnownQC1) || !reflect.DeepEqual(after.State.Entries, before.State.Entries) || !reflect.DeepEqual(after.State.Intents, before.State.Intents) || after.State.View != before.State.View || after.State.ViewFloor != before.State.ViewFloor || after.State.ExitedBelow != before.State.ExitedBelow {
		t.Fatal("conflict applied an ordinary pending update")
	}
	// A stopped pending image may remain for diagnosis, but must never acquire
	// an acknowledged result. If retained, its original bytes remain intact.
	if after.Pending != nil && !reflect.DeepEqual(after.Pending, before.Pending) {
		t.Fatal("HALT rewrote the original pending responsibility")
	}
	changed := state(t, m)
	mutateState(&changed.State)
	if !reflect.DeepEqual(after, state(t, m)) {
		t.Fatal("pending conflict evidence retained snapshot aliases")
	}
}

func rejectPendingRequestAfterConflict(t *testing.T, m *core.Machine, r core.Request) {
	t.Helper()
	store := &assumedStore{}
	receipt, err := m.Persist(r, store)
	if err == nil || store.calls != 0 {
		t.Fatal("conflict-revoked request reached the assumed store")
	}
	candidate, err := m.Acknowledge(receipt)
	requireError(t, err)
	noCandidate(t, candidate)
}

func TestPendingConflictRevokesPreparedRequest(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	learn(t, m, f.qc["0A"])
	r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	if err != nil {
		t.Fatal(err)
	}
	before := state(t, m)
	_, conflict := m.PlanQC1(f.qc["0B"])
	if state(t, m).State.Mode != core.Halted {
		// The old-source selector records the concrete consequence too: the
		// ignored conflict still allows the original request to acknowledge
		// and to pass the development-only predicate.
		receipt, persistErr := m.Persist(r, &assumedStore{})
		if persistErr == nil {
			candidate, ackErr := m.Acknowledge(receipt)
			if ackErr == nil && m.Recheck(candidate) == nil {
				t.Fatal("pending conflict was ignored and the old candidate still passed Recheck")
			}
		}
		t.Fatal("pending conflict was rejected as busy instead of halting")
	}
	coreCode(t, conflict, "CONFLICTING_QC1")
	pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], before)
	rejectPendingRequestAfterConflict(t, m, r)
}

func planBoundaryPending(t *testing.T, f *fixture, operation string) (*core.Machine, core.Request, core.CandidateIntent) {
	t.Helper()
	m := machine(f)
	learn(t, m, f.qc["0A"])
	var old core.CandidateIntent
	var r core.Request
	var err error
	if operation == "learn" {
		enter(t, m, f, 1)
		first, e := m.PlanPrepare(prepare(t, f, 1, "A"), nil)
		if e != nil {
			t.Fatal(e)
		}
		old = ack(t, m, first)
		r, err = m.PlanQC1(f.qc["1A"])
	} else if operation == "prepare" {
		commit, p := commitFor(t, f.qc["0A"])
		first, e := m.PlanCommit(commit, p, f.qc["0A"])
		if e != nil {
			t.Fatal(e)
		}
		old = ack(t, m, first)
		r, err = m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	} else {
		first, e := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
		if e != nil {
			t.Fatal(e)
		}
		old = ack(t, m, first)
		switch operation {
		case "commit":
			commit, p := commitFor(t, f.qc["0A"])
			r, err = m.PlanCommit(commit, p, f.qc["0A"])
		case "exit":
			r, err = m.PlanTimeout()
		case "tc":
			r, err = m.PlanTC(f.tc[1])
		default:
			t.Fatal("unknown public pending-plan fixture")
		}
	}
	if err != nil {
		t.Fatal(err)
	}
	return m, r, old
}

func deliverBoundaryQC(t *testing.T, f *fixture, m *core.Machine, ingress string, q core.CandidateQC1) error {
	t.Helper()
	switch ingress {
	case "qc1":
		_, err := m.PlanQC1(q)
		return err
	case "prepare":
		_, err := m.PlanPrepare(prepare(t, f, state(t, m).State.View, "B"), &q)
		return err
	case "commit":
		commit, p := commitFor(t, q)
		_, err := m.PlanCommit(commit, p, q)
		return err
	default:
		t.Fatal("unknown public QC ingress")
	}
	return nil
}

func TestPendingConflictRevokesEveryPlanThroughAllQCIngresses(t *testing.T) {
	f := loadFixture(t)
	for _, operation := range []string{"prepare", "commit", "exit", "tc", "learn"} {
		for _, ingress := range []string{"qc1", "prepare", "commit"} {
			t.Run(operation+"-"+ingress, func(t *testing.T) {
				m, r, old := planBoundaryPending(t, f, operation)
				before := state(t, m)
				coreCode(t, deliverBoundaryQC(t, f, m, ingress, f.qc["0B"]), "CONFLICTING_QC1")
				pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], before)
				rejectPendingRequestAfterConflict(t, m, r)
				coreCode(t, m.Recheck(old), "HALTED")
			})
		}
	}
}

func TestPendingOnlyLearnedProofConflictStopsBeforeFirstACK(t *testing.T) {
	f := loadFixture(t)
	for _, ingress := range []string{"qc1", "prepare", "commit"} {
		t.Run(ingress, func(t *testing.T) {
			m := machine(f)
			r, err := m.PlanQC1(f.qc["0A"])
			if err != nil {
				t.Fatal(err)
			}
			before := state(t, m)
			if len(before.State.KnownQC1) != 0 || before.State.Locked != nil || before.Pending == nil || len(before.Pending.After.KnownQC1) != 1 {
				t.Fatal("pending-only proof premise is not distinct from accepted state")
			}
			coreCode(t, deliverBoundaryQC(t, f, m, ingress, f.qc["0B"]), "CONFLICTING_QC1")
			pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], before)
			rejectPendingRequestAfterConflict(t, m, r)
		})
	}
}

func TestPendingConflictDuringBlockedPersistCannotIssueReceipt(t *testing.T) {
	f := loadFixture(t)
	for _, ingress := range []string{"qc1", "prepare", "commit"} {
		t.Run(ingress, func(t *testing.T) {
			m, r, old := planBoundaryPending(t, f, "commit")
			before := state(t, m)
			store := &blockedAssumedStore{entered: make(chan struct{}, 1), release: make(chan struct{})}
			released := false
			defer func() {
				if !released {
					close(store.release)
				}
			}()
			done := make(chan boundaryPersistResult, 1)
			go func() { receipt, err := m.Persist(r, store); done <- boundaryPersistResult{receipt: receipt, err: err} }()
			select {
			case <-store.entered:
			case <-time.After(5 * time.Second):
				t.Fatal("assumed store did not enter")
			}
			coreCode(t, deliverBoundaryQC(t, f, m, ingress, f.qc["0B"]), "CONFLICTING_QC1")
			pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], before)
			close(store.release)
			released = true
			var result boundaryPersistResult
			select {
			case result = <-done:
			case <-time.After(5 * time.Second):
				t.Fatal("late assumed store response did not settle")
			}
			if result.err == nil || store.calls.Load() != 1 {
				t.Fatal("late response issued a receipt or repeated store entry")
			}
			candidate, err := m.Acknowledge(result.receipt)
			requireError(t, err)
			noCandidate(t, candidate)
			coreCode(t, m.Recheck(old), "HALTED")
			pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], before)
		})
	}
}

func TestPendingConflictAfterReceiptIssuanceCannotAcknowledge(t *testing.T) {
	f := loadFixture(t)
	for _, ingress := range []string{"qc1", "prepare", "commit"} {
		t.Run(ingress, func(t *testing.T) {
			m, r, old := planBoundaryPending(t, f, "commit")
			before := state(t, m)
			receipt, err := m.Persist(r, &assumedStore{})
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(before, state(t, m)) {
				t.Fatal("receipt issuance applied pending state")
			}
			coreCode(t, deliverBoundaryQC(t, f, m, ingress, f.qc["0B"]), "CONFLICTING_QC1")
			pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], before)
			candidate, err := m.Acknowledge(receipt)
			requireError(t, err)
			noCandidate(t, candidate)
			coreCode(t, m.Recheck(old), "HALTED")
			rejectPendingRequestAfterConflict(t, m, r)
		})
	}
}

func TestPendingNonconflictingAndInvalidEvidencePreservePending(t *testing.T) {
	f := loadFixture(t)
	for _, ingress := range []string{"qc1", "prepare", "commit"} {
		for _, input := range []string{"same", "new-nonconflict", "zero", "bad-signature"} {
			t.Run(ingress+"-"+input, func(t *testing.T) {
				m, r, _ := planBoundaryPending(t, f, "prepare")
				before := state(t, m)
				q := f.qc["0A"]
				switch input {
				case "new-nonconflict":
					q = f.qc["1A"]
				case "zero":
					q = core.CandidateQC1{}
				case "bad-signature":
					var err error
					q, err = f.given.InspectQC1(f.badSignature)
					requireError(t, err)
				}
				var err error
				// Zero handles have no canonical commit bytes; use a separate
				// valid envelope so only the absent evidence is being exercised.
				if ingress == "commit" && (input == "zero" || input == "bad-signature") {
					commit, p := commitFor(t, f.qc["0A"])
					_, err = m.PlanCommit(commit, p, q)
				} else {
					err = deliverBoundaryQC(t, f, m, ingress, q)
				}
				requireError(t, err)
				if !reflect.DeepEqual(before, state(t, m)) {
					t.Fatal("nonterminal evidence halted or rewrote pending state")
				}
				candidate := ack(t, m, r)
				if _, ok := candidate.Snapshot(); !ok {
					t.Fatal("ordinary pending request could not complete after rejected evidence")
				}
				if err := m.Recheck(candidate); err != nil {
					t.Fatal(err)
				}
			})
		}
	}
}

func TestPendingMachineRejectsRealProofFromOtherCompleteContext(t *testing.T) {
	f := loadFixture(t)
	// Keep the existing, cryptographically checked original-context handle.
	// It becomes foreign to a new Machine; no edited certificate or new
	// signature is needed. Only the BASE proposal bytes use the new context.
	q := f.qc["0A"]
	foreign := f.ctx
	foreign.ChainIDLE[31] ^= 1
	p := contextwire.Prepare{Version: contextwire.FormatVersion, Context: foreign, View: 0, BlockHash: f.blocks["A"]}
	ownPrepare, err := contextwire.EncodePrepare(p)
	if err != nil {
		t.Fatal(err)
	}
	c, err := contextid.LinkedCommit(p)
	if err != nil {
		t.Fatal(err)
	}
	ownCommit, err := contextwire.EncodeCommit(c)
	if err != nil {
		t.Fatal(err)
	}
	for _, ingress := range []string{"qc1", "prepare", "commit"} {
		t.Run(ingress, func(t *testing.T) {
			m := core.NewGiven(safetyrecord.UnverifiedBinding{Context: foreign, ConsensusKeyID: f.members[0].KeyID})
			r, err := m.PlanPrepare(ownPrepare, nil)
			if err != nil {
				t.Fatal(err)
			}
			before := state(t, m)
			switch ingress {
			case "qc1":
				_, err = m.PlanQC1(q)
			case "prepare":
				_, err = m.PlanPrepare(ownPrepare, &q)
			case "commit":
				_, err = m.PlanCommit(ownCommit, ownPrepare, q)
			}
			coreCode(t, err, "QC1_CONTEXT")
			if !reflect.DeepEqual(before, state(t, m)) {
				t.Fatal("valid foreign-context proof halted or changed the own-context pending request")
			}
			candidate := ack(t, m, r)
			image, ok := candidate.Snapshot()
			if !ok || image.Purpose != contextwire.PreparePurpose {
				t.Fatal("own-context pending request did not produce its PREPARE candidate")
			}
			if err := m.Recheck(candidate); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestAcknowledgementAndConflictLinearization(t *testing.T) {
	f := loadFixture(t)
	t.Run("ack-first-then-conflict-revokes-new-candidate", func(t *testing.T) {
		m, r, old := planBoundaryPending(t, f, "commit")
		receipt, err := m.Persist(r, &assumedStore{})
		if err != nil {
			t.Fatal(err)
		}
		candidate, err := m.Acknowledge(receipt)
		if err != nil {
			t.Fatal(err)
		}
		if _, ok := candidate.Snapshot(); !ok {
			t.Fatal("ACK-first premise had no new candidate")
		}
		if err := m.Recheck(candidate); err != nil {
			t.Fatal(err)
		}
		acknowledged := state(t, m)
		_, err = m.PlanQC1(f.qc["0B"])
		coreCode(t, err, "CONFLICTING_QC1")
		pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], acknowledged)
		coreCode(t, m.Recheck(candidate), "HALTED")
		coreCode(t, m.Recheck(old), "HALTED")
	})
	t.Run("single-barrier-race-allows-either-serial-order", func(t *testing.T) {
		m, r, old := planBoundaryPending(t, f, "commit")
		before := state(t, m)
		receipt, err := m.Persist(r, &assumedStore{})
		if err != nil {
			t.Fatal(err)
		}
		type ackResult struct {
			candidate core.CandidateIntent
			err       error
		}
		ready := make(chan struct{}, 2)
		start := make(chan struct{})
		ackDone := make(chan ackResult, 1)
		conflictDone := make(chan error, 1)
		go func() {
			ready <- struct{}{}
			<-start
			candidate, err := m.Acknowledge(receipt)
			ackDone <- ackResult{candidate, err}
		}()
		go func() { ready <- struct{}{}; <-start; _, err := m.PlanQC1(f.qc["0B"]); conflictDone <- err }()
		for i := 0; i < 2; i++ {
			select {
			case <-ready:
			case <-time.After(5 * time.Second):
				t.Fatal("race worker did not reach the common barrier")
			}
		}
		close(start)
		var acknowledged ackResult
		select {
		case acknowledged = <-ackDone:
		case <-time.After(5 * time.Second):
			t.Fatal("racing ACK did not settle")
		}
		select {
		case err = <-conflictDone:
		case <-time.After(5 * time.Second):
			t.Fatal("racing conflict did not settle")
		}
		coreCode(t, err, "CONFLICTING_QC1")
		if acknowledged.err == nil {
			if _, ok := acknowledged.candidate.Snapshot(); !ok {
				t.Fatal("successful racing ACK returned no candidate")
			}
			if before.Pending == nil {
				t.Fatal("race lacked a proposed acknowledged image")
			}
			expected := core.Snapshot{State: before.Pending.After}
			pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], expected)
			coreCode(t, m.Recheck(acknowledged.candidate), "HALTED")
			t.Log("single observed linearization: ACK before conflict")
		} else {
			noCandidate(t, acknowledged.candidate)
			value, ok := acknowledged.err.(*core.CoreError)
			if !ok || (value.Code != "STALE_RECEIPT" && value.Code != "RECEIPT_OWNER") {
				t.Fatal("racing rejected ACK returned an unexpected category")
			}
			pendingConflictObservation(t, m, f.qc["0A"], f.qc["0B"], before)
			t.Log("single observed linearization: conflict before ACK")
		}
		coreCode(t, m.Recheck(old), "HALTED")
		// This is one actual concurrent schedule, not exhaustive scheduling
		// or proof that both serial orders occurred in this process.
	})
}

func TestBoundaryHaltedAndUnknownModesStaySticky(t *testing.T) {
	f := loadFixture(t)
	for _, mode := range []string{"halted", "unknown"} {
		t.Run(mode, func(t *testing.T) {
			m := machine(f)
			learn(t, m, f.qc["0A"])
			r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
			if err != nil {
				t.Fatal(err)
			}
			if mode == "halted" {
				m.Stop()
			} else {
				_, err = m.Persist(r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
					return core.ResponsibilitySnapshot{}, errors.New("public unknown completion")
				}})
				fixedBoundaryError(t, err, "RESPONSIBILITY_FAILED")
			}
			before := state(t, m)
			for _, ingress := range []string{"qc1", "prepare", "commit"} {
				requireError(t, deliverBoundaryQC(t, f, m, ingress, f.qc["0B"]))
				if !reflect.DeepEqual(before, state(t, m)) {
					t.Fatal("terminal mode accepted a new conflict or changed stop reason")
				}
			}
			m.Stop()
			if !reflect.DeepEqual(before, state(t, m)) {
				t.Fatal("later Stop overwrote the earlier terminal mode or reason")
			}
		})
	}
}
