//go:build linux && !android

package consensuscore_test

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
	"superfast.local/node/internal/protocol/safetylog"
	"superfast.local/node/internal/protocol/safetyrecord"
	core "superfast.local/node/tests/consensus-core-candidate"
)

// Expectations come from the independent explicit table and the old public
// corpus, not from this kernel. These tests never generate signatures. The
// echoed complete responsibility receipt below is only an in-memory assumption;
// neither it nor a successful candidate recheck is production durability or a
// voting/signing permission.
type contextJSON struct {
	NetworkID   string `json:"networkID"`
	ChainIDLE   string `json:"chainIDLE"`
	GenesisHash string `json:"genesisHash"`
	Height      string `json:"height"`
	RulesDigest string `json:"rulesDigest"`
	SetDigest   string `json:"setDigest"`
	ParentHash  string `json:"parentHash"`
}
type memberJSON struct {
	IDHex        string `json:"idHex"`
	KeyIDHex     string `json:"keyIDHex"`
	Weight       string `json:"weight"`
	PublicKeyHex string `json:"publicKeyHex"`
	PoPHex       string `json:"popHex"`
}
type corpusJSON struct {
	Bootstraps []struct {
		ID        string `json:"id"`
		Bootstrap struct {
			Context contextJSON  `json:"context"`
			Members []memberJSON `json:"members"`
		} `json:"bootstrap"`
	} `json:"bootstraps"`
	Histories []struct {
		ID    string `json:"id"`
		Steps []struct {
			ID        string `json:"id"`
			Operation string `json:"operation"`
			ValueHex  string `json:"valueHex"`
			TCHex     string `json:"tcHex"`
		} `json:"steps"`
	} `json:"histories"`
	ObserveCases []struct {
		ID       string `json:"id"`
		ValueHex string `json:"valueHex"`
	} `json:"observeCases"`
}
type factLock struct {
	View  string `json:"view"`
	Block string `json:"block"`
}
type safetyFacts struct {
	Safe1Cases []struct {
		ID      string    `json:"id"`
		View    string    `json:"view"`
		Block   string    `json:"block"`
		Lock    *factLock `json:"lock"`
		Justify *struct {
			View  string `json:"qview"`
			Block string `json:"qblock"`
		} `json:"justify"`
		ExpectedAccept bool `json:"expectedAccept"`
	} `json:"safe1Cases"`
	SequenceCases []struct {
		ID       string `json:"id"`
		Expected struct {
			Mode        string    `json:"mode"`
			View        string    `json:"view"`
			Floor       string    `json:"floor"`
			ExitedBelow string    `json:"exitedBelow"`
			Lock        *factLock `json:"lock"`
		} `json:"expected"`
	} `json:"sequenceCases"`
}
type fixture struct {
	ctx          contextwire.Context
	members      []core.GivenMember
	given        *core.GivenCertificates
	qc           map[string]core.CandidateQC1
	tc           map[uint64]core.CandidateTC
	rawQC        map[string][]byte
	rawTC        map[uint64][]byte
	blocks       map[string][32]byte
	badSignature []byte
	facts        safetyFacts
}

func vectorPath(t *testing.T, env, relative string) string {
	t.Helper()
	if value := os.Getenv(env); value != "" {
		return value
	}
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("public fixture source path unavailable")
	}
	return filepath.Join(filepath.Dir(file), "..", "..", "..", filepath.FromSlash(relative))
}
func readJSON(t *testing.T, name string, out any) {
	t.Helper()
	data, err := os.ReadFile(name)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, out); err != nil {
		t.Fatal(err)
	}
}
func hexBytes(t *testing.T, text string) []byte {
	t.Helper()
	value, err := hex.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	return value
}
func fixed32(t *testing.T, text string) [32]byte {
	t.Helper()
	value := hexBytes(t, text)
	if len(value) != 32 {
		t.Fatal("fixed public input is not 32 bytes")
	}
	var result [32]byte
	copy(result[:], value)
	return result
}
func decimal64(t *testing.T, text string) uint64 {
	t.Helper()
	n, err := strconv.ParseUint(text, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	return n
}
func fixtureContext(t *testing.T, value contextJSON) contextwire.Context {
	t.Helper()
	return contextwire.Context{NetworkID: fixed32(t, value.NetworkID), ChainIDLE: fixed32(t, value.ChainIDLE),
		GenesisHash: fixed32(t, value.GenesisHash), Height: decimal64(t, value.Height), RulesDigest: fixed32(t, value.RulesDigest),
		SetDigest: fixed32(t, value.SetDigest), ParentHash: fixed32(t, value.ParentHash)}
}
func loadFixture(t *testing.T) *fixture {
	t.Helper()
	var proof, timeout corpusJSON
	readJSON(t, vectorPath(t, "CONSENSUS_CORE_PROOF_VECTORS", "tests/vectors/consensus/proof-image-v0.1.json"), &proof)
	readJSON(t, vectorPath(t, "CONSENSUS_CORE_TIMEOUT_VECTORS", "tests/vectors/consensus/timeout-journal-v0.1.json"), &timeout)
	f := &fixture{qc: make(map[string]core.CandidateQC1), tc: make(map[uint64]core.CandidateTC), rawQC: make(map[string][]byte), rawTC: make(map[uint64][]byte), blocks: make(map[string][32]byte)}
	for _, entry := range proof.Bootstraps {
		if entry.ID != "base" {
			continue
		}
		f.ctx = fixtureContext(t, entry.Bootstrap.Context)
		for _, member := range entry.Bootstrap.Members {
			weight, ok := new(big.Int).SetString(member.Weight, 10)
			if !ok {
				t.Fatal("public weight decimal")
			}
			f.members = append(f.members, core.GivenMember{ID: fixed32(t, member.IDHex), KeyID: fixed32(t, member.KeyIDHex),
				Weight: weight, PublicKey: hexBytes(t, member.PublicKeyHex), PoP: hexBytes(t, member.PoPHex)})
		}
	}
	var err error
	f.given, err = core.NewGivenCertificates(f.ctx, f.members)
	if err != nil {
		t.Fatal(err)
	}
	for _, history := range proof.Histories {
		for _, step := range history.Steps {
			if step.Operation != "qc1" {
				continue
			}
			label := ""
			switch step.ID {
			case "qc1-view0":
				label = "0A"
			case "qc1-view1":
				label = "1A"
			case "conflicting-qc1-terminal":
				label = "1B"
			case "archived-view0-conflict-terminal":
				label = "0B"
			}
			if label == "" {
				continue
			}
			raw := hexBytes(t, step.ValueHex)
			q, err := f.given.InspectQC1(raw)
			if err != nil {
				t.Fatalf("fixed %s: %v", step.ID, err)
			}
			f.qc[label], f.rawQC[label] = q, raw
		}
	}
	for _, entry := range proof.ObserveCases {
		switch entry.ID {
		case "future-qc1-no-floor-entry":
			raw := hexBytes(t, entry.ValueHex)
			q, err := f.given.InspectQC1(raw)
			if err != nil {
				t.Fatal(err)
			}
			f.qc["3A"], f.rawQC["3A"] = q, raw
		case "bad-signature-does-not-halt":
			f.badSignature = hexBytes(t, entry.ValueHex)
		case "same-id-different-valid-proof-no-replace":
			raw := hexBytes(t, entry.ValueHex)
			q, err := f.given.InspectQC1(raw)
			if err != nil {
				t.Fatal(err)
			}
			f.qc["1A-alt"], f.rawQC["1A-alt"] = q, raw
		}
	}
	for _, history := range timeout.Histories {
		if history.ID != "advance-one-two-max" {
			continue
		}
		for _, step := range history.Steps {
			raw := hexBytes(t, step.TCHex)
			candidate, err := f.given.InspectTC(raw)
			if err != nil {
				t.Fatal(err)
			}
			view, ok := candidate.Snapshot()
			if !ok {
				t.Fatal("fixed TC absent")
			}
			f.tc[view.Exit.TargetView], f.rawTC[view.Exit.TargetView] = candidate, raw
		}
	}
	for _, label := range []string{"0A", "0B", "1A", "1B", "3A"} {
		view, ok := f.qc[label].Snapshot()
		if !ok {
			t.Fatalf("missing fixed QC %s", label)
		}
		if strconv.FormatUint(view.Prepare.View, 10) != label[:len(label)-1] {
			t.Fatalf("fixed QC view label %s", label)
		}
		block := label[len(label)-1:]
		if prior, ok := f.blocks[block]; ok && prior != view.Prepare.BlockHash {
			t.Fatal("fixed block differs across views")
		}
		f.blocks[block] = view.Prepare.BlockHash
	}
	for _, target := range []uint64{1, 2, math.MaxUint64} {
		if _, ok := f.tc[target].Snapshot(); !ok {
			t.Fatalf("missing TC %d", target)
		}
	}
	readJSON(t, vectorPath(t, "CONSENSUS_CORE_SAFETY_FACTS", "tests/protocol/consensus-core-candidate/testdata/safety-facts.json"), &f.facts)
	if len(f.facts.Safe1Cases) != 5 || len(f.facts.SequenceCases) < 8 {
		t.Fatal("independent fact table is incomplete")
	}
	return f
}
func machine(f *fixture) *core.Machine {
	return core.NewGiven(safetyrecord.UnverifiedBinding{Context: f.ctx, ConsensusKeyID: f.members[0].KeyID})
}
func state(t *testing.T, m *core.Machine) core.Snapshot {
	t.Helper()
	value, err := m.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	return value
}
func prepare(t *testing.T, f *fixture, view uint64, block string) []byte {
	t.Helper()
	raw, err := contextwire.EncodePrepare(contextwire.Prepare{Version: contextwire.FormatVersion, Context: f.ctx, View: view, BlockHash: f.blocks[block]})
	if err != nil {
		t.Fatal(err)
	}
	return raw
}
func commitFor(t *testing.T, q core.CandidateQC1) ([]byte, []byte) {
	t.Helper()
	view, ok := q.Snapshot()
	if !ok {
		t.Fatal("QC premise absent")
	}
	value, err := contextid.LinkedCommit(view.Prepare)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := contextwire.EncodeCommit(value)
	if err != nil {
		t.Fatal(err)
	}
	return raw, view.PrepareBytes
}
func coreCode(t *testing.T, err error, code string) {
	t.Helper()
	var value *core.CoreError
	if !errors.As(err, &value) || value.Code != code {
		t.Fatalf("expected %s, got %v", code, err)
	}
}
func requireError(t *testing.T, err error) {
	t.Helper()
	if err == nil {
		t.Fatal("expected explicit rejection")
	}
}
func noCandidate(t *testing.T, candidate core.CandidateIntent) {
	t.Helper()
	if _, ok := candidate.Snapshot(); ok {
		t.Fatal("unexpected candidate action")
	}
}

type assumedStore struct {
	calls int
	hook  func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error)
}

func (s *assumedStore) PersistCandidate(value core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
	s.calls++
	if s.hook != nil {
		return s.hook(value)
	}
	// Complete public structural echo only. No file, fsync, signer or durable
	// production store is supplied by this deliberately assumed test port.
	return value, nil
}

type blockedAssumedStore struct {
	calls   atomic.Int32
	entered chan struct{}
	release chan struct{}
}

func (s *blockedAssumedStore) PersistCandidate(value core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
	s.calls.Add(1)
	s.entered <- struct{}{}
	<-s.release
	return value, nil
}
func ack(t *testing.T, m *core.Machine, request core.Request) core.CandidateIntent {
	t.Helper()
	before := state(t, m)
	receipt, err := m.Persist(request, &assumedStore{})
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(state(t, m).State, before.State) {
		t.Fatal("Persist prematurely applied candidate state")
	}
	candidate, err := m.Acknowledge(receipt)
	if err != nil {
		t.Fatal(err)
	}
	after := state(t, m)
	if after.Pending != nil || after.State.Revision != before.State.Revision+1 {
		t.Fatal("ACK did not install exactly one candidate revision")
	}
	return candidate
}
func enter(t *testing.T, m *core.Machine, f *fixture, target uint64) {
	t.Helper()
	if target == 0 {
		return
	}
	r, err := m.PlanTC(f.tc[target])
	if err != nil {
		t.Fatal(err)
	}
	noCandidate(t, ack(t, m, r))
}
func learn(t *testing.T, m *core.Machine, q core.CandidateQC1) {
	t.Helper()
	r, err := m.PlanQC1(q)
	if err != nil {
		t.Fatal(err)
	}
	noCandidate(t, ack(t, m, r))
}
func factState(t *testing.T, f *fixture, id string, m *core.Machine) {
	t.Helper()
	actual := state(t, m).State
	for _, entry := range f.facts.SequenceCases {
		if entry.ID != id {
			continue
		}
		expected := entry.Expected
		if string(actual.Mode) != expected.Mode || actual.View != decimal64(t, expected.View) || actual.ViewFloor != decimal64(t, expected.Floor) || actual.ExitedBelow != decimal64(t, expected.ExitedBelow) {
			t.Fatalf("independent state fact %s: mode/view/floor/EXIT differ", id)
		}
		if expected.Lock == nil {
			if actual.Locked != nil {
				t.Fatal("unexpected lock")
			}
		} else if actual.Locked == nil || actual.Locked.Prepare.View != decimal64(t, expected.Lock.View) || actual.Locked.Prepare.BlockHash != f.blocks[expected.Lock.Block] {
			t.Fatalf("independent lock fact %s differs", id)
		}
		return
	}
	t.Fatalf("missing independent sequence %s", id)
}
func conflictEvidence(t *testing.T, m *core.Machine, old, incoming core.CandidateQC1) {
	t.Helper()
	view := state(t, m)
	if view.State.Mode != core.Halted || view.State.Reason != "CONFLICTING_QC1" || view.Pending != nil {
		t.Fatal("conflicting valid proof did not stop before proposing state")
	}
	if len(view.State.ConflictingQC1) != 2 || !reflect.DeepEqual(view.State.ConflictingQC1[0], fQC(t, old)) || !reflect.DeepEqual(view.State.ConflictingQC1[1], fQC(t, incoming)) {
		t.Fatal("HALT did not retain both complete public conflict proofs")
	}
	changed := state(t, m)
	mutateState(&changed.State)
	if !reflect.DeepEqual(view, state(t, m)) {
		t.Fatal("conflict proof observation aliases private retained evidence")
	}
}

func TestIndependentSafe1TableUsesRealPrepareRequests(t *testing.T) {
	f := loadFixture(t)
	for _, entry := range f.facts.Safe1Cases {
		t.Run(entry.ID, func(t *testing.T) {
			m := machine(f)
			if entry.Lock != nil {
				learn(t, m, f.qc[entry.Lock.View+entry.Lock.Block])
			}
			enter(t, m, f, decimal64(t, entry.View))
			var justify *core.CandidateQC1
			if entry.Justify != nil {
				value := f.qc[entry.Justify.View+entry.Justify.Block]
				justify = &value
			}
			before := state(t, m)
			r, err := m.PlanPrepare(prepare(t, f, decimal64(t, entry.View), entry.Block), justify)
			if (err == nil) != entry.ExpectedAccept {
				t.Fatalf("independent Safe1 expected %v, got %v", entry.ExpectedAccept, err)
			}
			if err != nil {
				// The abstract Safe1 predicate only expects rejection here. Actual
				// verified 0A/0B proofs also trigger the separate conflict rule.
				if entry.ID == "equal-view-justify-cannot-replace-lock" {
					coreCode(t, err, "CONFLICTING_QC1")
					conflictEvidence(t, m, f.qc["0A"], f.qc["0B"])
					if state(t, m).State.Revision != before.State.Revision || !reflect.DeepEqual(state(t, m).State.Locked, before.State.Locked) {
						t.Fatal("conflict consumed a candidate revision or changed lock")
					}
				} else if !reflect.DeepEqual(before, state(t, m)) {
					t.Fatal("ordinary Safe1 rejection changed state")
				}
				return
			}
			candidate := ack(t, m, r)
			if _, ok := candidate.Snapshot(); !ok {
				t.Fatal("positive Safe1 case had no candidate intent")
			}
			if err := m.Recheck(candidate); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestPrepareCommitProgressIsCandidateOnlyAndAckSeparated(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	raw := prepare(t, f, 0, "A")
	r, err := m.PlanPrepare(raw, nil)
	if err != nil {
		t.Fatal(err)
	}
	pending := state(t, m)
	if pending.Pending == nil || len(pending.State.Intents) != 0 || len(pending.Pending.After.Intents) != 1 {
		t.Fatal("pending PREPARE does not separate proposed and accepted state")
	}
	factState(t, f, "first-intent-before-ack-emits-no-post-ack-candidate", m)
	noCandidate(t, core.CandidateIntent{})
	requestView, ok := r.Snapshot()
	if !ok {
		t.Fatal("request absent")
	}
	event, err := safetyrecord.Decode(requestView.CanonicalIntentRecord, safetyrecord.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	if event.Kind != safetyrecord.KindIntent || !bytes.Equal(event.Preimage, raw) {
		t.Fatal("request did not use old canonical intent codec")
	}
	changedRequest, _ := r.Snapshot()
	changedRequest.CanonicalIntentRecord[0] ^= 1
	changedRequest.After.Intents[0].Preimage[0] ^= 1
	unchangedRequest, _ := r.Snapshot()
	if !reflect.DeepEqual(requestView, unchangedRequest) {
		t.Fatal("pending intent record or image retained snapshot slices")
	}
	candidate := ack(t, m, r)
	view, ok := candidate.Snapshot()
	if !ok || view.Purpose != contextwire.PreparePurpose || !bytes.Equal(view.Preimage, raw) || view.Trust != core.UnverifiedDevelopment {
		t.Fatal("unverified PREPARE candidate differs")
	}
	factState(t, f, "exact-first-intent-ack-produces-one-unverified-candidate", m)
	if err := m.Recheck(candidate); err != nil {
		t.Fatal(err)
	}
	learn(t, m, f.qc["0A"])
	commit, p := commitFor(t, f.qc["0A"])
	r2, err := m.PlanCommit(commit, p, f.qc["0A"])
	if err != nil {
		t.Fatal(err)
	}
	if state(t, m).State.Locked == nil {
		t.Fatal("QC1 was not learned before second candidate")
	}
	c2 := ack(t, m, r2)
	v2, ok := c2.Snapshot()
	if !ok || v2.Purpose != contextwire.CommitPurpose || !bytes.Equal(v2.Preimage, commit) || !bytes.Equal(v2.PrepareBytes, p) {
		t.Fatal("COMMIT candidate lost complete canonical binding")
	}
	if err := m.Recheck(c2); err != nil {
		t.Fatal(err)
	}
	if v2.Justify == nil || v2.Justify.ID != fQC(t, f.qc["0A"]).ID {
		t.Fatal("COMMIT candidate lost exact QC1 ID")
	}
	v2.Preimage[0] ^= 1
	v2.PrepareBytes[0] ^= 1
	mutateQC(v2.Justify)
	owned, _ := c2.Snapshot()
	if !bytes.Equal(owned.Preimage, commit) || !bytes.Equal(owned.PrepareBytes, p) {
		t.Fatal("COMMIT snapshot aliases canonical input")
	}
	if err := m.Recheck(c2); err != nil {
		t.Fatal("mutated public COMMIT snapshot changed candidate")
	}
}
func fQC(t *testing.T, q core.CandidateQC1) core.QC1Snapshot {
	t.Helper()
	value, ok := q.Snapshot()
	if !ok {
		t.Fatal("QC absent")
	}
	return value
}

func TestOldFutureQCAndTCBoundaries(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	_, err := m.PlanQC1(f.qc["1A"])
	coreCode(t, err, "FUTURE_QC1_ENTRY_REQUIRED")
	factState(t, f, "future-single-qc1-does-not-enter-or-raise-lock", m)
	_, err = m.PlanQC1(f.qc["3A"])
	coreCode(t, err, "FUTURE_QC1_ENTRY_REQUIRED")
	enter(t, m, f, 2)
	learn(t, m, f.qc["1A"])
	commit, p := commitFor(t, f.qc["1A"])
	_, err = m.PlanCommit(commit, p, f.qc["1A"])
	coreCode(t, err, "EXITED_OR_OLD_VIEW")
	factState(t, f, "old-qc1-learns-lock-without-view-regression-or-old-vote", m)
	before := state(t, m)
	_, err = m.PlanTC(f.tc[1])
	coreCode(t, err, "STALE_TC")
	if !reflect.DeepEqual(before, state(t, m)) {
		t.Fatal("old TC regressed state")
	}
}

func TestDuplicatesPhaseConflictAndConflictingQC1Halt(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	if err != nil {
		t.Fatal(err)
	}
	ack(t, m, r)
	_, err = m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	coreCode(t, err, "DUPLICATE_INTENT")
	_, err = m.PlanPrepare(prepare(t, f, 0, "B"), nil)
	coreCode(t, err, "CONFLICTING_INTENT")
	b, p := commitFor(t, f.qc["0B"])
	_, err = m.PlanCommit(b, p, f.qc["0B"])
	coreCode(t, err, "PHASE_BLOCK_CONFLICT")
	if state(t, m).State.Locked != nil || len(state(t, m).State.Intents) != 1 {
		t.Fatal("failed phase conflict changed state")
	}
	other := machine(f)
	enter(t, other, f, 2)
	learn(t, other, f.qc["1A"])
	_, err = other.PlanQC1(f.qc["1A"])
	coreCode(t, err, "DUPLICATE_QC1")
	alt := fQC(t, f.qc["1A-alt"])
	original := fQC(t, f.qc["1A"])
	if alt.ID != original.ID || bytes.Equal(alt.CertificateBytes, original.CertificateBytes) {
		t.Fatal("independent alternate-proof premise missing")
	}
	_, err = other.PlanQC1(f.qc["1A-alt"])
	coreCode(t, err, "DUPLICATE_QC1")
	_, err = other.PlanQC1(f.qc["1B"])
	coreCode(t, err, "CONFLICTING_QC1")
	factState(t, f, "equal-view-conflicting-valid-qc1-halts", other)
	conflictEvidence(t, other, f.qc["1A"], f.qc["1B"])
	_, err = other.PlanTimeout()
	coreCode(t, err, "HALTED")
	for _, operation := range []string{"prepare", "old-commit"} {
		t.Run("conflict-through-"+operation, func(t *testing.T) {
			m := machine(f)
			enter(t, m, f, 2)
			learn(t, m, f.qc["1A"])
			before := state(t, m)
			if operation == "prepare" {
				incoming := f.qc["1B"]
				_, err = m.PlanPrepare(prepare(t, f, 2, "B"), &incoming)
			} else {
				oldCommit, oldPrepare := commitFor(t, f.qc["1B"])
				_, err = m.PlanCommit(oldCommit, oldPrepare, f.qc["1B"])
			}
			coreCode(t, err, "CONFLICTING_QC1")
			factState(t, f, "equal-view-conflicting-valid-qc1-halts", m)
			conflictEvidence(t, m, f.qc["1A"], f.qc["1B"])
			after := state(t, m)
			if after.State.Revision != before.State.Revision || len(after.State.Intents) != 0 || !reflect.DeepEqual(after.State.Locked, before.State.Locked) {
				t.Fatal("rejected conflict consumed a request or changed accepted lock")
			}
		})
	}
}

func TestPrepareRecheckRejectsAfterLearningHigherConflictingLock(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	enter(t, m, f, 2)
	raw := prepare(t, f, 2, "A")
	r, err := m.PlanPrepare(raw, nil)
	if err != nil {
		t.Fatal(err)
	}
	candidate := ack(t, m, r)
	if err := m.Recheck(candidate); err != nil {
		t.Fatal(err)
	}
	// This is a newly learned higher lock, not two same-view QC proofs.
	// The already acknowledged original intent must remain, but is no longer
	// a candidate that passes the current Safe1 predicate.
	learn(t, m, f.qc["1B"])
	coreCode(t, m.Recheck(candidate), "SAFE1_LOCK")
	after := state(t, m)
	if after.State.Mode != core.Development || len(after.State.Intents) != 1 || !bytes.Equal(after.State.Intents[0].Preimage, raw) || after.State.Locked == nil || after.State.Locked.ID != fQC(t, f.qc["1B"]).ID {
		t.Fatal("recheck invalidation forgot original intent or higher lock")
	}
	justify := f.qc["1B"]
	_, err = m.PlanPrepare(prepare(t, f, 2, "B"), &justify)
	coreCode(t, err, "CONFLICTING_INTENT")
	if !reflect.DeepEqual(after, state(t, m)) {
		t.Fatal("same-slot retry replaced the original intent")
	}
}

func TestExitAndTCNeverClearLockOrAdvanceHeight(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	learn(t, m, f.qc["0A"])
	r, err := m.PlanTimeout()
	if err != nil {
		t.Fatal(err)
	}
	if state(t, m).State.ExitedBelow != 0 {
		t.Fatal("pending EXIT applied before ACK")
	}
	c := ack(t, m, r)
	view, ok := c.Snapshot()
	if !ok || view.Purpose != contextwire.ExitPurpose || view.View != 1 {
		t.Fatal("no nonempty unverified EXIT candidate")
	}
	if err := m.Recheck(c); err != nil {
		t.Fatal(err)
	}
	commit, p := commitFor(t, f.qc["0A"])
	_, err = m.PlanCommit(commit, p, f.qc["0A"])
	coreCode(t, err, "EXITED_OR_OLD_VIEW")
	factState(t, f, "exit-preserves-lock-without-entering-or-advancing-height", m)
	enter(t, m, f, 2)
	_, err = m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	requireError(t, err)
	factState(t, f, "tc-entry-preserves-lock-and-bans-old-vote", m)
	if state(t, m).State.Binding.Context.Height != f.ctx.Height {
		t.Fatal("EXIT/TC advanced height")
	}
	requireError(t, m.Recheck(c))
}

func TestCompleteContextPhaseAndCommitReferenceReject(t *testing.T) {
	f := loadFixture(t)
	changes := []struct {
		name  string
		alter func(*contextwire.Context)
	}{
		{"network", func(c *contextwire.Context) { c.NetworkID[0] ^= 1 }},
		{"chainID-high-bit", func(c *contextwire.Context) { c.ChainIDLE[31] ^= 0x80 }},
		{"genesis", func(c *contextwire.Context) { c.GenesisHash[0] ^= 1 }},
		{"height", func(c *contextwire.Context) { c.Height++ }},
		{"rules", func(c *contextwire.Context) { c.RulesDigest[0] ^= 1 }},
		{"set", func(c *contextwire.Context) { c.SetDigest[0] ^= 1 }},
		{"parent", func(c *contextwire.Context) { c.ParentHash[0] ^= 1 }},
	}
	for _, change := range changes {
		t.Run(change.name, func(t *testing.T) {
			ctx := f.ctx
			change.alter(&ctx)
			raw, err := contextwire.EncodePrepare(contextwire.Prepare{Version: contextwire.FormatVersion, Context: ctx, BlockHash: f.blocks["A"]})
			if err != nil {
				t.Fatal(err)
			}
			m := machine(f)
			_, err = m.PlanPrepare(raw, nil)
			coreCode(t, err, "PREPARE_BINDING")
			given, err := core.NewGivenCertificates(ctx, f.members)
			if err != nil {
				t.Fatal(err)
			}
			_, err = given.InspectQC1(f.rawQC["0A"])
			requireError(t, err)
			_, err = given.InspectTC(f.rawTC[1])
			requireError(t, err)
		})
	}
	m := machine(f)
	commit, p := commitFor(t, f.qc["0A"])
	_, err := m.PlanPrepare(commit, nil)
	coreCode(t, err, "PREPARE_BINDING")
	value, err := contextwire.DecodeCommit(commit)
	if err != nil {
		t.Fatal(err)
	}
	value.PrepareID[31] ^= 1
	wrong, err := contextwire.EncodeCommit(value)
	if err != nil {
		t.Fatal(err)
	}
	_, err = m.PlanCommit(wrong, p, f.qc["0A"])
	coreCode(t, err, "COMMIT_BINDING")
	_, err = m.PlanCommit(commit, p, f.qc["0B"])
	coreCode(t, err, "QC1_LINK")
	if len(state(t, m).State.Intents) != 0 || state(t, m).Pending != nil {
		t.Fatal("binding failures produced an intent")
	}
}

func TestReceiptIdentityContentAndUnknownCompletion(t *testing.T) {
	f := loadFixture(t)
	t.Run("zero-cross-owner-duplicate", func(t *testing.T) {
		m := machine(f)
		candidate, err := m.Acknowledge(core.Receipt{})
		coreCode(t, err, "RECEIPT_OWNER")
		noCandidate(t, candidate)
		r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
		if err != nil {
			t.Fatal(err)
		}
		pendingBefore := state(t, m)
		candidate, err = m.Acknowledge(core.Receipt{})
		coreCode(t, err, "RECEIPT_OWNER")
		noCandidate(t, candidate)
		foreign := machine(f)
		foreignRequest, err := foreign.PlanPrepare(prepare(t, f, 0, "A"), nil)
		if err != nil {
			t.Fatal(err)
		}
		foreignReceipt, err := foreign.Persist(foreignRequest, &assumedStore{})
		if err != nil {
			t.Fatal(err)
		}
		candidate, err = m.Acknowledge(foreignReceipt)
		coreCode(t, err, "RECEIPT_OWNER")
		noCandidate(t, candidate)
		if !reflect.DeepEqual(pendingBefore, state(t, m)) {
			t.Fatal("wrong-owner receipt altered pending first intent")
		}
		factState(t, f, "wrong-request-ack-does-not-complete-first-intent", m)
		receipt, err := m.Persist(r, &assumedStore{})
		if err != nil {
			t.Fatal(err)
		}
		other := machine(f)
		candidate, err = other.Acknowledge(receipt)
		coreCode(t, err, "RECEIPT_OWNER")
		noCandidate(t, candidate)
		candidate, err = m.Acknowledge(receipt)
		if err != nil {
			t.Fatal(err)
		}
		if _, ok := candidate.Snapshot(); !ok {
			t.Fatal("exact receipt produced no candidate")
		}
		candidate, err = m.Acknowledge(receipt)
		coreCode(t, err, "RECEIPT_OWNER")
		noCandidate(t, candidate)
	})
	t.Run("cross-request-persist-rejected-before-port", func(t *testing.T) {
		m := machine(f)
		r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
		if err != nil {
			t.Fatal(err)
		}
		store := &assumedStore{}
		_, err = machine(f).Persist(r, store)
		coreCode(t, err, "REQUEST_OWNER")
		if store.calls != 0 {
			t.Fatal("foreign request reached store")
		}
	})
	for _, field := range []string{"request", "binding", "before", "after", "intent-bytes", "nested-known-proof", "nested-intent-justify", "nested-entry"} {
		t.Run("wrong-ack-"+field, func(t *testing.T) {
			m := machine(f)
			var justify *core.CandidateQC1
			view := uint64(0)
			if field == "nested-known-proof" || field == "nested-intent-justify" || field == "nested-entry" {
				q := f.qc["0A"]
				learn(t, m, q)
				enter(t, m, f, 1)
				justify = &q
				view = 1
			}
			r, err := m.PlanPrepare(prepare(t, f, view, "A"), justify)
			if err != nil {
				t.Fatal(err)
			}
			before := state(t, m)
			store := &assumedStore{hook: func(v core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
				switch field {
				case "request":
					v.RequestID++
				case "binding":
					v.Binding.Context.ChainIDLE[31] ^= 1
				case "before":
					v.Before.ViewFloor++
				case "after":
					v.After.ExitedBelow++
				case "intent-bytes":
					v.CanonicalIntentRecord[0] ^= 1
				case "nested-known-proof":
					v.After.KnownQC1[0].CertificateBytes[0] ^= 1
				case "nested-intent-justify":
					v.After.Intents[0].Justify.PrepareBytes[0] ^= 1
				case "nested-entry":
					v.Before.Entries[0].ExitBytes[0] ^= 1
				}
				return v, nil
			}}
			_, err = m.Persist(r, store)
			coreCode(t, err, "ACK_CONTENT")
			after := state(t, m)
			if after.State.Mode != core.Unknown || len(after.State.Intents) != 0 || after.Pending == nil || after.State.Revision != before.State.Revision || !reflect.DeepEqual(after.State.Locked, before.State.Locked) || !reflect.DeepEqual(after.Pending, before.Pending) {
				t.Fatal("wrong ACK authorized state or mutated retained request")
			}
		})
	}
	t.Run("failed-unknown-store", func(t *testing.T) {
		m := machine(f)
		r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
		if err != nil {
			t.Fatal(err)
		}
		_, err = m.Persist(r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
			return core.ResponsibilitySnapshot{}, errors.New("public unknown completion")
		}})
		requireError(t, err)
		factState(t, f, "unknown-write-completion-does-not-authorize-candidate", m)
		_, err = m.PlanTimeout()
		coreCode(t, err, "UNKNOWN")
	})
	t.Run("panicking-assumed-store-is-unknown-without-payload", func(t *testing.T) {
		m := machine(f)
		r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
		if err != nil {
			t.Fatal(err)
		}
		before := state(t, m)
		receipt, err := m.Persist(r, &assumedStore{hook: func(core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
			panic("PUBLIC_TEST_PANIC_PAYLOAD")
		}})
		coreCode(t, err, "RESPONSIBILITY_PANIC")
		if bytes.Contains([]byte(err.Error()), []byte("PUBLIC_TEST_PANIC_PAYLOAD")) {
			t.Fatal("external panic payload escaped into core error")
		}
		factState(t, f, "unknown-write-completion-does-not-authorize-candidate", m)
		after := state(t, m)
		if after.Pending == nil || !reflect.DeepEqual(before.Pending, after.Pending) || after.State.Revision != before.State.Revision || len(after.State.Intents) != 0 {
			t.Fatal("panic applied or discarded pending responsibility")
		}
		candidate, err := m.Acknowledge(receipt)
		requireError(t, err)
		noCandidate(t, candidate)
		_, err = m.PlanTimeout()
		coreCode(t, err, "UNKNOWN")
	})
}

func TestConcurrentPersistEntersAssumedStoreExactlyOnce(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	if err != nil {
		t.Fatal(err)
	}
	before := state(t, m)
	store := &blockedAssumedStore{entered: make(chan struct{}, 2), release: make(chan struct{})}
	released := false
	defer func() {
		if !released {
			close(store.release)
		}
	}()
	type result struct {
		receipt core.Receipt
		err     error
	}
	first, second := make(chan result, 1), make(chan result, 1)
	go func() { receipt, err := m.Persist(r, store); first <- result{receipt, err} }()
	select {
	case <-store.entered:
	case <-time.After(5 * time.Second):
		t.Fatal("first Persist did not enter controlled port")
	}
	go func() { receipt, err := m.Persist(r, store); second <- result{receipt, err} }()
	select {
	case duplicate := <-second:
		coreCode(t, duplicate.err, "PERSIST_ALREADY_STARTED")
	case <-time.After(5 * time.Second):
		t.Fatal("concurrent duplicate reached blocked store or failed to reject")
	}
	if store.calls.Load() != 1 || !reflect.DeepEqual(before, state(t, m)) {
		t.Fatal("pending write entered port twice or applied state")
	}
	close(store.release)
	released = true
	var completed result
	select {
	case completed = <-first:
	case <-time.After(5 * time.Second):
		t.Fatal("first Persist did not settle")
	}
	if completed.err != nil {
		t.Fatal(completed.err)
	}
	if !reflect.DeepEqual(before, state(t, m)) {
		t.Fatal("store completion applied before explicit ACK")
	}
	_, err = m.Persist(r, store)
	coreCode(t, err, "PERSIST_ALREADY_STARTED")
	candidate, err := m.Acknowledge(completed.receipt)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := candidate.Snapshot(); !ok {
		t.Fatal("single exact receipt produced no candidate")
	}
	if store.calls.Load() != 1 || state(t, m).State.Revision != before.State.Revision+1 || state(t, m).Pending != nil {
		t.Fatal("concurrent write consumed more than one revision")
	}
	_, err = m.Persist(r, store)
	coreCode(t, err, "REQUEST_OWNER")
}

func TestStopAndLateAcknowledgementCannotReactivate(t *testing.T) {
	f := loadFixture(t)
	for _, stopInsideStore := range []bool{false, true} {
		t.Run(fmt.Sprintf("inside=%v", stopInsideStore), func(t *testing.T) {
			m := machine(f)
			learn(t, m, f.qc["0A"])
			r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
			if err != nil {
				t.Fatal(err)
			}
			store := &assumedStore{hook: func(v core.ResponsibilitySnapshot) (core.ResponsibilitySnapshot, error) {
				if stopInsideStore {
					m.Stop()
				}
				return v, nil
			}}
			receipt, err := m.Persist(r, store)
			if stopInsideStore {
				coreCode(t, err, "LATE_ACK")
			} else {
				if err != nil {
					t.Fatal(err)
				}
				m.Stop()
			}
			candidate, err := m.Acknowledge(receipt)
			requireError(t, err)
			noCandidate(t, candidate)
			factState(t, f, "stop-revokes-pending-owner-and-late-ack-cannot-revive", m)
			_, err = m.PlanTimeout()
			coreCode(t, err, "HALTED")
		})
	}
}

func mutateQC(value *core.QC1Snapshot) {
	if value == nil {
		return
	}
	value.Prepare.Context.ChainIDLE[31] ^= 1
	if len(value.PrepareBytes) != 0 {
		value.PrepareBytes[0] ^= 1
	}
	if len(value.CertificateBytes) != 0 {
		value.CertificateBytes[0] ^= 1
	}
}
func mutateState(value *core.StateView) {
	value.Binding.Context.ChainIDLE[31] ^= 1
	mutateQC(value.Highest)
	mutateQC(value.Locked)
	for i := range value.KnownQC1 {
		mutateQC(&value.KnownQC1[i])
	}
	for i := range value.ConflictingQC1 {
		mutateQC(&value.ConflictingQC1[i])
	}
	for i := range value.Entries {
		if len(value.Entries[i].ExitBytes) != 0 {
			value.Entries[i].ExitBytes[0] ^= 1
		}
		if len(value.Entries[i].CertificateBytes) != 0 {
			value.Entries[i].CertificateBytes[0] ^= 1
		}
	}
	for i := range value.Intents {
		v := &value.Intents[i]
		if len(v.Preimage) != 0 {
			v.Preimage[0] ^= 1
		}
		if len(v.PrepareBytes) != 0 {
			v.PrepareBytes[0] ^= 1
		}
		mutateQC(v.Justify)
	}
	if len(value.Missing) != 0 {
		value.Missing[0] = "mutated public snapshot"
	}
}
func TestSnapshotsCandidatesAndGivenMembersHaveNoInputAliases(t *testing.T) {
	f := loadFixture(t)
	expectedQC := fQC(t, f.qc["0A"])
	for i := range f.members {
		f.members[i].Weight.SetInt64(1)
		f.members[i].PublicKey[0] ^= 1
		f.members[i].PoP[0] ^= 1
	}
	q, err := f.given.InspectQC1(f.rawQC["0A"])
	if err != nil {
		t.Fatalf("constructor retained caller member/weight alias: %v", err)
	}
	if !reflect.DeepEqual(expectedQC, fQC(t, q)) {
		t.Fatal("member mutation changed retained verifier")
	}
	projection := fQC(t, q)
	mutateQC(&projection)
	if !reflect.DeepEqual(expectedQC, fQC(t, q)) {
		t.Fatal("QC snapshot mutation changed handle")
	}
	raw := append([]byte(nil), f.rawQC["0A"]...)
	q, err = f.given.InspectQC1(raw)
	if err != nil {
		t.Fatal(err)
	}
	raw[0] ^= 1
	if !reflect.DeepEqual(expectedQC, fQC(t, q)) {
		t.Fatal("certificate input alias retained")
	}
	m := machine(f)
	learn(t, m, q)
	enter(t, m, f, 1)
	r, err := m.PlanPrepare(prepare(t, f, 1, "A"), &q)
	if err != nil {
		t.Fatal(err)
	}
	candidate := ack(t, m, r)
	if err := m.Recheck(candidate); err != nil {
		t.Fatal(err)
	}
	before := state(t, m)
	changed := state(t, m)
	mutateState(&changed.State)
	if !reflect.DeepEqual(before, state(t, m)) {
		t.Fatal("state snapshot owns mutable internal data")
	}
	intent, ok := candidate.Snapshot()
	if !ok {
		t.Fatal("candidate absent")
	}
	intent.Preimage[0] ^= 1
	mutateQC(intent.Justify)
	if err := m.Recheck(candidate); err != nil {
		t.Fatal("candidate snapshot mutation altered private record")
	}
	r2, err := m.PlanTC(f.tc[2])
	if err != nil {
		t.Fatal(err)
	}
	requestBefore, _ := r2.Snapshot()
	requestChanged, _ := r2.Snapshot()
	mutateState(&requestChanged.Before)
	mutateState(&requestChanged.After)
	if len(requestChanged.CanonicalIntentRecord) != 0 {
		requestChanged.CanonicalIntentRecord[0] ^= 1
	}
	requestAfter, _ := r2.Snapshot()
	if !reflect.DeepEqual(requestBefore, requestAfter) {
		t.Fatal("request snapshot aliases internal images")
	}
	containerBefore := state(t, m)
	containerChanged := state(t, m)
	mutateState(&containerChanged.Pending.Before)
	mutateState(&containerChanged.Pending.After)
	if !reflect.DeepEqual(containerBefore, state(t, m)) {
		t.Fatal("pending snapshot aliases internal images")
	}
}

func TestRealLegacyIntentLogRejectsBeforeAnyAppend(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	dir := t.TempDir()
	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	store, err := safetylog.Open(dir, "given-safety.log", f.members[0].KeyID, f.ctx, durablelog.DefaultLimits(), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	before, err := store.UnverifiedState()
	if err != nil {
		t.Fatal(err)
	}
	fileBefore, err := os.ReadFile(filepath.Join(dir, "given-safety.log"))
	if err != nil {
		t.Fatal(err)
	}
	r, err := m.PlanPrepare(prepare(t, f, 0, "A"), nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = m.Persist(r, core.NewLegacySafetyLogRejector(store))
	if !errors.Is(err, core.ErrUnsupportedAtomicState) {
		t.Fatalf("legacy gap hidden: %v", err)
	}
	after, err := store.UnverifiedState()
	if err != nil {
		t.Fatal(err)
	}
	fileAfter, err := os.ReadFile(filepath.Join(dir, "given-safety.log"))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(before, after) || !bytes.Equal(fileBefore, fileAfter) {
		t.Fatal("unsupported full-state request appended or changed the old intent log")
	}
	if state(t, m).State.Mode != core.Halted || state(t, m).State.Reason != "UNSUPPORTED_ATOMIC_STATE" {
		t.Fatal("legacy rejection did not stop candidate")
	}
}

func TestZeroHandlesMalformedGivenProofsAndMemberInputsReject(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	_, err := m.PlanQC1(core.CandidateQC1{})
	coreCode(t, err, "QC1_REQUIRED")
	_, err = m.PlanTC(core.CandidateTC{})
	coreCode(t, err, "TC_REQUIRED")
	_, err = m.Persist(core.Request{}, &assumedStore{})
	coreCode(t, err, "REQUEST_OWNER")
	requireError(t, m.Recheck(core.CandidateIntent{}))
	for _, raw := range [][]byte{nil, f.badSignature, f.rawTC[1], append(append([]byte(nil), f.rawQC["0A"]...), 0)} {
		_, err := f.given.InspectQC1(raw)
		requireError(t, err)
	}
	_, err = core.NewGivenCertificates(f.ctx, nil)
	requireError(t, err)
	duplicate := append([]core.GivenMember(nil), f.members...)
	duplicate[1] = duplicate[0]
	_, err = core.NewGivenCertificates(f.ctx, duplicate)
	requireError(t, err)
	badWeight := append([]core.GivenMember(nil), f.members...)
	badWeight[0].Weight = new(big.Int)
	_, err = core.NewGivenCertificates(f.ctx, badWeight)
	requireError(t, err)
	if state(t, m).State.Mode != core.Development || state(t, m).Pending != nil {
		t.Fatal("ordinary rejection changed current state")
	}
}

func TestUnsupportedEventsAndUint64ViewBoundaryDoNotAdvance(t *testing.T) {
	f := loadFixture(t)
	m := machine(f)
	before := state(t, m)
	for _, operation := range []string{"FINAL_PROOF", "SIGN", "SEND", "APPLY", "RECOVER", "LEADER_HANDOVER"} {
		coreCode(t, m.Unsupported(operation), "UNSUPPORTED_EVENT")
		if !reflect.DeepEqual(before, state(t, m)) {
			t.Fatal("unsupported event manufactured progress")
		}
	}
	enter(t, m, f, math.MaxUint64)
	_, err := m.PlanTimeout()
	coreCode(t, err, "VIEW_OVERFLOW")
	view := state(t, m).State
	if view.Mode != core.Halted || view.View != math.MaxUint64 || view.ViewFloor != math.MaxUint64 || view.ExitedBelow != math.MaxUint64 || view.Binding.Context.Height != f.ctx.Height {
		t.Fatal("view overflow wrapped or advanced height")
	}
}
