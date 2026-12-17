package timeoutjournal

import (
	"bytes"
	"errors"
	"strings"
	"sync"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/certwire"
	"superfast.local/node/internal/protocol/contextbinding"
	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

const ProofJournalVersion = "0.1.0"

// ProofStateView describes only received proofs and this local durable image.
// In particular ObservedQC1 is not a protocol lock or a Safe1 permission.
type ProofStateView struct {
	Context              contextwire.Context
	Namespace            [32]byte
	JournalID            [32]byte
	MemberCount          uint64
	TotalWeight          string
	ViewFloor            uint64
	LatestTC             []byte
	ObservedQC1          []byte
	ObservedPrepareID    contextid.ID
	ObservedView         uint64
	ObservedBlockHash    [32]byte
	ConflictA            []byte
	ConflictB            []byte
	Halted               bool
	Sequence             uint64
	RecordDigest         [32]byte
	Meaning              string
	Trust                string
	LocalDurable         bool
	CryptographicMatch   bool
	HistoryAuthenticated bool
	BlockValidated       bool
	SigningAuthorized    bool
	Finalized            bool
	FundsAuthorized      bool
}
type ProofEntryView struct {
	Kind    uint8
	Payload []byte
	Image   ProofStateView
}
type ProofReplayView ProofEntryView

type proofQC struct {
	raw       [maxQC1Bytes]byte
	length    uint16
	prepare   [contextwire.PrepareBytes]byte
	id        contextid.ID
	view      uint64
	blockHash [32]byte
}

func (q *proofQC) bytes() []byte { return q.raw[:q.length] }

type proofImage struct {
	floor, sequence uint64
	digest          [32]byte
	tc              *entry
	qc, conflictA   *proofQC
	conflictB       *proofQC
	known           map[uint64]*proofQC
	halted          bool
}
type proofRecord struct {
	kind    uint8
	payload [maxProofFrameBytes]byte
	length  uint16
	image   proofImage
	owner   *proofCore
}
type proofState struct {
	image    proofImage
	logBytes uint64
	records  []*proofRecord
}
type proofCore struct {
	mu                   sync.Mutex
	base                 *core
	qcVerifier           *verify.Verifier
	journalID, headerSHA [32]byte
	log                  journalIO
	state                *proofState
	closed, poisoned     bool
}
type ProofJournal struct{ core *proofCore }
type ProofReceipt struct{ data *proofRecord }

func (p *proofCore) view(image proofImage, meaning string) ProofStateView {
	v := ProofStateView{Context: p.base.context, Namespace: p.base.namespace, JournalID: p.journalID,
		MemberCount: uint64(len(p.base.members)), TotalWeight: p.base.total, ViewFloor: image.floor,
		Halted: image.halted, Sequence: image.sequence, RecordDigest: image.digest,
		Meaning: meaning, Trust: givenTrust, LocalDurable: true, CryptographicMatch: image.sequence > 0}
	if image.tc != nil {
		v.LatestTC = append([]byte(nil), image.tc.tc[:image.tc.tcLength]...)
	}
	if image.qc != nil {
		v.ObservedQC1 = append([]byte(nil), image.qc.bytes()...)
		v.ObservedPrepareID, v.ObservedView, v.ObservedBlockHash = image.qc.id, image.qc.view, image.qc.blockHash
	}
	if image.conflictA != nil {
		v.ConflictA = append([]byte(nil), image.conflictA.bytes()...)
	}
	if image.conflictB != nil {
		v.ConflictB = append([]byte(nil), image.conflictB.bytes()...)
	}
	return v
}
func (r *proofRecord) view(meaning string) ProofEntryView {
	return ProofEntryView{Kind: r.kind, Payload: append([]byte(nil), r.payload[:r.length]...), Image: r.owner.view(r.image, meaning)}
}
func (r ProofReceipt) View() (ProofEntryView, error) {
	if r.data == nil {
		return ProofEntryView{}, reject("RECEIPT")
	}
	return r.data.view("development_consensus_proof_append_receipt"), nil
}

func OpenProofJournal(directory, name string, b Bootstrap, l durablelog.Limits) (*ProofJournal, error) {
	return openProofWithLog(directory, name, b, l, func(directory, name string, h durablelog.Header, l durablelog.Limits) (journalIO, error) {
		return durablelog.Open(directory, name, h, l)
	})
}
func openProofWithLog(directory, name string, b Bootstrap, l durablelog.Limits, opener logOpener) (*ProofJournal, error) {
	base, err := bootstrapCore(b, l)
	if err != nil {
		return nil, err
	}
	qcVerifier, err := verify.New(verify.Limits{MaxSigners: MaxMembers, MaxMessageBytes: contextwire.PrepareBytes})
	if err != nil {
		return nil, reject("BOOTSTRAP_INTERNAL")
	}
	_, id := proofJournalID(base.journalID)
	h := durablelog.Header{NetworkID: base.context.NetworkID, ChainIDLE: base.context.ChainIDLE, GenesisHash: base.context.GenesisHash, JournalID: id}
	p := &proofCore{base: base, qcVerifier: qcVerifier, journalID: id, headerSHA: journalHeaderDigest(h)}
	log, err := opener(directory, name, h, l)
	if err != nil {
		return nil, logError(err)
	}
	complete := false
	defer func() {
		if !complete {
			_ = log.Close()
		}
	}()
	records, err := log.Records()
	if err != nil {
		return nil, logError(err)
	}
	current := &proofState{logBytes: durablelog.HeaderSize, records: make([]*proofRecord, 0, len(records))}
	for i, record := range records {
		if record.Sequence() != uint64(i)+1 {
			return nil, reject("REPLAY_SEQUENCE")
		}
		if current.image.halted {
			return nil, reject("REPLAY_TERMINAL")
		}
		payload := record.Payload()
		kind, a, b, err := readProofFrame(payload)
		if err != nil {
			return nil, err
		}
		image, err := p.replayTransition(current.image, kind, a, b)
		if err != nil {
			return nil, replayError(err)
		}
		image.sequence, image.digest = record.Sequence(), record.Digest()
		r := &proofRecord{kind: kind, length: uint16(len(payload)), image: image, owner: p}
		copy(r.payload[:], payload)
		current.image = image
		current.logBytes += uint64(durablelog.RecordOverhead + len(payload))
		current.records = append(current.records, r)
	}
	p.log, p.state = log, current
	complete = true
	return &ProofJournal{core: p}, nil
}

func proofQCDecodeError(err error) error {
	e := decodeError(err).(*Error)
	switch {
	case strings.HasPrefix(e.Code, "TC_EXIT_"):
		return reject("QC1_PREPARE_" + strings.TrimPrefix(e.Code, "TC_EXIT_"))
	case strings.HasPrefix(e.Code, "TC_"):
		return reject("QC1_" + strings.TrimPrefix(e.Code, "TC_"))
	default:
		return e
	}
}
func (p *proofCore) checkQC1(input []byte) (*proofQC, error) {
	limits := certwire.Limits{MaxCertificateBytes: maxQC1Bytes, MaxBitmapWireBytes: certificateLimits().MaxBitmapWireBytes}
	if len(input) > maxQC1Bytes {
		_, err := certwire.DecodeQC1(input, p.base.snapshot, p.base.context, limits)
		return nil, proofQCDecodeError(err)
	}
	owned := append([]byte(nil), input...)
	qc, err := certwire.DecodeQC1(owned, p.base.snapshot, p.base.context, limits)
	if err != nil {
		return nil, proofQCDecodeError(err)
	}
	prepare := owned[certwire.HeaderBytes : certwire.HeaderBytes+contextwire.PrepareBytes]
	bound, err := contextbinding.BindPrepare(p.base.context, prepare)
	if err != nil {
		var e *contextbinding.Error
		if errors.As(err, &e) && e != nil {
			return nil, reject("BIND_" + e.Code)
		}
		return nil, reject("BIND_INTERNAL")
	}
	projection, ok := bound.Snapshot()
	if !ok || projection.Value != qc.Prepare || !bytes.Equal(projection.ValueBytes, prepare) {
		return nil, reject("BIND_INTERNAL")
	}
	summary, err := quorumbitmap.Tally(p.base.snapshot, p.base.context, qc.BitmapWire, limits.MaxBitmapWireBytes)
	if err != nil {
		return nil, proofQCDecodeError(err)
	}
	if !summary.MeetsWeightThreshold {
		return nil, reject("QUORUM")
	}
	keys := make([]verify.VerifiedKey, 0, int(summary.SignerCount))
	bitmap := qc.BitmapWire[4:]
	for i, member := range p.base.members {
		if bitmap[i/8]&(1<<uint(i%8)) != 0 {
			keys = append(keys, member.key)
		}
	}
	if err := p.qcVerifier.FastAggregateVerify(keys, projection.ValueBytes, qc.AggregateSignature[:]); err != nil {
		return nil, cryptoError("BLS_", err)
	}
	if summary.Total.String() != p.base.total {
		return nil, reject("BIND_INTERNAL")
	}
	q := &proofQC{length: uint16(len(owned)), id: projection.PropositionID, view: qc.Prepare.View, blockHash: qc.Prepare.BlockHash}
	copy(q.raw[:], owned)
	copy(q.prepare[:], projection.ValueBytes)
	return q, nil
}

func tcImage(current proofImage, tc *entry) (proofImage, error) {
	if tc.target <= current.floor {
		return proofImage{}, reject("NO_ADVANCE")
	}
	current.floor, current.tc = tc.target, tc
	return current, nil
}
func qcImage(current proofImage, qc *proofQC) (proofImage, uint8, error) {
	if qc.view > current.floor {
		return proofImage{}, 0, reject("FUTURE_QC1")
	}
	if stored := current.known[qc.view]; stored != nil {
		if qc.id == stored.id {
			return proofImage{}, 0, reject("NO_ADVANCE")
		}
		current.conflictA, current.conflictB, current.halted = stored, qc, true
		return current, proofConflict, nil
	}
	if current.qc != nil && qc.view < current.qc.view {
		return proofImage{}, 0, reject("NO_ADVANCE")
	}
	// Each published map is immutable. Allocate the complete next map before
	// Append, retaining the first proof of every actually accepted view.
	known := make(map[uint64]*proofQC, len(current.known)+1)
	for view, stored := range current.known {
		known[view] = stored
	}
	known[qc.view] = qc
	current.known, current.qc = known, qc
	return current, proofQC1, nil
}
func conflictImage(current proofImage, a, b *proofQC) (proofImage, error) {
	stored := current.known[a.view]
	if stored == nil {
		return proofImage{}, reject("CONFLICT_ORDER")
	}
	if !bytes.Equal(a.bytes(), stored.bytes()) {
		return proofImage{}, reject("CONFLICT_STORED")
	}
	if b.view != a.view {
		return proofImage{}, reject("CONFLICT_VIEW")
	}
	if a.id == b.id {
		return proofImage{}, reject("CONFLICT_SAME")
	}
	current.conflictA, current.conflictB, current.halted = stored, b, true
	return current, nil
}
func (p *proofCore) replayTransition(current proofImage, kind uint8, a, b []byte) (proofImage, error) {
	if kind == proofTC {
		tc, err := p.base.checkTC(a)
		if err != nil {
			return proofImage{}, err
		}
		return tcImage(current, tc)
	}
	first, err := p.checkQC1(a)
	if err != nil {
		return proofImage{}, err
	}
	if kind == proofQC1 {
		image, actualKind, err := qcImage(current, first)
		if err != nil {
			return proofImage{}, err
		}
		if actualKind == proofConflict {
			return proofImage{}, reject("CONFLICT_REQUIRED")
		}
		return image, nil
	}
	second, err := p.checkQC1(b)
	if err != nil {
		return proofImage{}, err
	}
	return conflictImage(current, first, second)
}

func (j *ProofJournal) valid() bool { return j != nil && j.core != nil }
func (p *proofCore) usable(observe bool) error {
	if p.closed {
		return reject("CLOSED")
	}
	if p.poisoned {
		return reject("POISONED")
	}
	if observe && p.state.image.halted {
		return reject("HALTED")
	}
	return nil
}
func (j *ProofJournal) ObserveTC(raw []byte) (ProofReceipt, error) {
	if !j.valid() {
		return ProofReceipt{}, reject("JOURNAL")
	}
	p := j.core
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.usable(true); err != nil {
		return ProofReceipt{}, err
	}
	tc, err := p.base.checkTC(raw)
	if err != nil {
		return ProofReceipt{}, err
	}
	image, err := tcImage(p.state.image, tc)
	if err != nil {
		return ProofReceipt{}, err
	}
	return p.appendImage(image, proofTC, makeProofFrame(proofTC, tc.tc[:tc.tcLength], nil))
}
func (j *ProofJournal) ObserveQC1(raw []byte) (ProofReceipt, error) {
	if !j.valid() {
		return ProofReceipt{}, reject("JOURNAL")
	}
	p := j.core
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.usable(true); err != nil {
		return ProofReceipt{}, err
	}
	qc, err := p.checkQC1(raw)
	if err != nil {
		return ProofReceipt{}, err
	}
	image, kind, err := qcImage(p.state.image, qc)
	if err != nil {
		return ProofReceipt{}, err
	}
	a, b := qc.bytes(), []byte(nil)
	if kind == proofConflict {
		stored, err := p.checkQC1(image.conflictA.bytes())
		if err != nil {
			return ProofReceipt{}, err
		}
		image, err = conflictImage(p.state.image, stored, qc)
		if err != nil {
			return ProofReceipt{}, err
		}
		a, b = stored.bytes(), qc.bytes()
	}
	return p.appendImage(image, kind, makeProofFrame(kind, a, b))
}
func (p *proofCore) appendImage(image proofImage, kind uint8, payload []byte) (ProofReceipt, error) {
	current := p.state
	wireBytes := uint64(durablelog.RecordOverhead + len(payload))
	l := p.base.limits
	if len(payload) > maxProofFrameBytes || uint64(len(payload)) > uint64(l.MaxPayloadBytes) || current.image.sequence >= l.MaxRecords ||
		current.logBytes > l.MaxLogBytes || wireBytes > l.MaxLogBytes-current.logBytes {
		return ProofReceipt{}, reject("LOG_LIMIT")
	}
	image.sequence = current.image.sequence + 1
	previous := current.image.digest
	if current.image.sequence == 0 {
		previous = p.headerSHA
	}
	image.digest = expectedProofDigest(image.sequence, previous, payload)
	r := &proofRecord{kind: kind, length: uint16(len(payload)), image: image, owner: p}
	copy(r.payload[:], payload)
	records := make([]*proofRecord, len(current.records)+1)
	copy(records, current.records)
	records[len(current.records)] = r
	next := &proofState{image: image, logBytes: current.logBytes + wireBytes, records: records}
	ack, err := p.log.Append(payload)
	if err != nil {
		if err != durablelog.ErrLimits {
			p.poisoned = true
		}
		return ProofReceipt{}, logError(err)
	}
	sequence, sequenceErr := ack.Sequence()
	actual, payloadErr := ack.Payload()
	digest, digestErr := ack.Digest()
	if sequenceErr != nil || payloadErr != nil || digestErr != nil || sequence != image.sequence || !bytes.Equal(actual, payload) || digest != image.digest {
		p.poisoned = true
		return ProofReceipt{}, reject("APPEND_RECEIPT")
	}
	p.state = next
	return ProofReceipt{data: r}, nil
}
func (j *ProofJournal) Snapshot() (ProofStateView, error) {
	if !j.valid() {
		return ProofStateView{}, reject("JOURNAL")
	}
	p := j.core
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.usable(false); err != nil {
		return ProofStateView{}, err
	}
	return p.view(p.state.image, "development_consensus_proof_state"), nil
}
func (j *ProofJournal) ReplayRecords() ([]ProofReplayView, error) {
	if !j.valid() {
		return nil, reject("JOURNAL")
	}
	p := j.core
	p.mu.Lock()
	defer p.mu.Unlock()
	if err := p.usable(false); err != nil {
		return nil, err
	}
	views := make([]ProofReplayView, len(p.state.records))
	for i, r := range p.state.records {
		views[i] = ProofReplayView(r.view("development_consensus_proof_replay_view"))
	}
	return views, nil
}
func (j *ProofJournal) Close() error {
	if !j.valid() {
		return reject("JOURNAL")
	}
	p := j.core
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return reject("CLOSED")
	}
	p.closed = true
	if err := p.log.Close(); err != nil {
		p.poisoned = true
		return logError(err)
	}
	return nil
}
