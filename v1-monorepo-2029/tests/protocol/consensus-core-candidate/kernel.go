// Package consensuscore is an isolated executable single-height safety candidate.
// Every input history/block/member set is given, not authenticated. There is no
// Sign, Permit, Send, Apply, finality or production-enable API.
package consensuscore

import (
	"bytes"
	"errors"
	"math"
	"sort"
	"sync"

	"superfast.local/node/internal/protocol/contextbinding"
	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/safetyrecord"
)

const UnverifiedDevelopment = "UnverifiedDevelopment"

type Mode string

const (
	Development Mode = "UNVERIFIED_DEVELOPMENT"
	Halted      Mode = "HALTED"
	Unknown     Mode = "UNKNOWN"
)

type CoreError struct{ Code string }

func (e *CoreError) Error() string { return "consensuscore: " + e.Code }
func coreReject(code string) error { return &CoreError{code} }

var ErrUnsupportedAtomicState = errors.New("consensuscore: UNSUPPORTED_ATOMIC_STATE")

type IntentSnapshot struct {
	Purpose      uint8
	View         uint64
	ID           contextid.ID
	Preimage     []byte
	PrepareBytes []byte
	Justify      *QC1Snapshot
	Trust        string
}

type StateView struct {
	Binding     safetyrecord.UnverifiedBinding
	Revision    uint64
	Mode        Mode
	Reason      string
	View        uint64
	ViewFloor   uint64
	ExitedBelow uint64
	Highest     *QC1Snapshot
	Locked      *QC1Snapshot
	KnownQC1    []QC1Snapshot
	// ConflictingQC1 is retained in memory for diagnosis. No durable HALT or
	// trusted recovery claim is implied by this observation.
	ConflictingQC1 []QC1Snapshot
	Entries        []TCSnapshot
	Intents        []IntentSnapshot
	Trust          string
	Missing        []string
}

type Snapshot struct {
	State   StateView
	Pending *ResponsibilitySnapshot
}

type CandidateIntent struct{ data *candidateIntentData }
type candidateIntentData struct {
	owner    *machineState
	intent   intentRecord
	revision uint64
}

func (c CandidateIntent) Snapshot() (IntentSnapshot, bool) {
	if c.data == nil {
		return IntentSnapshot{}, false
	}
	return intentView(c.data.intent), true
}

type slot struct {
	purpose uint8
	view    uint64
}
type intentRecord struct {
	purpose      uint8
	view         uint64
	id           contextid.ID
	raw, prepare []byte
	justify      CandidateQC1
}
type localState struct {
	revision            uint64
	mode                Mode
	reason              string
	view, floor, exited uint64
	high, locked        CandidateQC1
	known               map[uint64]CandidateQC1
	conflicts           []CandidateQC1
	entries             map[uint64]CandidateTC
	intents             map[slot]intentRecord
}
type machineState struct {
	mu      sync.Mutex
	binding safetyrecord.UnverifiedBinding
	state   localState
	epoch   uint64
	pending *requestData
}

// Copies share one serial state and pending request; a copied handle is not a
// new consensus identity. NewGiven is never a trusted recovery/enable operation.
type Machine struct{ data *machineState }

func NewGiven(binding safetyrecord.UnverifiedBinding) *Machine {
	return &Machine{&machineState{binding: binding, epoch: 1, state: localState{
		mode: Development, known: make(map[uint64]CandidateQC1), entries: make(map[uint64]CandidateTC), intents: make(map[slot]intentRecord),
	}}}
}

func cloneIntent(r intentRecord) intentRecord {
	r.raw = append([]byte(nil), r.raw...)
	r.prepare = append([]byte(nil), r.prepare...)
	return r
}
func cloneState(s localState) localState {
	out := s
	out.known = make(map[uint64]CandidateQC1, len(s.known))
	for k, v := range s.known {
		out.known[k] = v
	}
	out.conflicts = append([]CandidateQC1(nil), s.conflicts...)
	out.entries = make(map[uint64]CandidateTC, len(s.entries))
	for k, v := range s.entries {
		out.entries[k] = v
	}
	out.intents = make(map[slot]intentRecord, len(s.intents))
	for k, v := range s.intents {
		out.intents[k] = cloneIntent(v)
	}
	return out
}
func qcView(q CandidateQC1) *QC1Snapshot {
	value, ok := q.Snapshot()
	if !ok {
		return nil
	}
	return &value
}
func intentView(r intentRecord) IntentSnapshot {
	return IntentSnapshot{Purpose: r.purpose, View: r.view, ID: r.id, Preimage: append([]byte(nil), r.raw...),
		PrepareBytes: append([]byte(nil), r.prepare...), Justify: qcView(r.justify), Trust: UnverifiedDevelopment}
}
func (m *machineState) view(s localState) StateView {
	out := StateView{Binding: m.binding, Revision: s.revision, Mode: s.mode, Reason: s.reason, View: s.view,
		ViewFloor: s.floor, ExitedBelow: s.exited, Highest: qcView(s.high), Locked: qcView(s.locked), Trust: UnverifiedDevelopment,
		Missing: []string{"authenticated_parent_history", "block_execution_validity", "leader_handover", "atomic_full_safety_state_store", "exclusive_production_signer", "full_protocol_review"}}
	views := make([]uint64, 0, len(s.known))
	for v := range s.known {
		views = append(views, v)
	}
	sort.Slice(views, func(i, j int) bool { return views[i] < views[j] })
	for _, v := range views {
		value, _ := s.known[v].Snapshot()
		out.KnownQC1 = append(out.KnownQC1, value)
	}
	for _, q := range s.conflicts {
		value, _ := q.Snapshot()
		out.ConflictingQC1 = append(out.ConflictingQC1, value)
	}
	views = views[:0]
	for v := range s.entries {
		views = append(views, v)
	}
	sort.Slice(views, func(i, j int) bool { return views[i] < views[j] })
	for _, v := range views {
		value, _ := s.entries[v].Snapshot()
		out.Entries = append(out.Entries, value)
	}
	slots := make([]slot, 0, len(s.intents))
	for key := range s.intents {
		slots = append(slots, key)
	}
	sort.Slice(slots, func(i, j int) bool {
		if slots[i].view == slots[j].view {
			return slots[i].purpose < slots[j].purpose
		}
		return slots[i].view < slots[j].view
	})
	for _, key := range slots {
		out.Intents = append(out.Intents, intentView(s.intents[key]))
	}
	return out
}
func (m *Machine) Snapshot() (Snapshot, error) {
	if m == nil || m.data == nil {
		return Snapshot{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	out := Snapshot{State: s.view(s.state)}
	if s.pending != nil {
		value := s.pending.snapshot()
		out.Pending = &value
	}
	return out, nil
}
func (m *machineState) ready() error {
	if m.state.mode != Development {
		return coreReject(string(m.state.mode))
	}
	if m.pending != nil {
		return coreReject("WRITE_PENDING")
	}
	return nil
}
func (m *machineState) stop(mode Mode, reason string) {
	if m.state.mode != Development {
		return
	}
	m.state.mode, m.state.reason = mode, reason
	if m.epoch != math.MaxUint64 {
		m.epoch++
	}
}
func (m *Machine) Stop() {
	if m == nil || m.data == nil {
		return
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	s.stop(Halted, "OPERATOR_STOP")
}

// All single-height proofs are cryptographically checked under a given set by
// GivenCertificates. This checks the exact context again; it does not establish
// parent history, complete block validity or handover.
func (m *machineState) qc(q CandidateQC1) (QC1Snapshot, error) {
	if m.state.mode != Development {
		return QC1Snapshot{}, coreReject(string(m.state.mode))
	}
	v, ok := q.Snapshot()
	if !ok {
		return QC1Snapshot{}, coreReject("QC1_REQUIRED")
	}
	if v.Prepare.Context != m.binding.Context {
		return QC1Snapshot{}, coreReject("QC1_CONTEXT")
	}
	// Terminal observation precedes the ordinary busy/eligibility gates.
	// A pending proof was already checked even though its state update is not
	// acknowledged. Comparing it detects a conflict without applying its lock.
	knownSets := [2]map[uint64]CandidateQC1{m.state.known, nil}
	if m.pending != nil {
		knownSets[1] = m.pending.after.known
	}
	for _, known := range knownSets {
		if old, exists := known[v.Prepare.View]; exists {
			o, _ := old.Snapshot()
			if o.ID != v.ID {
				m.state.conflicts = append(m.state.conflicts, old, q)
				m.stop(Halted, "CONFLICTING_QC1")
				return QC1Snapshot{}, coreReject("CONFLICTING_QC1")
			}
		}
	}
	return v, nil
}
func (m *machineState) learn(next *localState, q CandidateQC1) error {
	v, err := m.qc(q)
	if err != nil {
		return err
	}
	if v.Prepare.View > next.view {
		return coreReject("FUTURE_QC1_ENTRY_REQUIRED")
	}
	if old, exists := next.known[v.Prepare.View]; exists {
		o, _ := old.Snapshot()
		if o.ID != v.ID {
			m.state.conflicts = append(m.state.conflicts, old, q)
			m.stop(Halted, "CONFLICTING_QC1")
			return coreReject("CONFLICTING_QC1")
		}
	} else {
		next.known[v.Prepare.View] = q
	}
	if high := qcView(next.high); high == nil || v.Prepare.View > high.Prepare.View {
		next.high = q
	}
	if lock := qcView(next.locked); lock == nil || v.Prepare.View > lock.Prepare.View {
		next.locked = q
	}
	return nil
}
func (m *machineState) safe1(s localState, p contextwire.Prepare, justify CandidateQC1) error {
	if p.Context != m.binding.Context || p.View != s.view {
		return coreReject("PREPARE_CONTEXT_VIEW")
	}
	if p.View < s.floor || p.View < s.exited {
		return coreReject("EXITED")
	}
	j := qcView(justify)
	if j != nil {
		if j.Prepare.Context != m.binding.Context || j.Prepare.View >= s.view || j.Prepare.BlockHash != p.BlockHash {
			return coreReject("JUSTIFY")
		}
	}
	lock := qcView(s.locked)
	if lock != nil && lock.Prepare.BlockHash != p.BlockHash && (j == nil || j.Prepare.View <= lock.Prepare.View) {
		return coreReject("SAFE1_LOCK")
	}
	return nil
}
func (m *machineState) addIntent(next *localState, r intentRecord) error {
	key := slot{r.purpose, r.view}
	if old, exists := next.intents[key]; exists {
		if bytes.Equal(old.raw, r.raw) {
			return coreReject("DUPLICATE_INTENT")
		}
		return coreReject("CONFLICTING_INTENT")
	}
	if r.purpose == contextwire.PreparePurpose || r.purpose == contextwire.CommitPurpose {
		other := contextwire.PreparePurpose
		if r.purpose == other {
			other = contextwire.CommitPurpose
		}
		if prior, exists := next.intents[slot{other, r.view}]; exists {
			var a, b contextwire.Prepare
			var err error
			if r.purpose == contextwire.PreparePurpose {
				a, err = contextwire.DecodePrepare(r.raw)
			} else {
				a, err = contextwire.DecodePrepare(r.prepare)
			}
			if err != nil {
				return coreReject("INTENT_SYNTAX")
			}
			if other == contextwire.PreparePurpose {
				b, err = contextwire.DecodePrepare(prior.raw)
			} else {
				b, err = contextwire.DecodePrepare(prior.prepare)
			}
			if err != nil {
				return coreReject("INTENT_SYNTAX")
			}
			if a.BlockHash != b.BlockHash {
				return coreReject("PHASE_BLOCK_CONFLICT")
			}
		}
	}
	next.intents[key] = cloneIntent(r)
	return nil
}
func (m *machineState) request(operation string, next localState, intent *intentRecord) (Request, error) {
	if m.state.revision == math.MaxUint64 {
		m.stop(Halted, "REVISION_OVERFLOW")
		return Request{}, coreReject("REVISION_OVERFLOW")
	}
	next.revision = m.state.revision + 1
	r := &requestData{owner: m, epoch: m.epoch, before: cloneState(m.state), after: next, operation: operation}
	if intent != nil {
		copy := cloneIntent(*intent)
		r.intent = &copy
		encoded, err := safetyrecord.Encode(safetyrecord.UnverifiedEvent{Kind: safetyrecord.KindIntent, Preimage: copy.raw}, safetyrecord.DefaultLimits())
		if err != nil {
			return Request{}, coreReject("INTENT_RECORD")
		}
		r.intentRecord = encoded
	}
	m.pending = r
	return Request{r}, nil
}

func (m *Machine) PlanPrepare(raw []byte, justify *CandidateQC1) (Request, error) {
	if m == nil || m.data == nil {
		return Request{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	var j CandidateQC1
	if justify != nil {
		j = *justify
		if _, err := s.qc(j); err != nil {
			return Request{}, err
		}
	}
	if err := s.ready(); err != nil {
		return Request{}, err
	}
	bound, err := contextbinding.BindPrepare(s.binding.Context, raw)
	if err != nil {
		return Request{}, coreReject("PREPARE_BINDING")
	}
	p, _ := bound.Snapshot()
	if err := s.safe1(s.state, p.Value, j); err != nil {
		return Request{}, err
	}
	next := cloneState(s.state)
	if justify != nil {
		if err := s.learn(&next, j); err != nil {
			return Request{}, err
		}
	}
	r := intentRecord{purpose: contextwire.PreparePurpose, view: p.Value.View, id: p.PropositionID, raw: p.ValueBytes, justify: j}
	if err := s.addIntent(&next, r); err != nil {
		return Request{}, err
	}
	return s.request("PREPARE", next, &r)
}

func (m *Machine) PlanQC1(q CandidateQC1) (Request, error) {
	if m == nil || m.data == nil {
		return Request{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	v, err := s.qc(q)
	if err != nil {
		return Request{}, err
	}
	if err := s.ready(); err != nil {
		return Request{}, err
	}
	next := cloneState(s.state)
	if err := s.learn(&next, q); err != nil {
		return Request{}, err
	}
	if old, exists := s.state.known[v.Prepare.View]; exists {
		o, _ := old.Snapshot()
		if o.ID == v.ID {
			return Request{}, coreReject("DUPLICATE_QC1")
		}
	}
	return s.request("LEARN_QC1", next, nil)
}

func (m *Machine) PlanCommit(commitRaw, prepareRaw []byte, q CandidateQC1) (Request, error) {
	if m == nil || m.data == nil {
		return Request{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	v, err := s.qc(q)
	if err != nil {
		return Request{}, err
	}
	if err := s.ready(); err != nil {
		return Request{}, err
	}
	bound, err := contextbinding.BindCommit(s.binding.Context, commitRaw, prepareRaw)
	if err != nil {
		return Request{}, coreReject("COMMIT_BINDING")
	}
	p, _ := bound.Snapshot()
	if p.Value.View != s.state.view || p.Value.View < s.state.floor || p.Value.View < s.state.exited {
		return Request{}, coreReject("EXITED_OR_OLD_VIEW")
	}
	if p.PreparePropositionID != v.ID || p.Prepare != v.Prepare {
		return Request{}, coreReject("QC1_LINK")
	}
	next := cloneState(s.state)
	if err := s.learn(&next, q); err != nil {
		return Request{}, err
	}
	r := intentRecord{purpose: contextwire.CommitPurpose, view: p.Value.View, id: p.PropositionID, raw: p.ValueBytes, prepare: p.PrepareBytes, justify: q}
	if err := s.addIntent(&next, r); err != nil {
		return Request{}, err
	}
	return s.request("COMMIT", next, &r)
}

func (m *Machine) PlanTimeout() (Request, error) {
	if m == nil || m.data == nil {
		return Request{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ready(); err != nil {
		return Request{}, err
	}
	if s.state.view == math.MaxUint64 {
		s.stop(Halted, "VIEW_OVERFLOW")
		return Request{}, coreReject("VIEW_OVERFLOW")
	}
	target := s.state.view + 1
	if target <= s.state.exited {
		return Request{}, coreReject("DUPLICATE_EXIT")
	}
	raw, err := contextwire.EncodeExit(contextwire.Exit{Version: contextwire.FormatVersion, Context: s.binding.Context, TargetView: target})
	if err != nil {
		return Request{}, coreReject("EXIT_CODEC")
	}
	bound, err := contextbinding.BindExit(s.binding.Context, raw)
	if err != nil {
		return Request{}, coreReject("EXIT_BINDING")
	}
	p, _ := bound.Snapshot()
	next := cloneState(s.state)
	next.exited = target
	r := intentRecord{purpose: contextwire.ExitPurpose, view: target, id: p.PropositionID, raw: p.ValueBytes}
	if err := s.addIntent(&next, r); err != nil {
		return Request{}, err
	}
	return s.request("EXIT", next, &r)
}

func (m *Machine) PlanTC(tc CandidateTC) (Request, error) {
	if m == nil || m.data == nil {
		return Request{}, coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.ready(); err != nil {
		return Request{}, err
	}
	p, ok := tc.Snapshot()
	if !ok {
		return Request{}, coreReject("TC_REQUIRED")
	}
	if p.Exit.Context != s.binding.Context {
		return Request{}, coreReject("TC_CONTEXT")
	}
	target := p.Exit.TargetView
	if target <= s.state.view || target < s.state.floor || target < s.state.exited {
		return Request{}, coreReject("STALE_TC")
	}
	next := cloneState(s.state)
	next.view = target
	next.floor = target
	next.exited = target
	next.entries[target] = tc
	return s.request("ENTER_TC", next, nil)
}

// Recheck is still only a candidate predicate. It returns no signing token and
// cannot authenticate the given history/block or upgrade a fixture receipt.
func (m *Machine) Recheck(candidate CandidateIntent) error {
	if m == nil || m.data == nil {
		return coreReject("UNINITIALIZED")
	}
	s := m.data
	s.mu.Lock()
	defer s.mu.Unlock()
	if candidate.data == nil || candidate.data.owner != s {
		return coreReject("CANDIDATE_OWNER")
	}
	if s.state.mode != Development {
		return coreReject(string(s.state.mode))
	}
	if s.pending != nil {
		return coreReject("WRITE_PENDING")
	}
	r := candidate.data.intent
	stored, exists := s.state.intents[slot{r.purpose, r.view}]
	if !exists || !bytes.Equal(stored.raw, r.raw) || candidate.data.revision > s.state.revision {
		return coreReject("CANDIDATE_RECORD")
	}
	if r.purpose == contextwire.ExitPurpose {
		if s.state.exited != r.view {
			return coreReject("STALE_EXIT")
		}
		return nil
	}
	if r.view != s.state.view || r.view < s.state.floor || r.view < s.state.exited {
		return coreReject("EXITED")
	}
	if r.purpose == contextwire.PreparePurpose {
		p, err := contextwire.DecodePrepare(r.raw)
		if err != nil {
			return coreReject("PREPARE_BINDING")
		}
		return s.safe1(s.state, p, r.justify)
	}
	if r.purpose == contextwire.CommitPurpose {
		p, err := contextwire.DecodeCommit(r.raw)
		if err != nil {
			return coreReject("COMMIT_BINDING")
		}
		q := qcView(r.justify)
		lock := qcView(s.state.locked)
		if q == nil || lock == nil || q.ID != p.PrepareID || lock.Prepare.BlockHash != p.BlockHash || lock.Prepare.View < p.View {
			return coreReject("COMMIT_LOCK")
		}
		return nil
	}
	return coreReject("UNSUPPORTED_PHASE")
}

// No fallback interprets unsupported final/leader/recovery events as progress.
func (m *Machine) Unsupported(operation string) error { return coreReject("UNSUPPORTED_EVENT") }
