// Package timeoutjournal verifies complete TCs over an unverified supplied
// historical set and durably publishes a local view-floor observation. It has
// no signing, self-EXIT intent, lock, height advancement or production API.
package timeoutjournal

import (
	"bytes"
	"errors"
	"math/big"
	"sort"
	"sync"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/borsh"
	"superfast.local/node/internal/protocol/certwire"
	"superfast.local/node/internal/protocol/contextbinding"
	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

const Version = "0.1.0"
const MaxMembers = 4096
const MaxRecords = 256
const givenTrust = "unverified_given_history"

type Error struct{ Code string }

func (e *Error) Error() string { return "timeoutjournal: " + e.Code }
func reject(code string) error { return &Error{Code: code} }

type Member struct {
	ID, KeyID quorumbitmap.ID
	Weight    *big.Int
	PublicKey [48]byte
	PoP       [96]byte
}
type Bootstrap struct {
	Namespace [32]byte
	Context   contextwire.Context
	Members   []Member
}

type StateView struct {
	Context              contextwire.Context
	Namespace            [32]byte
	JournalID            [32]byte
	MemberCount          uint64
	TotalWeight          string
	ViewFloor            uint64
	Sequence             uint64
	RecordDigest         [32]byte
	LatestTC             []byte
	Meaning              string
	Trust                string
	LocalDurable         bool
	CryptographicMatch   bool
	HistoryAuthenticated bool
	SigningAuthorized    bool
	Finalized            bool
	FundsAuthorized      bool
}
type EntryView struct {
	Context              contextwire.Context
	Namespace            [32]byte
	JournalID            [32]byte
	TargetView           uint64
	Sequence             uint64
	RecordDigest         [32]byte
	TC                   []byte
	ExitBytes            []byte
	ExitID               contextid.ID
	TotalWeight          string
	SelectedWeight       string
	SignerCount          uint64
	Meaning              string
	Trust                string
	LocalDurable         bool
	CryptographicMatch   bool
	HistoryAuthenticated bool
	SigningAuthorized    bool
	Finalized            bool
	FundsAuthorized      bool
}
type ReplayView EntryView

type ownedMember struct {
	member Member
	key    verify.VerifiedKey
}
type entry struct {
	context              contextwire.Context
	namespace, journalID [32]byte
	target, sequence     uint64
	digest               [32]byte
	tc                   [maxTCBytes]byte
	tcLength             uint16
	exit                 [contextwire.ExitBytes]byte
	exitID               contextid.ID
	total, selected      string
	signerCount          uint64
}

func (d *entry) view(meaning string) EntryView {
	return EntryView{Context: d.context, Namespace: d.namespace, JournalID: d.journalID, TargetView: d.target, Sequence: d.sequence,
		RecordDigest: d.digest, TC: append([]byte(nil), d.tc[:d.tcLength]...), ExitBytes: append([]byte(nil), d.exit[:]...), ExitID: d.exitID,
		TotalWeight: d.total, SelectedWeight: d.selected, SignerCount: d.signerCount, Meaning: meaning, Trust: givenTrust,
		LocalDurable: true, CryptographicMatch: true}
}

type Receipt struct{ data *entry }

func (r Receipt) View() (EntryView, error) {
	if r.data == nil {
		return EntryView{}, reject("RECEIPT")
	}
	return r.data.view("development_timeout_append_receipt"), nil
}

type journalIO interface {
	Append([]byte) (durablelog.Receipt, error)
	Records() ([]durablelog.Record, error)
	Close() error
}
type logOpener func(string, string, durablelog.Header, durablelog.Limits) (journalIO, error)
type state struct {
	floor, sequence, logBytes uint64
	digest                    [32]byte
	records                   []*entry
}
type core struct {
	mu                   sync.Mutex
	context              contextwire.Context
	namespace, journalID [32]byte
	headerDigest         [32]byte
	members              []ownedMember
	snapshot             *quorumbitmap.Snapshot
	verifier             *verify.Verifier
	total                string
	limits               durablelog.Limits
	log                  journalIO
	state                *state
	closed, poisoned     bool
}
type Journal struct{ core *core }

func DefaultLimits() durablelog.Limits {
	l := durablelog.DefaultLimits()
	l.MaxRecords = MaxRecords
	return l
}
func validLimits(l durablelog.Limits) bool {
	old := durablelog.DefaultLimits()
	return l.MaxRecords > 0 && l.MaxRecords <= MaxRecords && l.MaxPayloadBytes > 0 && l.MaxPayloadBytes <= old.MaxPayloadBytes &&
		l.MaxLogBytes >= durablelog.HeaderSize && l.MaxLogBytes <= old.MaxLogBytes
}
func certificateLimits() certwire.Limits {
	return certwire.Limits{MaxCertificateBytes: maxTCBytes, MaxBitmapWireBytes: 4 + (MaxMembers+7)/8}
}

func bootstrapCore(b Bootstrap, l durablelog.Limits) (*core, error) {
	if b.Namespace == ([32]byte{}) {
		return nil, reject("NAMESPACE")
	}
	if len(b.Members) == 0 || len(b.Members) > MaxMembers {
		return nil, reject("MEMBERS")
	}
	members := make([]ownedMember, len(b.Members))
	ids := make(map[quorumbitmap.ID]bool, len(members))
	keyIDs := make(map[quorumbitmap.ID]bool, len(members))
	publicKeys := make(map[[48]byte]bool, len(members))
	for i, m := range b.Members {
		if m.Weight == nil || m.Weight.Sign() <= 0 || m.Weight.BitLen() > 256 {
			return nil, reject("WEIGHT")
		}
		if ids[m.ID] {
			return nil, reject("DUPLICATE_ID")
		}
		if keyIDs[m.KeyID] {
			return nil, reject("DUPLICATE_KEY_ID")
		}
		if publicKeys[m.PublicKey] {
			return nil, reject("DUPLICATE_PUBLIC_KEY")
		}
		ids[m.ID], keyIDs[m.KeyID], publicKeys[m.PublicKey] = true, true, true
		m.Weight = new(big.Int).Set(m.Weight)
		members[i].member = m
	}
	if !validLimits(l) {
		return nil, reject("LOCAL_LIMIT")
	}
	sort.Slice(members, func(i, j int) bool { return bytes.Compare(members[i].member.ID[:], members[j].member.ID[:]) < 0 })
	verifier, err := verify.New(verify.Limits{MaxSigners: MaxMembers, MaxMessageBytes: contextwire.ExitBytes})
	if err != nil {
		return nil, reject("BOOTSTRAP_INTERNAL")
	}
	canonicalKeys := make(map[[48]byte]bool, len(members))
	weighted := make([]quorumbitmap.Member, len(members))
	for i := range members {
		m := members[i].member
		key, err := verifier.VerifyPoP(m.PublicKey[:], m.PoP[:])
		if err != nil {
			return nil, cryptoError("POP_", err)
		}
		canonical, err := key.Bytes()
		if err != nil || canonical != m.PublicKey {
			return nil, reject("BOOTSTRAP_INTERNAL")
		}
		if canonicalKeys[canonical] {
			return nil, reject("DUPLICATE_PUBLIC_KEY")
		}
		canonicalKeys[canonical] = true
		members[i].key = key
		weighted[i] = quorumbitmap.Member{ID: m.ID, KeyID: m.KeyID, Weight: m.Weight}
	}
	snapshot, err := quorumbitmap.NewSnapshot(b.Context, weighted)
	if err != nil {
		return nil, setError(err)
	}
	empty, err := quorumbitmap.EncodeSelection(snapshot, b.Context, nil, certificateLimits().MaxBitmapWireBytes)
	if err != nil {
		return nil, setError(err)
	}
	summary, err := quorumbitmap.Tally(snapshot, b.Context, empty, certificateLimits().MaxBitmapWireBytes)
	if err != nil {
		return nil, setError(err)
	}
	_, id, err := canonicalBootstrap(b.Namespace, b.Context, members)
	if err != nil {
		return nil, err
	}
	return &core{context: b.Context, namespace: b.Namespace, journalID: id, members: members, snapshot: snapshot, verifier: verifier, total: summary.Total.String(), limits: l}, nil
}

func Open(directory, name string, b Bootstrap, l durablelog.Limits) (*Journal, error) {
	return openWithLog(directory, name, b, l, func(dir, name string, h durablelog.Header, l durablelog.Limits) (journalIO, error) {
		return durablelog.Open(dir, name, h, l)
	})
}
func openWithLog(directory, name string, b Bootstrap, l durablelog.Limits, opener logOpener) (*Journal, error) {
	c, err := bootstrapCore(b, l)
	if err != nil {
		return nil, err
	}
	h := durablelog.Header{NetworkID: c.context.NetworkID, ChainIDLE: c.context.ChainIDLE, GenesisHash: c.context.GenesisHash, JournalID: c.journalID}
	c.headerDigest = journalHeaderDigest(h)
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
	current := &state{logBytes: durablelog.HeaderSize, records: make([]*entry, 0, len(records))}
	for i, record := range records {
		if record.Sequence() != uint64(i)+1 {
			return nil, reject("REPLAY_SEQUENCE")
		}
		target, tc, err := readFrame(record.Payload())
		if err != nil {
			return nil, err
		}
		data, err := c.checkTC(tc)
		if err != nil {
			return nil, replayError(err)
		}
		if target != data.target {
			return nil, reject("REPLAY_TARGET")
		}
		if target <= current.floor {
			return nil, reject("REPLAY_NO_ADVANCE")
		}
		data.sequence, data.digest = record.Sequence(), record.Digest()
		current.floor, current.sequence, current.digest = target, data.sequence, data.digest
		current.logBytes += uint64(durablelog.RecordOverhead + frameHeaderBytes + len(tc))
		current.records = append(current.records, data)
	}
	c.log, c.state = log, current
	complete = true
	return &Journal{core: c}, nil
}

func cryptoError(prefix string, err error) error {
	var e *verify.Error
	if errors.As(err, &e) && e != nil {
		return reject(prefix + e.Code)
	}
	return reject(prefix + "INTERNAL")
}
func setError(err error) error {
	var e *quorumbitmap.Error
	if errors.As(err, &e) && e != nil {
		return reject("SET_" + e.Code)
	}
	return reject("BOOTSTRAP_INTERNAL")
}
func decodeError(err error) error {
	var cert *certwire.Error
	var ctx *contextwire.Error
	var bitmap *quorumbitmap.Error
	var primitive *borsh.Error
	switch {
	case errors.As(err, &cert) && cert != nil:
		return reject("TC_" + cert.Code)
	case errors.As(err, &ctx) && ctx != nil:
		return reject("TC_EXIT_" + ctx.Code)
	case errors.As(err, &bitmap) && bitmap != nil:
		return reject("BITMAP_" + bitmap.Code)
	case errors.As(err, &primitive) && primitive != nil:
		return reject("BITMAP_" + primitive.Code)
	default:
		return reject("DECODE_INTERNAL")
	}
}
func replayError(err error) error {
	var e *Error
	if errors.As(err, &e) && e != nil {
		return reject("REPLAY_" + e.Code)
	}
	return reject("REPLAY_DECODE_INTERNAL")
}
func logError(err error) error {
	switch {
	case err == durablelog.ErrLimits:
		return reject("LOG_LIMIT")
	case errors.Is(err, durablelog.ErrUnsupported):
		return reject("LOG_UNSUPPORTED")
	case errors.Is(err, durablelog.ErrPath):
		return reject("LOG_PATH")
	case errors.Is(err, durablelog.ErrLocked):
		return reject("LOG_LOCKED")
	case errors.Is(err, durablelog.ErrHeader):
		return reject("LOG_HEADER")
	case errors.Is(err, durablelog.ErrCorrupt):
		return reject("LOG_CORRUPT")
	case errors.Is(err, durablelog.ErrIO):
		return reject("LOG_IO")
	case errors.Is(err, durablelog.ErrClosed):
		return reject("LOG_CLOSED")
	case errors.Is(err, durablelog.ErrPoisoned):
		return reject("LOG_POISONED")
	default:
		return reject("LOG_INTERNAL")
	}
}

func (c *core) checkTC(input []byte) (*entry, error) {
	if len(input) > maxTCBytes {
		_, err := certwire.DecodeTC(input, c.snapshot, c.context, certificateLimits())
		return nil, decodeError(err)
	}
	owned := append([]byte(nil), input...)
	tc, err := certwire.DecodeTC(owned, c.snapshot, c.context, certificateLimits())
	if err != nil {
		return nil, decodeError(err)
	}
	exitBytes := owned[certwire.HeaderBytes : certwire.HeaderBytes+contextwire.ExitBytes]
	bound, err := contextbinding.BindExit(c.context, exitBytes)
	if err != nil {
		var e *contextbinding.Error
		if errors.As(err, &e) && e != nil {
			return nil, reject("BIND_" + e.Code)
		}
		return nil, reject("BIND_INTERNAL")
	}
	projection, ok := bound.Snapshot()
	if !ok || projection.Value != tc.Exit || !bytes.Equal(projection.ValueBytes, exitBytes) {
		return nil, reject("BIND_INTERNAL")
	}
	summary, err := quorumbitmap.Tally(c.snapshot, c.context, tc.BitmapWire, certificateLimits().MaxBitmapWireBytes)
	if err != nil {
		return nil, decodeError(err)
	}
	if !summary.MeetsWeightThreshold {
		return nil, reject("QUORUM")
	}
	keys := make([]verify.VerifiedKey, 0, int(summary.SignerCount))
	bitmap := tc.BitmapWire[4:]
	for i, member := range c.members {
		if bitmap[i/8]&(1<<uint(i%8)) != 0 {
			keys = append(keys, member.key)
		}
	}
	if err := c.verifier.FastAggregateVerify(keys, projection.ValueBytes, tc.AggregateSignature[:]); err != nil {
		return nil, cryptoError("BLS_", err)
	}
	if summary.Total.String() != c.total {
		return nil, reject("BIND_INTERNAL")
	}
	data := &entry{context: c.context, namespace: c.namespace, journalID: c.journalID, target: tc.Exit.TargetView, tcLength: uint16(len(owned)),
		exitID: projection.PropositionID, total: c.total, selected: summary.Selected.String(), signerCount: summary.SignerCount}
	copy(data.tc[:], owned)
	copy(data.exit[:], projection.ValueBytes)
	return data, nil
}

func (j *Journal) valid() bool { return j != nil && j.core != nil }
func (c *core) usable() error {
	if c.closed {
		return reject("CLOSED")
	}
	if c.poisoned {
		return reject("POISONED")
	}
	return nil
}
func (j *Journal) AdvanceWithTC(raw []byte) (Receipt, error) {
	if !j.valid() {
		return Receipt{}, reject("JOURNAL")
	}
	c := j.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return Receipt{}, err
	}
	data, err := c.checkTC(raw)
	if err != nil {
		return Receipt{}, err
	}
	current := c.state
	if data.target <= current.floor {
		return Receipt{}, reject("NO_ADVANCE")
	}
	frame := makeFrame(data.target, data.tc[:data.tcLength])
	wireBytes := uint64(durablelog.RecordOverhead + len(frame))
	if uint64(len(frame)) > uint64(c.limits.MaxPayloadBytes) || current.sequence >= c.limits.MaxRecords || current.logBytes > c.limits.MaxLogBytes || wireBytes > c.limits.MaxLogBytes-current.logBytes {
		return Receipt{}, reject("LOG_LIMIT")
	}
	data.sequence = current.sequence + 1
	previous := current.digest
	if current.sequence == 0 {
		previous = c.headerDigest
	}
	data.digest = expectedRecordDigest(data.sequence, previous, frame)
	entries := make([]*entry, len(current.records)+1)
	copy(entries, current.records)
	entries[len(current.records)] = data
	next := &state{floor: data.target, sequence: data.sequence, logBytes: current.logBytes + wireBytes, digest: data.digest, records: entries}
	ack, err := c.log.Append(frame)
	if err != nil {
		if err != durablelog.ErrLimits {
			c.poisoned = true
		}
		return Receipt{}, logError(err)
	}
	sequence, sequenceErr := ack.Sequence()
	payload, payloadErr := ack.Payload()
	digest, digestErr := ack.Digest()
	if sequenceErr != nil || payloadErr != nil || digestErr != nil || sequence != data.sequence || !bytes.Equal(payload, frame) || digest != data.digest {
		c.poisoned = true
		return Receipt{}, reject("APPEND_RECEIPT")
	}
	c.state = next
	return Receipt{data: data}, nil
}
func (j *Journal) Snapshot() (StateView, error) {
	if !j.valid() {
		return StateView{}, reject("JOURNAL")
	}
	c := j.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return StateView{}, err
	}
	s := c.state
	var latest []byte
	if len(s.records) > 0 {
		d := s.records[len(s.records)-1]
		latest = append([]byte(nil), d.tc[:d.tcLength]...)
	}
	return StateView{Context: c.context, Namespace: c.namespace, JournalID: c.journalID, MemberCount: uint64(len(c.members)), TotalWeight: c.total, ViewFloor: s.floor,
		Sequence: s.sequence, RecordDigest: s.digest, LatestTC: latest, Meaning: "development_timeout_state", Trust: givenTrust, LocalDurable: true, CryptographicMatch: s.sequence > 0}, nil
}
func (j *Journal) ReplayRecords() ([]ReplayView, error) {
	if !j.valid() {
		return nil, reject("JOURNAL")
	}
	c := j.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.usable(); err != nil {
		return nil, err
	}
	views := make([]ReplayView, len(c.state.records))
	for i, d := range c.state.records {
		views[i] = ReplayView(d.view("development_timeout_replay_view"))
	}
	return views, nil
}
func (j *Journal) Close() error {
	if !j.valid() {
		return reject("JOURNAL")
	}
	c := j.core
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return reject("CLOSED")
	}
	c.closed = true
	if err := c.log.Close(); err != nil {
		c.poisoned = true
		return logError(err)
	}
	return nil
}
