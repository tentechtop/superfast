//go:build linux && !android

package timeoutjournal

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strconv"
	"sync"
	"syscall"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/certwire"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
)

type proofStateWire struct {
	Context              contextWire `json:"context"`
	NamespaceHex         string      `json:"namespaceHex"`
	JournalIDHex         string      `json:"journalIDHex"`
	MemberCount          string      `json:"memberCount"`
	TotalWeight          string      `json:"totalWeight"`
	ViewFloor            string      `json:"viewFloor"`
	LatestTCHex          string      `json:"latestTCHex"`
	ObservedQC1Hex       string      `json:"observedQC1Hex"`
	ObservedPrepareIDHex string      `json:"observedPrepareIDHex"`
	ObservedView         string      `json:"observedView"`
	ObservedBlockHashHex string      `json:"observedBlockHashHex"`
	ConflictAHex         string      `json:"conflictAHex"`
	ConflictBHex         string      `json:"conflictBHex"`
	Halted               bool        `json:"halted"`
	Sequence             string      `json:"sequence"`
	RecordDigestHex      string      `json:"recordDigestHex"`
	Meaning              string      `json:"meaning"`
	Trust                string      `json:"trust"`
	LocalDurable         bool        `json:"localDurable"`
	CryptographicMatch   bool        `json:"cryptographicMatch"`
	HistoryAuthenticated bool        `json:"historyAuthenticated"`
	BlockValidated       bool        `json:"blockValidated"`
	SigningAuthorized    bool        `json:"signingAuthorized"`
	Finalized            bool        `json:"finalized"`
	FundsAuthorized      bool        `json:"fundsAuthorized"`
}
type proofEntryWire struct {
	Kind       uint8          `json:"kind"`
	PayloadHex string         `json:"payloadHex"`
	Image      proofStateWire `json:"image"`
}
type proofBootstrapCase struct {
	ID        string        `json:"id"`
	Bootstrap bootstrapWire `json:"bootstrap"`
	Expected  struct {
		OK                   bool           `json:"ok"`
		ErrorCode            *string        `json:"errorCode"`
		CanonicalHex         string         `json:"canonicalHex"`
		BootstrapIDHex       string         `json:"bootstrapIDHex"`
		JournalIDPreimageHex string         `json:"journalIDPreimageHex"`
		JournalIDHex         string         `json:"journalIDHex"`
		HeaderHex            string         `json:"headerHex"`
		State                proofStateWire `json:"state"`
	} `json:"expected"`
}
type proofInput struct {
	Operation string `json:"operation"`
	ValueHex  string `json:"valueHex"`
}
type proofStep struct {
	ID         string         `json:"id"`
	Operation  string         `json:"operation"`
	ValueHex   string         `json:"valueHex"`
	PayloadHex string         `json:"payloadHex"`
	FrameHex   string         `json:"frameHex"`
	Receipt    proofEntryWire `json:"receipt"`
	Replay     proofEntryWire `json:"replay"`
	State      proofStateWire `json:"state"`
}
type proofHistoryCase struct {
	ID            string         `json:"id"`
	BootstrapID   string         `json:"bootstrapID"`
	Steps         []proofStep    `json:"steps"`
	LogHex        string         `json:"logHex"`
	ExpectedState proofStateWire `json:"expectedState"`
}
type proofObserveCase struct {
	ID          string       `json:"id"`
	BootstrapID string       `json:"bootstrapID"`
	Initial     []proofInput `json:"initial"`
	Operation   string       `json:"operation"`
	ValueHex    string       `json:"valueHex"`
	Limits      *limitsWire  `json:"limits"`
	Expected    struct {
		OK        bool            `json:"ok"`
		ErrorCode string          `json:"errorCode"`
		Receipt   json.RawMessage `json:"receipt"`
		State     proofStateWire  `json:"state"`
		LogHex    string          `json:"logHex"`
	} `json:"expected"`
}
type proofReplayCase struct {
	ID          string `json:"id"`
	BootstrapID string `json:"bootstrapID"`
	LogHex      string `json:"logHex"`
	Expected    struct {
		OK        bool            `json:"ok"`
		ErrorCode string          `json:"errorCode"`
		State     json.RawMessage `json:"state"`
	} `json:"expected"`
}
type proofCorpus struct {
	Format         string `json:"format"`
	Version        string `json:"version"`
	GeneratedAtUTC string `json:"generatedAtUtc"`
	SourceInputs   []struct {
		Path   string `json:"path"`
		Bytes  uint64 `json:"bytes"`
		SHA256 string `json:"sha256"`
	} `json:"sourceInputs"`
	Scope struct {
		CandidateOnly              bool   `json:"candidateOnly"`
		Authority                  string `json:"authority"`
		PublicTestScalarsOnly      bool   `json:"publicTestScalarsOnly"`
		HistoryAuthenticated       bool   `json:"historyAuthenticated"`
		SigningAuthorized          bool   `json:"signingAuthorized"`
		FinalityVerified           bool   `json:"finalityVerified"`
		FundsAuthorized            bool   `json:"fundsAuthorized"`
		LocalExitIntentImplemented bool   `json:"localExitIntentImplemented"`
		WholeConsensusImplemented  bool   `json:"wholeConsensusImplemented"`
		BlockValidated             bool   `json:"blockValidated"`
		ProtocolLockImplemented    bool   `json:"protocolLockImplemented"`
	} `json:"scope"`
	Bootstraps   []proofBootstrapCase `json:"bootstraps"`
	Histories    []proofHistoryCase   `json:"histories"`
	ObserveCases []proofObserveCase   `json:"observeCases"`
	ReplayCases  []proofReplayCase    `json:"replayCases"`
}

func proofImageKeys(t *testing.T, raw json.RawMessage) {
	f := requireKeys(t, raw, "context", "namespaceHex", "journalIDHex", "memberCount", "totalWeight", "viewFloor", "latestTCHex", "observedQC1Hex", "observedPrepareIDHex", "observedView", "observedBlockHashHex", "conflictAHex", "conflictBHex", "halted", "sequence", "recordDigestHex", "meaning", "trust", "localDurable", "cryptographicMatch", "historyAuthenticated", "blockValidated", "signingAuthorized", "finalized", "fundsAuthorized")
	contextKeys(t, f["context"])
}
func proofEntryKeys(t *testing.T, raw json.RawMessage) {
	f := requireKeys(t, raw, "kind", "payloadHex", "image")
	proofImageKeys(t, f["image"])
}
func proofLoadCorpus(t *testing.T) proofCorpus {
	t.Helper()
	path := os.Getenv("CONSENSUS_PROOF_JOURNAL_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "vectors", "consensus", "proof-image-v0.1.json")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	root := requireKeys(t, raw, "format", "version", "generatedAtUtc", "sourceInputs", "scope", "bootstraps", "histories", "observeCases", "replayCases")
	requireKeys(t, root["scope"], "candidateOnly", "authority", "publicTestScalarsOnly", "historyAuthenticated", "signingAuthorized", "finalityVerified", "fundsAuthorized", "localExitIntentImplemented", "wholeConsensusImplemented", "blockValidated", "protocolLockImplemented")
	for _, source := range rawArray(t, root["sourceInputs"]) {
		requireKeys(t, source, "path", "bytes", "sha256")
	}
	for _, row := range rawArray(t, root["bootstraps"]) {
		f := requireKeys(t, row, "id", "bootstrap", "expected")
		b := requireKeys(t, f["bootstrap"], "namespaceHex", "context", "members")
		contextKeys(t, b["context"])
		for _, m := range rawArray(t, b["members"]) {
			requireKeys(t, m, "idHex", "keyIDHex", "weight", "publicKeyHex", "popHex")
		}
		e := requireKeys(t, f["expected"], "ok", "errorCode", "canonicalHex", "bootstrapIDHex", "journalIDPreimageHex", "journalIDHex", "headerHex", "state")
		proofImageKeys(t, e["state"])
	}
	for _, row := range rawArray(t, root["histories"]) {
		f := requireKeys(t, row, "id", "bootstrapID", "steps", "logHex", "expectedState")
		proofImageKeys(t, f["expectedState"])
		for _, step := range rawArray(t, f["steps"]) {
			s := requireKeys(t, step, "id", "operation", "valueHex", "payloadHex", "frameHex", "receipt", "replay", "state")
			proofEntryKeys(t, s["receipt"])
			proofEntryKeys(t, s["replay"])
			proofImageKeys(t, s["state"])
		}
	}
	for _, row := range rawArray(t, root["observeCases"]) {
		f := requireKeys(t, row, "id", "bootstrapID", "initial", "operation", "valueHex", "limits", "expected")
		for _, input := range rawArray(t, f["initial"]) {
			requireKeys(t, input, "operation", "valueHex")
		}
		if !bytes.Equal(bytes.TrimSpace(f["limits"]), []byte("null")) {
			requireKeys(t, f["limits"], "maxPayloadBytes", "maxRecords", "maxLogBytes")
		}
		e := requireKeys(t, f["expected"], "ok", "errorCode", "receipt", "state", "logHex")
		proofImageKeys(t, e["state"])
	}
	for _, row := range rawArray(t, root["replayCases"]) {
		f := requireKeys(t, row, "id", "bootstrapID", "logHex", "expected")
		requireKeys(t, f["expected"], "ok", "errorCode", "state")
	}
	var c proofCorpus
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&c); err != nil {
		t.Fatal(err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		t.Fatal("trailing proof corpus")
	}
	count := len(c.Bootstraps) + len(c.Histories) + len(c.ObserveCases) + len(c.ReplayCases)
	if c.Format != "superfast.f1-f7.consensus-proof-image-vectors.v1" || c.Version != ProofJournalVersion || count != 24 || len(c.Bootstraps) != 1 || len(c.Histories) != 2 || len(c.ObserveCases) != 8 || len(c.ReplayCases) != 13 {
		t.Fatal("bounded proof corpus format/count")
	}
	stamp, err := time.Parse(time.RFC3339Nano, c.GeneratedAtUTC)
	if err != nil {
		t.Fatal(err)
	}
	_, offset := stamp.Zone()
	if offset != 0 {
		t.Fatal("proof corpus UTC")
	}
	s := c.Scope
	if !s.CandidateOnly || !s.PublicTestScalarsOnly || s.Authority != "none" || s.HistoryAuthenticated || s.SigningAuthorized || s.FinalityVerified || s.FundsAuthorized || s.LocalExitIntentImplemented || s.WholeConsensusImplemented || s.BlockValidated || s.ProtocolLockImplemented {
		t.Fatal("proof corpus elevates trust/permissions")
	}
	for _, source := range c.SourceInputs {
		if source.Path == "" || source.Bytes == 0 {
			t.Fatal("proof corpus source metadata")
		}
		parseHex(t, source.SHA256, 32)
	}
	seen := make(map[string]bool)
	checkID := func(id string) {
		if id == "" || seen[id] {
			t.Fatal("proof corpus duplicate/missing id")
		}
		seen[id] = true
	}
	for _, b := range c.Bootstraps {
		checkID(b.ID)
		if !b.Expected.OK || b.Expected.ErrorCode != nil {
			t.Fatal("proof bootstrap polarity")
		}
		b.Bootstrap.value(t)
		parseHex(t, b.Expected.CanonicalHex, -1)
		parseHex(t, b.Expected.BootstrapIDHex, 32)
		parseHex(t, b.Expected.JournalIDPreimageHex, 44)
		parseHex(t, b.Expected.JournalIDHex, 32)
		parseHex(t, b.Expected.HeaderHex, durablelog.HeaderSize)
		proofValidateImage(t, b.Expected.State)
	}
	for _, h := range c.Histories {
		checkID(h.ID)
		if len(h.Steps) == 0 {
			t.Fatal("proof history empty")
		}
		parseHex(t, h.LogHex, -1)
		proofValidateImage(t, h.ExpectedState)
		for _, step := range h.Steps {
			proofValidateInput(t, proofInput{step.Operation, step.ValueHex})
			parseHex(t, step.PayloadHex, -1)
			parseHex(t, step.FrameHex, -1)
			proofValidateEntry(t, step.Receipt)
			proofValidateEntry(t, step.Replay)
			proofValidateImage(t, step.State)
		}
	}
	for _, o := range c.ObserveCases {
		checkID(o.ID)
		for _, input := range o.Initial {
			proofValidateInput(t, input)
		}
		proofValidateInput(t, proofInput{o.Operation, o.ValueHex})
		if o.Expected.OK || o.Expected.ErrorCode == "" || !bytes.Equal(bytes.TrimSpace(o.Expected.Receipt), []byte("null")) {
			t.Fatal("proof observe refusal polarity")
		}
		proofValidateImage(t, o.Expected.State)
		parseHex(t, o.Expected.LogHex, -1)
	}
	for _, r := range c.ReplayCases {
		checkID(r.ID)
		if r.Expected.OK || r.Expected.ErrorCode == "" || !bytes.Equal(bytes.TrimSpace(r.Expected.State), []byte("null")) {
			t.Fatal("proof replay refusal polarity")
		}
		parseHex(t, r.LogHex, -1)
	}
	return c
}
func proofValidateInput(t *testing.T, in proofInput) {
	if in.Operation != "tc" && in.Operation != "qc1" {
		t.Fatal("proof input operation")
	}
	parseHex(t, in.ValueHex, -1)
}
func proofValidateImage(t *testing.T, s proofStateWire) {
	s.Context.value(t)
	parseHex(t, s.NamespaceHex, 32)
	parseHex(t, s.JournalIDHex, 32)
	parseHex(t, s.RecordDigestHex, 32)
	parseHex(t, s.ObservedPrepareIDHex, 32)
	parseHex(t, s.ObservedBlockHashHex, 32)
	parseHex(t, s.LatestTCHex, -1)
	parseHex(t, s.ObservedQC1Hex, -1)
	parseHex(t, s.ConflictAHex, -1)
	parseHex(t, s.ConflictBHex, -1)
	u64(t, s.MemberCount)
	u64(t, s.ViewFloor)
	u64(t, s.ObservedView)
	sequence := u64(t, s.Sequence)
	exactWeight(t, s.TotalWeight)
	if s.Trust != givenTrust || !s.LocalDurable || s.CryptographicMatch != (sequence > 0) || s.HistoryAuthenticated || s.BlockValidated || s.SigningAuthorized || s.Finalized || s.FundsAuthorized {
		t.Fatal("proof image false-permission scope")
	}
	if s.Meaning != "development_consensus_proof_state" && s.Meaning != "development_consensus_proof_append_receipt" && s.Meaning != "development_consensus_proof_replay_view" {
		t.Fatal("proof image meaning")
	}
}
func proofValidateEntry(t *testing.T, r proofEntryWire) {
	if r.Kind < 1 || r.Kind > 3 {
		t.Fatal("proof record kind")
	}
	parseHex(t, r.PayloadHex, -1)
	proofValidateImage(t, r.Image)
}
func proofImageView(s ProofStateView) proofStateWire {
	return proofStateWire{Context: contextView(s.Context), NamespaceHex: hex.EncodeToString(s.Namespace[:]), JournalIDHex: hex.EncodeToString(s.JournalID[:]),
		MemberCount: strconv.FormatUint(s.MemberCount, 10), TotalWeight: s.TotalWeight, ViewFloor: strconv.FormatUint(s.ViewFloor, 10), LatestTCHex: hex.EncodeToString(s.LatestTC),
		ObservedQC1Hex: hex.EncodeToString(s.ObservedQC1), ObservedPrepareIDHex: hex.EncodeToString(s.ObservedPrepareID[:]), ObservedView: strconv.FormatUint(s.ObservedView, 10),
		ObservedBlockHashHex: hex.EncodeToString(s.ObservedBlockHash[:]), ConflictAHex: hex.EncodeToString(s.ConflictA), ConflictBHex: hex.EncodeToString(s.ConflictB),
		Halted: s.Halted, Sequence: strconv.FormatUint(s.Sequence, 10), RecordDigestHex: hex.EncodeToString(s.RecordDigest[:]), Meaning: s.Meaning, Trust: s.Trust,
		LocalDurable: s.LocalDurable, CryptographicMatch: s.CryptographicMatch, HistoryAuthenticated: s.HistoryAuthenticated, BlockValidated: s.BlockValidated,
		SigningAuthorized: s.SigningAuthorized, Finalized: s.Finalized, FundsAuthorized: s.FundsAuthorized}
}
func proofEntryView(r ProofEntryView) proofEntryWire {
	return proofEntryWire{Kind: r.Kind, PayloadHex: hex.EncodeToString(r.Payload), Image: proofImageView(r.Image)}
}
func proofFindBootstrap(t *testing.T, c proofCorpus, id string) proofBootstrapCase {
	t.Helper()
	for _, b := range c.Bootstraps {
		if b.ID == id {
			return b
		}
	}
	t.Fatal("unknown proof bootstrap")
	return proofBootstrapCase{}
}
func proofSnapshot(t *testing.T, j *ProofJournal) ProofStateView {
	t.Helper()
	s, err := j.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	return s
}
func proofReadLog(t *testing.T, dir string) []byte {
	t.Helper()
	wire, err := os.ReadFile(filepath.Join(dir, "proof.log"))
	if err != nil {
		t.Fatal(err)
	}
	return wire
}
func proofObserve(j *ProofJournal, operation string, raw []byte) (ProofReceipt, error) {
	if operation == "tc" {
		return j.ObserveTC(raw)
	}
	return j.ObserveQC1(raw)
}
func proofFill(t *testing.T, j *ProofJournal, initial []proofInput) {
	t.Helper()
	for _, input := range initial {
		if _, err := proofObserve(j, input.Operation, parseHex(t, input.ValueHex, -1)); err != nil {
			t.Fatal(err)
		}
	}
}

func TestProofJournalBootstrapDomainFacts(t *testing.T) {
	c := proofLoadCorpus(t)
	for _, b := range c.Bootstraps {
		t.Run(b.ID, func(t *testing.T) {
			dir := ownedPrivateDir(t)
			given := b.Bootstrap.value(t)
			j, err := OpenProofJournal(dir, "proof.log", given, DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			defer j.Close()
			if !reflect.DeepEqual(proofImageView(proofSnapshot(t, j)), b.Expected.State) {
				t.Fatal("proof bootstrap full image")
			}
			canonical, base, err := canonicalBootstrap(j.core.base.namespace, j.core.base.context, j.core.base.members)
			preimage, id := proofJournalID(base)
			if err != nil || hex.EncodeToString(canonical) != b.Expected.CanonicalHex || hex.EncodeToString(base[:]) != b.Expected.BootstrapIDHex ||
				hex.EncodeToString(preimage[:]) != b.Expected.JournalIDPreimageHex || hex.EncodeToString(id[:]) != b.Expected.JournalIDHex || !bytes.Equal(proofReadLog(t, dir), parseHex(t, b.Expected.HeaderHex, -1)) {
				t.Fatal("complete independent domain/header facts")
			}
			if err := j.Close(); err != nil {
				t.Fatal(err)
			}
			before := proofReadLog(t, dir)
			old, err := Open(dir, "proof.log", given, DefaultLimits())
			requireError(t, err, "LOG_HEADER")
			if old != nil || !bytes.Equal(proofReadLog(t, dir), before) {
				t.Fatal("TC-only journal accepted/repaired new proof domain")
			}
		})
	}
}

func TestProofJournalIndependentFullImagesAndReplay(t *testing.T) {
	c := proofLoadCorpus(t)
	for _, h := range c.Histories {
		t.Run(h.ID, func(t *testing.T) {
			base := proofFindBootstrap(t, c, h.BootstrapID)
			dir := ownedPrivateDir(t)
			j, err := OpenProofJournal(dir, "proof.log", base.Bootstrap.value(t), DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			defer j.Close()
			file := parseHex(t, base.Expected.HeaderHex, -1)
			for _, step := range h.Steps {
				raw := parseHex(t, step.ValueHex, -1)
				before := append([]byte(nil), raw...)
				receipt, err := proofObserve(j, step.Operation, raw)
				if err != nil {
					t.Fatal(err)
				}
				view, err := receipt.View()
				if err != nil || !reflect.DeepEqual(proofEntryView(view), step.Receipt) || !bytes.Equal(raw, before) {
					t.Fatal("independent full live proof receipt/input ownership")
				}
				file = append(file, parseHex(t, step.FrameHex, -1)...)
				if !bytes.Equal(proofReadLog(t, dir), file) || !bytes.Equal(view.Payload, parseHex(t, step.PayloadHex, -1)) || !reflect.DeepEqual(proofImageView(proofSnapshot(t, j)), step.State) {
					t.Fatal("independent full file/payload/image")
				}
				records, err := j.ReplayRecords()
				if err != nil || len(records) != int(view.Image.Sequence) || !reflect.DeepEqual(proofEntryView(ProofEntryView(records[len(records)-1])), step.Replay) {
					t.Fatal("independent full replay differs")
				}
			}
			if hex.EncodeToString(proofReadLog(t, dir)) != h.LogHex {
				t.Fatal("final complete independent log")
			}
			if err := j.Close(); err != nil {
				t.Fatal(err)
			}
			j, err = OpenProofJournal(dir, "proof.log", base.Bootstrap.value(t), DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			defer j.Close()
			if !reflect.DeepEqual(proofImageView(proofSnapshot(t, j)), h.ExpectedState) {
				t.Fatal("reopened whole proof image")
			}
			records, err := j.ReplayRecords()
			if err != nil || len(records) != len(h.Steps) {
				t.Fatal("reopened records")
			}
			for i, r := range records {
				if !reflect.DeepEqual(proofEntryView(ProofEntryView(r)), h.Steps[i].Replay) {
					t.Fatal("reopened full record image")
				}
			}
			if h.ExpectedState.Halted {
				before := proofReadLog(t, dir)
				receipt, err := j.ObserveTC(nil)
				requireError(t, err, "HALTED")
				if receipt != (ProofReceipt{}) || !bytes.Equal(proofReadLog(t, dir), before) {
					t.Fatal("terminal nil TC bypassed halt")
				}
				_, err = j.ObserveQC1(nil)
				requireError(t, err, "HALTED")
			}
		})
	}
	t.Log("new full TC/QC1/history-view conflict images; highest QC observation retained, no protocol lock/finality")
}

func TestProofJournalIndependentRefusalsNoWrite(t *testing.T) {
	c := proofLoadCorpus(t)
	for _, o := range c.ObserveCases {
		t.Run(o.ID, func(t *testing.T) {
			base := proofFindBootstrap(t, c, o.BootstrapID)
			dir := ownedPrivateDir(t)
			j, err := OpenProofJournal(dir, "proof.log", base.Bootstrap.value(t), o.Limits.value(t))
			if err != nil {
				t.Fatal(err)
			}
			defer j.Close()
			proofFill(t, j, o.Initial)
			before, image := proofReadLog(t, dir), proofSnapshot(t, j)
			receipt, err := proofObserve(j, o.Operation, parseHex(t, o.ValueHex, -1))
			requireError(t, err, o.Expected.ErrorCode)
			if receipt != (ProofReceipt{}) || !reflect.DeepEqual(proofSnapshot(t, j), image) || !reflect.DeepEqual(proofImageView(image), o.Expected.State) ||
				!bytes.Equal(proofReadLog(t, dir), before) || hex.EncodeToString(before) != o.Expected.LogHex {
				t.Fatal("refused proof produced receipt/state/file change")
			}
		})
	}
	t.Logf("%d fixed new observation refusals, whole images/files unchanged", len(c.ObserveCases))
}

func TestProofJournalIndependentBadReplayNoRepair(t *testing.T) {
	c := proofLoadCorpus(t)
	for _, r := range c.ReplayCases {
		t.Run(r.ID, func(t *testing.T) {
			base := proofFindBootstrap(t, c, r.BootstrapID)
			dir := ownedPrivateDir(t)
			wire := parseHex(t, r.LogHex, -1)
			if err := os.WriteFile(filepath.Join(dir, "proof.log"), wire, 0600); err != nil {
				t.Fatal(err)
			}
			j, err := OpenProofJournal(dir, "proof.log", base.Bootstrap.value(t), DefaultLimits())
			requireError(t, err, r.Expected.ErrorCode)
			if j != nil || !bytes.Equal(proofReadLog(t, dir), wire) {
				t.Fatal("bad proof replay published prefix/repaired file")
			}
		})
	}
}

func TestProofJournalMaximumFrameIndependentDigest(t *testing.T) {
	c := proofLoadCorpus(t)
	found := false
	for _, r := range c.ReplayCases {
		wire := parseHex(t, r.LogHex, -1)
		if len(wire) != durablelog.HeaderSize+durablelog.RecordOverhead+1771 {
			continue
		}
		found = true
		base := proofFindBootstrap(t, c, r.BootstrapID)
		dir := ownedPrivateDir(t)
		if err := os.WriteFile(filepath.Join(dir, "proof.log"), wire, 0600); err != nil {
			t.Fatal(err)
		}
		given := base.Bootstrap.value(t)
		h := durablelog.Header{NetworkID: given.Context.NetworkID, ChainIDLE: given.Context.ChainIDLE, GenesisHash: given.Context.GenesisHash, JournalID: fixed32(t, base.Expected.JournalIDHex)}
		log, err := durablelog.Open(dir, "proof.log", h, DefaultLimits())
		if err != nil {
			t.Fatal(err)
		}
		defer log.Close()
		records, err := log.Records()
		if err != nil || len(records) != 1 {
			t.Fatal("independent maximum outer frame invalid")
		}
		payload := records[0].Payload()
		kind, a, b, err := readProofFrame(payload)
		if err != nil || kind != 3 || len(payload) != 1771 || len(a) != 876 || len(b) != 876 {
			t.Fatal("maximum full frame truncated or over budget")
		}
		previous := sha256.Sum256(wire[:durablelog.HeaderSize])
		digest := records[0].Digest()
		if expectedProofDigest(1, previous, payload) != digest || !bytes.Equal(digest[:], wire[len(wire)-32:]) {
			t.Fatal("maximum1771 digest differs from independent complete record")
		}
	}
	if !found {
		t.Fatal("missing frozen independent1771 outer-frame fact")
	}
	t.Log("1771 outer capacity/digest only; no claim of 4096-member PoP/BLS acceptance")
}

func proofMutateView(view *ProofStateView) {
	for _, raw := range [][]byte{view.LatestTC, view.ObservedQC1, view.ConflictA, view.ConflictB} {
		if len(raw) > 0 {
			raw[0] ^= 255
		}
	}
	view.Context.ChainIDLE[31] ^= 255
	view.ObservedPrepareID[0] ^= 255
	view.ObservedBlockHash[0] ^= 255
	view.SigningAuthorized, view.BlockValidated, view.Halted = true, true, !view.Halted
}
func TestProofJournalDetachedCopiesConcurrentFirstProofAndSharedClose(t *testing.T) {
	c := proofLoadCorpus(t)
	h := c.Histories[0]
	base := proofFindBootstrap(t, c, h.BootstrapID)
	dir := ownedPrivateDir(t)
	given := base.Bootstrap.value(t)
	j, err := OpenProofJournal(dir, "proof.log", given, DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	defer j.Close()
	copied := *j
	given.Members[0].Weight.SetInt64(1)
	given.Members[0].PublicKey[0] ^= 255
	given.Context.ChainIDLE[31] ^= 255
	given.Members = nil
	qcIndex := -1
	for i, step := range h.Steps {
		if step.Operation == "qc1" {
			qcIndex = i
			break
		}
		raw := parseHex(t, step.ValueHex, -1)
		receipt, err := proofObserve(j, step.Operation, raw)
		if err != nil {
			t.Fatal(err)
		}
		for k := range raw {
			raw[k] ^= 255
		}
		view, err := receipt.View()
		if err != nil {
			t.Fatal(err)
		}
		view.Payload[0] ^= 255
		proofMutateView(&view.Image)
		fresh, _ := receipt.View()
		if !reflect.DeepEqual(proofEntryView(fresh), step.Receipt) {
			t.Fatal("receipt/raw alias before concurrent first QC")
		}
	}
	if qcIndex < 0 {
		t.Fatal("fixture has no first QC")
	}
	step := h.Steps[qcIndex]
	raw := parseHex(t, step.ValueHex, -1)
	type outcome struct {
		receipt ProofReceipt
		err     error
	}
	results := make(chan outcome, 16)
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			receipt, err := copied.ObserveQC1(append([]byte(nil), raw...))
			results <- outcome{receipt, err}
		}()
	}
	wg.Wait()
	close(results)
	success := 0
	var past ProofReceipt
	for result := range results {
		if result.err != nil {
			requireError(t, result.err, "NO_ADVANCE")
			if result.receipt != (ProofReceipt{}) {
				t.Fatal("concurrent same-ID refusal receipt")
			}
			continue
		}
		success++
		past = result.receipt
		view, err := past.View()
		if err != nil || !reflect.DeepEqual(proofEntryView(view), step.Receipt) {
			t.Fatal("concurrent first proof full ACK")
		}
	}
	if success != 1 || !reflect.DeepEqual(proofImageView(proofSnapshot(t, j)), step.State) {
		t.Fatal("more than one first-proof append/publication")
	}
	image := proofSnapshot(t, j)
	proofMutateView(&image)
	records, err := j.ReplayRecords()
	if err != nil || len(records) == 0 {
		t.Fatal("copied proof records")
	}
	records[len(records)-1].Payload[0] ^= 255
	proofMutateView(&records[len(records)-1].Image)
	freshRecords, _ := j.ReplayRecords()
	if !reflect.DeepEqual(proofImageView(proofSnapshot(t, j)), step.State) || !reflect.DeepEqual(proofEntryView(ProofEntryView(freshRecords[len(freshRecords)-1])), step.Replay) {
		t.Fatal("proof snapshot/replay alias")
	}
	view, _ := past.View()
	view.Payload[0] ^= 255
	proofMutateView(&view.Image)
	if err := copied.Close(); err != nil {
		t.Fatal(err)
	}
	_, err = j.Snapshot()
	requireError(t, err, "CLOSED")
	_, err = j.ReplayRecords()
	requireError(t, err, "CLOSED")
	_, err = j.ObserveTC(nil)
	requireError(t, err, "CLOSED")
	_, err = j.ObserveQC1(nil)
	requireError(t, err, "CLOSED")
	fresh, _ := past.View()
	if !reflect.DeepEqual(proofEntryView(fresh), step.Receipt) {
		t.Fatal("historical receipt changed after shared close")
	}
	zero, err := (ProofReceipt{}).View()
	requireError(t, err, "RECEIPT")
	if !reflect.DeepEqual(zero, ProofEntryView{}) {
		t.Fatal("zero receipt view output")
	}
	t.Log("16 ordinary concurrent copied consumers: one full first-QC append; not race evidence")
}

type proofFailingProxy struct {
	actual  *durablelog.Log
	active  bool
	err     error
	zeroACK bool
}

func (p *proofFailingProxy) Append(raw []byte) (durablelog.Receipt, error) {
	if !p.active {
		return p.actual.Append(raw)
	}
	if p.zeroACK {
		return durablelog.Receipt{}, nil
	}
	return durablelog.Receipt{}, p.err
}
func (p *proofFailingProxy) Records() ([]durablelog.Record, error) { return p.actual.Records() }
func (p *proofFailingProxy) Close() error                          { return p.actual.Close() }
func TestProofJournalUnknownAppendNoMapPublication(t *testing.T) {
	c := proofLoadCorpus(t)
	h := c.Histories[0]
	base := proofFindBootstrap(t, c, h.BootstrapID)
	qcIndex := -1
	for i, step := range h.Steps {
		if step.Operation == "qc1" {
			qcIndex = i
			break
		}
	}
	if qcIndex <= 0 {
		t.Fatal("new fault scenario needs actual TC prefix before QC")
	}
	for _, test := range []struct {
		name, code   string
		err          error
		zero, poison bool
	}{{"exact-preio-limit", "LOG_LIMIT", durablelog.ErrLimits, false, false}, {"mixed-limit-io", "LOG_IO", errors.Join(durablelog.ErrLimits, durablelog.ErrIO), false, true}, {"unknown", "LOG_INTERNAL", errors.New("private provider detail never exposed"), false, true}, {"invalid-ack", "APPEND_RECEIPT", nil, true, true}} {
		t.Run(test.name, func(t *testing.T) {
			dir := ownedPrivateDir(t)
			proxy := &proofFailingProxy{err: test.err, zeroACK: test.zero}
			j, err := openProofWithLog(dir, "proof.log", base.Bootstrap.value(t), DefaultLimits(), func(directory, name string, h durablelog.Header, l durablelog.Limits) (journalIO, error) {
				var err error
				proxy.actual, err = durablelog.Open(directory, name, h, l)
				return proxy, err
			})
			if err != nil {
				t.Fatal(err)
			}
			defer j.Close()
			for _, step := range h.Steps[:qcIndex] {
				if _, err := proofObserve(j, step.Operation, parseHex(t, step.ValueHex, -1)); err != nil {
					t.Fatal(err)
				}
			}
			before, image := proofReadLog(t, dir), j.core.state
			proxy.active = true
			step := h.Steps[qcIndex]
			receipt, err := j.ObserveQC1(parseHex(t, step.ValueHex, -1))
			requireError(t, err, test.code)
			if receipt != (ProofReceipt{}) || j.core.state != image || !bytes.Equal(proofReadLog(t, dir), before) || len(image.image.known) != 0 {
				t.Fatal("failed next-QC map/image published")
			}
			copied := *j
			if test.poison {
				_, err = copied.Snapshot()
				requireError(t, err, "POISONED")
				_, err = copied.ReplayRecords()
				requireError(t, err, "POISONED")
				_, err = copied.ObserveTC(nil)
				requireError(t, err, "POISONED")
				_, err = copied.ObserveQC1(nil)
				requireError(t, err, "POISONED")
			} else if proofSnapshot(t, j).Sequence != uint64(qcIndex) {
				t.Fatal("preIO refusal lost known actual prefix")
			}
		})
	}
	t.Run("actual-foreign-header-receipt", func(t *testing.T) {
		dir := ownedPrivateDir(t)
		var foreign *durablelog.Log
		j, err := openProofWithLog(dir, "proof.log", base.Bootstrap.value(t), DefaultLimits(), func(directory, name string, header durablelog.Header, limits durablelog.Limits) (journalIO, error) {
			header.JournalID[0] ^= 1
			var err error
			foreign, err = durablelog.Open(directory, name, header, limits)
			return foreign, err
		})
		if err != nil {
			t.Fatal(err)
		}
		defer j.Close()
		before := j.core.state
		copied := *j
		step := h.Steps[0]
		receipt, err := proofObserve(j, step.Operation, parseHex(t, step.ValueHex, -1))
		requireError(t, err, "APPEND_RECEIPT")
		if receipt != (ProofReceipt{}) || j.core.state != before {
			t.Fatal("foreign proof-domain ACK published")
		}
		records, err := foreign.Records()
		if err != nil || len(records) != 1 || records[0].Sequence() != 1 || !bytes.Equal(records[0].Payload(), parseHex(t, step.PayloadHex, -1)) || records[0].Digest() == fixed32(t, step.Receipt.Image.RecordDigestHex) {
			t.Fatal("private foreign receipt did not isolate same sequence/payload, different domain digest")
		}
		_, err = copied.Snapshot()
		requireError(t, err, "POISONED")
		_, err = copied.ReplayRecords()
		requireError(t, err, "POISONED")
		_, err = copied.ObserveTC(nil)
		requireError(t, err, "POISONED")
		_, err = copied.ObserveQC1(nil)
		requireError(t, err, "POISONED")
		t.Log("private scripted foreign-header real ACK negative, not an observed I/O failure")
	})
	t.Run("actual-directory-guard", func(t *testing.T) {
		dir := ownedPrivateDir(t)
		j, err := OpenProofJournal(dir, "proof.log", base.Bootstrap.value(t), DefaultLimits())
		if err != nil {
			t.Fatal(err)
		}
		defer j.Close()
		for _, step := range h.Steps[:qcIndex] {
			if _, err := proofObserve(j, step.Operation, parseHex(t, step.ValueHex, -1)); err != nil {
				t.Fatal(err)
			}
		}
		before, image := proofReadLog(t, dir), j.core.state
		if err := os.Chmod(dir, 0755); err != nil {
			t.Fatal(err)
		}
		defer os.Chmod(dir, 0700)
		receipt, err := j.ObserveQC1(parseHex(t, h.Steps[qcIndex].ValueHex, -1))
		requireError(t, err, "LOG_PATH")
		if receipt != (ProofReceipt{}) || j.core.state != image || len(image.image.known) != 0 || !bytes.Equal(proofReadLog(t, dir), before) {
			t.Fatal("actual guard failure published new QC map/image or wrote")
		}
		if err := os.Chmod(dir, 0700); err != nil {
			t.Fatal(err)
		}
		_, err = j.Snapshot()
		requireError(t, err, "POISONED")
	})
}

func proofTerminalHistory(t *testing.T, c proofCorpus) proofHistoryCase {
	t.Helper()
	for _, h := range c.Histories {
		if !h.ExpectedState.Halted || h.ExpectedState.ConflictAHex == "" || h.ExpectedState.ConflictBHex == "" {
			continue
		}
		firstRaw := parseHex(t, h.ExpectedState.ConflictAHex, -1)
		if len(firstRaw) < certwire.HeaderBytes+contextwire.PrepareBytes {
			t.Fatal("terminal conflict fixture lacks complete original Prepare")
		}
		first, err := contextwire.DecodePrepare(firstRaw[certwire.HeaderBytes : certwire.HeaderBytes+contextwire.PrepareBytes])
		if err != nil {
			t.Fatal(err)
		}
		if first.View < u64(t, h.ExpectedState.ObservedView) {
			return h
		}
	}
	t.Fatal("missing independent full highest-QC and older-conflict terminal history")
	return proofHistoryCase{}
}
func TestProofJournalKillHelper(t *testing.T) {
	if os.Getenv("CONSENSUS_PROOF_JOURNAL_CHILD") != "1" {
		t.Skip("subprocess-only full-image helper; not an acceptance pass")
	}
	c := proofLoadCorpus(t)
	h := proofTerminalHistory(t, c)
	base := proofFindBootstrap(t, c, h.BootstrapID)
	j, err := OpenProofJournal(os.Getenv("CONSENSUS_PROOF_JOURNAL_CHILD_DIR"), "proof.log", base.Bootstrap.value(t), DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	var receipt ProofReceipt
	for _, step := range h.Steps {
		receipt, err = proofObserve(j, step.Operation, parseHex(t, step.ValueHex, -1))
		if err != nil {
			t.Fatal(err)
		}
	}
	view, err := receipt.View()
	if err != nil {
		t.Fatal(err)
	}
	if err := json.NewEncoder(os.Stdout).Encode(proofEntryView(view)); err != nil {
		t.Fatal(err)
	}
	for {
		time.Sleep(time.Hour)
	}
}
func TestProofJournalDurableFullImageSIGKILL(t *testing.T) {
	c := proofLoadCorpus(t)
	h := proofTerminalHistory(t, c)
	base := proofFindBootstrap(t, c, h.BootstrapID)
	dir := ownedPrivateDir(t)
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(executable, "-test.run=^TestProofJournalKillHelper$")
	cmd.Env = append(os.Environ(), "CONSENSUS_PROOF_JOURNAL_CHILD=1", "CONSENSUS_PROOF_JOURNAL_CHILD_DIR="+dir)
	pipe, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if cmd.ProcessState == nil {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
		}
	}()
	type childLine struct {
		wire []byte
		err  error
	}
	lines := make(chan childLine, 1)
	go func() {
		scanner := bufio.NewScanner(pipe)
		scanner.Buffer(make([]byte, 4096), 2*1024*1024)
		if !scanner.Scan() {
			lines <- childLine{err: scanner.Err()}
			return
		}
		lines <- childLine{wire: append([]byte(nil), scanner.Bytes()...)}
	}()
	var line childLine
	select {
	case line = <-lines:
		if len(line.wire) == 0 {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
			t.Fatalf("child full-image bootstrap/preACK failed %v %s", line.err, stderr.String())
		}
	case <-time.After(20 * time.Second):
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		t.Fatalf("child full-image ACK deadline exceeded %s", stderr.String())
	}
	var ack proofEntryWire
	if err := json.Unmarshal(line.wire, &ack); err != nil {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		t.Fatalf("child bootstrap/preACK failure: no valid full-image ACK/recovery SIGKILL; output=%q decode=%v stderr=%s", line.wire, err, stderr.String())
	}
	if !reflect.DeepEqual(ack, h.Steps[len(h.Steps)-1].Receipt) {
		t.Fatal("child did not produce exact full-image durable ACK")
	}
	if err := cmd.Process.Signal(syscall.SIGKILL); err != nil {
		t.Fatal(err)
	}
	err = cmd.Wait()
	var exit *exec.ExitError
	if !errors.As(err, &exit) {
		t.Fatal("child not killed")
	}
	status, ok := exit.Sys().(syscall.WaitStatus)
	if !ok || !status.Signaled() || status.Signal() != syscall.SIGKILL {
		t.Fatal("child no actualSIGKILL")
	}
	j, err := OpenProofJournal(dir, "proof.log", base.Bootstrap.value(t), DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	defer j.Close()
	if !reflect.DeepEqual(proofImageView(proofSnapshot(t, j)), h.ExpectedState) || hex.EncodeToString(proofReadLog(t, dir)) != h.LogHex {
		t.Fatal("postkill whole TC/QC/olderConflict/floor/digest/file differs")
	}
	records, err := j.ReplayRecords()
	if err != nil || len(records) != len(h.Steps) {
		t.Fatal("postkill whole record count")
	}
	for i, r := range records {
		if !reflect.DeepEqual(proofEntryView(ProofEntryView(r)), h.Steps[i].Replay) {
			t.Fatal("postkill complete replay fields")
		}
	}
	_, err = j.ObserveQC1(nil)
	requireError(t, err, "HALTED")
	t.Logf("actual child pid%d full image ACK→SIGKILL→full crypto replay; no physical-power-loss/finality claim", cmd.Process.Pid)
}
