//go:build linux && !android

package timeoutjournal

import (
	"bufio"
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strconv"
	"sync"
	"syscall"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

type contextWire struct {
	NetworkID   string `json:"networkID"`
	ChainIDLE   string `json:"chainIDLE"`
	GenesisHash string `json:"genesisHash"`
	Height      string `json:"height"`
	RulesDigest string `json:"rulesDigest"`
	SetDigest   string `json:"setDigest"`
	ParentHash  string `json:"parentHash"`
}
type memberWire struct {
	IDHex        string `json:"idHex"`
	KeyIDHex     string `json:"keyIDHex"`
	Weight       string `json:"weight"`
	PublicKeyHex string `json:"publicKeyHex"`
	PoPHex       string `json:"popHex"`
}
type bootstrapWire struct {
	NamespaceHex string       `json:"namespaceHex"`
	Context      contextWire  `json:"context"`
	Members      []memberWire `json:"members"`
}
type stateWire struct {
	Context              contextWire `json:"context"`
	NamespaceHex         string      `json:"namespaceHex"`
	JournalIDHex         string      `json:"journalIDHex"`
	MemberCount          string      `json:"memberCount"`
	TotalWeight          string      `json:"totalWeight"`
	ViewFloor            string      `json:"viewFloor"`
	Sequence             string      `json:"sequence"`
	RecordDigestHex      string      `json:"recordDigestHex"`
	LatestTCHex          string      `json:"latestTCHex"`
	Meaning              string      `json:"meaning"`
	Trust                string      `json:"trust"`
	LocalDurable         bool        `json:"localDurable"`
	CryptographicMatch   bool        `json:"cryptographicMatch"`
	HistoryAuthenticated bool        `json:"historyAuthenticated"`
	SigningAuthorized    bool        `json:"signingAuthorized"`
	Finalized            bool        `json:"finalized"`
	FundsAuthorized      bool        `json:"fundsAuthorized"`
}
type entryWire struct {
	Context              contextWire `json:"context"`
	NamespaceHex         string      `json:"namespaceHex"`
	JournalIDHex         string      `json:"journalIDHex"`
	TargetView           string      `json:"targetView"`
	Sequence             string      `json:"sequence"`
	RecordDigestHex      string      `json:"recordDigestHex"`
	TCHex                string      `json:"tcHex"`
	ExitBytesHex         string      `json:"exitBytesHex"`
	ExitIDHex            string      `json:"exitIDHex"`
	TotalWeight          string      `json:"totalWeight"`
	SelectedWeight       string      `json:"selectedWeight"`
	SignerCount          string      `json:"signerCount"`
	Meaning              string      `json:"meaning"`
	Trust                string      `json:"trust"`
	LocalDurable         bool        `json:"localDurable"`
	CryptographicMatch   bool        `json:"cryptographicMatch"`
	HistoryAuthenticated bool        `json:"historyAuthenticated"`
	SigningAuthorized    bool        `json:"signingAuthorized"`
	Finalized            bool        `json:"finalized"`
	FundsAuthorized      bool        `json:"fundsAuthorized"`
}
type bootstrapCase struct {
	ID        string        `json:"id"`
	Bootstrap bootstrapWire `json:"bootstrap"`
	Expected  struct {
		OK           bool      `json:"ok"`
		ErrorCode    *string   `json:"errorCode"`
		CanonicalHex string    `json:"canonicalHex"`
		JournalIDHex string    `json:"journalIDHex"`
		HeaderHex    string    `json:"headerHex"`
		State        stateWire `json:"state"`
	} `json:"expected"`
}
type stepCase struct {
	ID         string    `json:"id"`
	TCHex      string    `json:"tcHex"`
	PayloadHex string    `json:"payloadHex"`
	FrameHex   string    `json:"frameHex"`
	Receipt    entryWire `json:"receipt"`
	Replay     entryWire `json:"replay"`
	State      stateWire `json:"state"`
}
type historyCase struct {
	ID            string     `json:"id"`
	BootstrapID   string     `json:"bootstrapID"`
	Steps         []stepCase `json:"steps"`
	LogHex        string     `json:"logHex"`
	ExpectedState stateWire  `json:"expectedState"`
}
type limitsWire struct {
	MaxPayloadBytes string `json:"maxPayloadBytes"`
	MaxRecords      string `json:"maxRecords"`
	MaxLogBytes     string `json:"maxLogBytes"`
}
type appendCase struct {
	ID           string      `json:"id"`
	BootstrapID  string      `json:"bootstrapID"`
	InitialTCHex []string    `json:"initialTCHex"`
	TCHex        string      `json:"tcHex"`
	Limits       *limitsWire `json:"limits"`
	Expected     struct {
		OK        bool            `json:"ok"`
		ErrorCode string          `json:"errorCode"`
		Receipt   json.RawMessage `json:"receipt"`
		State     stateWire       `json:"state"`
		LogHex    string          `json:"logHex"`
	} `json:"expected"`
}
type replayCase struct {
	ID          string `json:"id"`
	BootstrapID string `json:"bootstrapID"`
	LogHex      string `json:"logHex"`
	Expected    struct {
		OK        bool            `json:"ok"`
		ErrorCode string          `json:"errorCode"`
		State     json.RawMessage `json:"state"`
	} `json:"expected"`
}
type corpus struct {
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
	} `json:"scope"`
	Bootstraps  []bootstrapCase `json:"bootstraps"`
	Histories   []historyCase   `json:"histories"`
	AppendCases []appendCase    `json:"appendCases"`
	ReplayCases []replayCase    `json:"replayCases"`
}

func requireKeys(t *testing.T, raw json.RawMessage, names ...string) map[string]json.RawMessage {
	t.Helper()
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		t.Fatalf("fixture object: %v", err)
	}
	if len(fields) != len(names) {
		t.Fatalf("fixture key count %d want %d", len(fields), len(names))
	}
	for _, name := range names {
		v, ok := fields[name]
		if !ok {
			t.Fatalf("missing fixture key %s", name)
		}
		if bytes.Equal(bytes.TrimSpace(v), []byte("null")) && name != "errorCode" && name != "receipt" && name != "state" && name != "limits" {
			t.Fatalf("null fixture key %s", name)
		}
	}
	return fields
}
func contextKeys(t *testing.T, raw json.RawMessage) {
	requireKeys(t, raw, "networkID", "chainIDLE", "genesisHash", "height", "rulesDigest", "setDigest", "parentHash")
}
func stateKeys(t *testing.T, raw json.RawMessage) {
	f := requireKeys(t, raw, "context", "namespaceHex", "journalIDHex", "memberCount", "totalWeight", "viewFloor", "sequence", "recordDigestHex", "latestTCHex", "meaning", "trust", "localDurable", "cryptographicMatch", "historyAuthenticated", "signingAuthorized", "finalized", "fundsAuthorized")
	contextKeys(t, f["context"])
}
func entryKeys(t *testing.T, raw json.RawMessage) {
	f := requireKeys(t, raw, "context", "namespaceHex", "journalIDHex", "targetView", "sequence", "recordDigestHex", "tcHex", "exitBytesHex", "exitIDHex", "totalWeight", "selectedWeight", "signerCount", "meaning", "trust", "localDurable", "cryptographicMatch", "historyAuthenticated", "signingAuthorized", "finalized", "fundsAuthorized")
	contextKeys(t, f["context"])
}
func rawArray(t *testing.T, raw json.RawMessage) []json.RawMessage {
	t.Helper()
	var rows []json.RawMessage
	if err := json.Unmarshal(raw, &rows); err != nil {
		t.Fatal(err)
	}
	return rows
}
func loadCorpus(t *testing.T) corpus {
	t.Helper()
	path := os.Getenv("TIMEOUT_JOURNAL_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "vectors", "consensus", "timeout-journal-v0.1.json")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	root := requireKeys(t, raw, "format", "version", "generatedAtUtc", "sourceInputs", "scope", "bootstraps", "histories", "appendCases", "replayCases")
	requireKeys(t, root["scope"], "candidateOnly", "authority", "publicTestScalarsOnly", "historyAuthenticated", "signingAuthorized", "finalityVerified", "fundsAuthorized", "localExitIntentImplemented", "wholeConsensusImplemented")
	for _, row := range rawArray(t, root["sourceInputs"]) {
		requireKeys(t, row, "path", "bytes", "sha256")
	}
	for _, row := range rawArray(t, root["bootstraps"]) {
		f := requireKeys(t, row, "id", "bootstrap", "expected")
		b := requireKeys(t, f["bootstrap"], "namespaceHex", "context", "members")
		contextKeys(t, b["context"])
		for _, m := range rawArray(t, b["members"]) {
			requireKeys(t, m, "idHex", "keyIDHex", "weight", "publicKeyHex", "popHex")
		}
		e := requireKeys(t, f["expected"], "ok", "errorCode", "canonicalHex", "journalIDHex", "headerHex", "state")
		stateKeys(t, e["state"])
	}
	for _, row := range rawArray(t, root["histories"]) {
		f := requireKeys(t, row, "id", "bootstrapID", "steps", "logHex", "expectedState")
		stateKeys(t, f["expectedState"])
		for _, step := range rawArray(t, f["steps"]) {
			s := requireKeys(t, step, "id", "tcHex", "payloadHex", "frameHex", "receipt", "replay", "state")
			entryKeys(t, s["receipt"])
			entryKeys(t, s["replay"])
			stateKeys(t, s["state"])
		}
	}
	for _, row := range rawArray(t, root["appendCases"]) {
		f := requireKeys(t, row, "id", "bootstrapID", "initialTCHex", "tcHex", "limits", "expected")
		if !bytes.Equal(bytes.TrimSpace(f["limits"]), []byte("null")) {
			requireKeys(t, f["limits"], "maxPayloadBytes", "maxRecords", "maxLogBytes")
		}
		e := requireKeys(t, f["expected"], "ok", "errorCode", "receipt", "state", "logHex")
		stateKeys(t, e["state"])
	}
	for _, row := range rawArray(t, root["replayCases"]) {
		f := requireKeys(t, row, "id", "bootstrapID", "logHex", "expected")
		requireKeys(t, f["expected"], "ok", "errorCode", "state")
	}
	var c corpus
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&c); err != nil {
		t.Fatal(err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		t.Fatal("trailing corpus")
	}
	if c.Format != "superfast.f1-f7.timeout-journal-vectors.v1" || c.Version != Version || len(c.Bootstraps)+len(c.Histories)+len(c.AppendCases)+len(c.ReplayCases) != 32 {
		t.Fatal("fixed corpus format/count")
	}
	stamp, err := time.Parse(time.RFC3339Nano, c.GeneratedAtUTC)
	if err != nil {
		t.Fatal(err)
	}
	_, offset := stamp.Zone()
	if offset != 0 {
		t.Fatal("UTC generation metadata")
	}
	s := c.Scope
	if !s.CandidateOnly || !s.PublicTestScalarsOnly || s.Authority != "none" || s.HistoryAuthenticated || s.SigningAuthorized || s.FinalityVerified || s.FundsAuthorized || s.LocalExitIntentImplemented || s.WholeConsensusImplemented {
		t.Fatal("corpus elevates authority")
	}
	seen := make(map[string]bool)
	for _, source := range c.SourceInputs {
		if source.Path == "" || source.Bytes == 0 {
			t.Fatal("source metadata")
		}
		parseHex(t, source.SHA256, 32)
	}
	for _, b := range c.Bootstraps {
		if b.ID == "" || seen[b.ID] || !b.Expected.OK || b.Expected.ErrorCode != nil {
			t.Fatal("bootstrap fact polarity/id")
		}
		seen[b.ID] = true
		b.Bootstrap.value(t)
		parseHex(t, b.Expected.CanonicalHex, -1)
		parseHex(t, b.Expected.JournalIDHex, 32)
		parseHex(t, b.Expected.HeaderHex, durablelog.HeaderSize)
		validateState(t, b.Expected.State)
	}
	for _, h := range c.Histories {
		if h.ID == "" || seen[h.ID] || len(h.Steps) == 0 {
			t.Fatal("history id/count")
		}
		seen[h.ID] = true
		parseHex(t, h.LogHex, -1)
		validateState(t, h.ExpectedState)
		for _, step := range h.Steps {
			parseHex(t, step.TCHex, -1)
			parseHex(t, step.PayloadHex, -1)
			parseHex(t, step.FrameHex, -1)
			validateEntry(t, step.Receipt)
			validateEntry(t, step.Replay)
			validateState(t, step.State)
		}
	}
	for _, a := range c.AppendCases {
		if a.ID == "" || seen[a.ID] || a.Expected.OK || a.Expected.ErrorCode == "" || !bytes.Equal(bytes.TrimSpace(a.Expected.Receipt), []byte("null")) {
			t.Fatal("append polarity/id")
		}
		seen[a.ID] = true
		parseHex(t, a.TCHex, -1)
		parseHex(t, a.Expected.LogHex, -1)
		validateState(t, a.Expected.State)
	}
	for _, r := range c.ReplayCases {
		if r.ID == "" || seen[r.ID] || r.Expected.OK || r.Expected.ErrorCode == "" || !bytes.Equal(bytes.TrimSpace(r.Expected.State), []byte("null")) {
			t.Fatal("replay polarity/id")
		}
		seen[r.ID] = true
		parseHex(t, r.LogHex, -1)
	}
	return c
}
func parseHex(t *testing.T, s string, width int) []byte {
	t.Helper()
	b, err := hex.DecodeString(s)
	if err != nil || hex.EncodeToString(b) != s || width >= 0 && len(b) != width {
		t.Fatal("fixture canonical hex/width")
	}
	return b
}
func fixed32(t *testing.T, s string) (v [32]byte) { copy(v[:], parseHex(t, s, 32)); return }
func u64(t *testing.T, s string) uint64 {
	t.Helper()
	v, err := strconv.ParseUint(s, 10, 64)
	if err != nil || strconv.FormatUint(v, 10) != s {
		t.Fatal("fixture canonical u64")
	}
	return v
}
func exactWeight(t *testing.T, s string) *big.Int {
	t.Helper()
	v, ok := new(big.Int).SetString(s, 10)
	if !ok || v.Sign() <= 0 || v.String() != s {
		t.Fatal("fixture canonical positive weight")
	}
	return v
}
func (c contextWire) value(t *testing.T) contextwire.Context {
	return contextwire.Context{NetworkID: fixed32(t, c.NetworkID), ChainIDLE: fixed32(t, c.ChainIDLE), GenesisHash: fixed32(t, c.GenesisHash), Height: u64(t, c.Height), RulesDigest: fixed32(t, c.RulesDigest), SetDigest: fixed32(t, c.SetDigest), ParentHash: fixed32(t, c.ParentHash)}
}
func (b bootstrapWire) value(t *testing.T) Bootstrap {
	v := Bootstrap{Namespace: fixed32(t, b.NamespaceHex), Context: b.Context.value(t), Members: make([]Member, len(b.Members))}
	for i, m := range b.Members {
		v.Members[i] = Member{ID: quorumbitmap.ID(fixed32(t, m.IDHex)), KeyID: quorumbitmap.ID(fixed32(t, m.KeyIDHex)), Weight: exactWeight(t, m.Weight)}
		copy(v.Members[i].PublicKey[:], parseHex(t, m.PublicKeyHex, 48))
		copy(v.Members[i].PoP[:], parseHex(t, m.PoPHex, 96))
	}
	return v
}
func (l *limitsWire) value(t *testing.T) durablelog.Limits {
	if l == nil {
		return DefaultLimits()
	}
	payload := u64(t, l.MaxPayloadBytes)
	if payload > 1<<32-1 {
		t.Fatal("fixture payload width")
	}
	return durablelog.Limits{MaxPayloadBytes: uint32(payload), MaxRecords: u64(t, l.MaxRecords), MaxLogBytes: u64(t, l.MaxLogBytes)}
}
func contextView(c contextwire.Context) contextWire {
	return contextWire{hex.EncodeToString(c.NetworkID[:]), hex.EncodeToString(c.ChainIDLE[:]), hex.EncodeToString(c.GenesisHash[:]), strconv.FormatUint(c.Height, 10), hex.EncodeToString(c.RulesDigest[:]), hex.EncodeToString(c.SetDigest[:]), hex.EncodeToString(c.ParentHash[:])}
}
func stateView(s StateView) stateWire {
	return stateWire{Context: contextView(s.Context), NamespaceHex: hex.EncodeToString(s.Namespace[:]), JournalIDHex: hex.EncodeToString(s.JournalID[:]), MemberCount: strconv.FormatUint(s.MemberCount, 10), TotalWeight: s.TotalWeight, ViewFloor: strconv.FormatUint(s.ViewFloor, 10), Sequence: strconv.FormatUint(s.Sequence, 10), RecordDigestHex: hex.EncodeToString(s.RecordDigest[:]), LatestTCHex: hex.EncodeToString(s.LatestTC), Meaning: s.Meaning, Trust: s.Trust, LocalDurable: s.LocalDurable, CryptographicMatch: s.CryptographicMatch, HistoryAuthenticated: s.HistoryAuthenticated, SigningAuthorized: s.SigningAuthorized, Finalized: s.Finalized, FundsAuthorized: s.FundsAuthorized}
}
func entryView(e EntryView) entryWire {
	return entryWire{Context: contextView(e.Context), NamespaceHex: hex.EncodeToString(e.Namespace[:]), JournalIDHex: hex.EncodeToString(e.JournalID[:]), TargetView: strconv.FormatUint(e.TargetView, 10), Sequence: strconv.FormatUint(e.Sequence, 10), RecordDigestHex: hex.EncodeToString(e.RecordDigest[:]), TCHex: hex.EncodeToString(e.TC), ExitBytesHex: hex.EncodeToString(e.ExitBytes), ExitIDHex: hex.EncodeToString(e.ExitID[:]), TotalWeight: e.TotalWeight, SelectedWeight: e.SelectedWeight, SignerCount: strconv.FormatUint(e.SignerCount, 10), Meaning: e.Meaning, Trust: e.Trust, LocalDurable: e.LocalDurable, CryptographicMatch: e.CryptographicMatch, HistoryAuthenticated: e.HistoryAuthenticated, SigningAuthorized: e.SigningAuthorized, Finalized: e.Finalized, FundsAuthorized: e.FundsAuthorized}
}
func validateState(t *testing.T, s stateWire) {
	s.Context.value(t)
	parseHex(t, s.NamespaceHex, 32)
	parseHex(t, s.JournalIDHex, 32)
	parseHex(t, s.RecordDigestHex, 32)
	parseHex(t, s.LatestTCHex, -1)
	u64(t, s.MemberCount)
	u64(t, s.ViewFloor)
	sequence := u64(t, s.Sequence)
	exactWeight(t, s.TotalWeight)
	if s.Meaning != "development_timeout_state" || s.Trust != givenTrust || !s.LocalDurable || s.CryptographicMatch != (sequence > 0) || s.HistoryAuthenticated || s.SigningAuthorized || s.Finalized || s.FundsAuthorized {
		t.Fatal("fixture state authority")
	}
}
func validateEntry(t *testing.T, e entryWire) {
	e.Context.value(t)
	parseHex(t, e.NamespaceHex, 32)
	parseHex(t, e.JournalIDHex, 32)
	parseHex(t, e.RecordDigestHex, 32)
	parseHex(t, e.TCHex, -1)
	parseHex(t, e.ExitBytesHex, contextwire.ExitBytes)
	parseHex(t, e.ExitIDHex, 32)
	u64(t, e.TargetView)
	u64(t, e.Sequence)
	u64(t, e.SignerCount)
	exactWeight(t, e.TotalWeight)
	exactWeight(t, e.SelectedWeight)
	if (e.Meaning != "development_timeout_append_receipt" && e.Meaning != "development_timeout_replay_view") || e.Trust != givenTrust || !e.LocalDurable || !e.CryptographicMatch || e.HistoryAuthenticated || e.SigningAuthorized || e.Finalized || e.FundsAuthorized {
		t.Fatal("fixture entry authority")
	}
}
func requireError(t *testing.T, err error, code string) {
	t.Helper()
	e, ok := err.(*Error)
	if !ok || e.Code != code || e.Error() != "timeoutjournal: "+code {
		t.Fatalf("error got %v want %s", err, code)
	}
}
func findBootstrap(t *testing.T, c corpus, id string) bootstrapCase {
	t.Helper()
	for _, b := range c.Bootstraps {
		if b.ID == id {
			return b
		}
	}
	t.Fatal("unknown bootstrap ref")
	return bootstrapCase{}
}
func ownedPrivateDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	before, err := os.Lstat(dir)
	if err != nil {
		t.Fatal(err)
	}
	initial, ok := before.Sys().(*syscall.Stat_t)
	if !ok {
		t.Fatal("fixture directory has no Linux owner metadata")
	}
	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	info, err := os.Lstat(dir)
	if err != nil {
		t.Fatal(err)
	}
	prepared, ok := info.Sys().(*syscall.Stat_t)
	if !ok || prepared.Mode&syscall.S_IFMT != syscall.S_IFDIR || prepared.Mode&07777 != 0700 || prepared.Uid != uint32(os.Geteuid()) {
		t.Fatal("fixture directory failed actual private-mode/owner checks")
	}
	t.Logf("this execution fixture pre-chmod mode=%04o uid=%d; prepared actual mode=%04o uid=%d euid=%d", initial.Mode&07777, initial.Uid, prepared.Mode&07777, prepared.Uid, os.Geteuid())
	return dir
}
func readLog(t *testing.T, dir string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, "timeout.log"))
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func snapshot(t *testing.T, j *Journal) StateView {
	t.Helper()
	s, err := j.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestIndependentTimeoutBootstrapFacts(t *testing.T) {
	c := loadCorpus(t)
	for _, b := range c.Bootstraps {
		t.Run(b.ID, func(t *testing.T) {
			given := b.Bootstrap.value(t)
			dir := ownedPrivateDir(t)
			j, err := Open(dir, "timeout.log", given, DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			defer j.Close()
			if !reflect.DeepEqual(stateView(snapshot(t, j)), b.Expected.State) {
				t.Fatal("complete bootstrap state differs")
			}
			wire, id, err := canonicalBootstrap(j.core.namespace, j.core.context, j.core.members)
			if err != nil || hex.EncodeToString(wire) != b.Expected.CanonicalHex || hex.EncodeToString(id[:]) != b.Expected.JournalIDHex {
				t.Fatal("independent canonical bootstrap differs")
			}
			if !bytes.Equal(readLog(t, dir), parseHex(t, b.Expected.HeaderHex, -1)) {
				t.Fatal("actual header differs")
			}
		})
	}
	t.Logf("%d new bootstrap/domain facts", len(c.Bootstraps))
}

func TestIndependentTimeoutHistoryFacts(t *testing.T) {
	c := loadCorpus(t)
	for _, h := range c.Histories {
		t.Run(h.ID, func(t *testing.T) {
			b := findBootstrap(t, c, h.BootstrapID)
			given := b.Bootstrap.value(t)
			dir := ownedPrivateDir(t)
			j, err := Open(dir, "timeout.log", given, DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = j.Close() }()
			expectedLog := parseHex(t, b.Expected.HeaderHex, -1)
			for _, step := range h.Steps {
				raw := parseHex(t, step.TCHex, -1)
				before := append([]byte(nil), raw...)
				receipt, err := j.AdvanceWithTC(raw)
				if err != nil {
					t.Fatal(err)
				}
				view, err := receipt.View()
				if err != nil || !reflect.DeepEqual(entryView(view), step.Receipt) {
					t.Fatal("full live receipt differs")
				}
				if !bytes.Equal(raw, before) {
					t.Fatal("TC input changed")
				}
				if !bytes.Equal(makeFrame(view.TargetView, before), parseHex(t, step.PayloadHex, -1)) {
					t.Fatal("full payload differs")
				}
				expectedLog = append(expectedLog, parseHex(t, step.FrameHex, -1)...)
				if !bytes.Equal(readLog(t, dir), expectedLog) {
					t.Fatal("actual complete frame/file differs")
				}
				if !reflect.DeepEqual(stateView(snapshot(t, j)), step.State) {
					t.Fatal("full state differs")
				}
				records, err := j.ReplayRecords()
				if err != nil || len(records) != int(view.Sequence) || !reflect.DeepEqual(entryView(EntryView(records[len(records)-1])), step.Replay) {
					t.Fatal("replay view differs from live")
				}
			}
			if hex.EncodeToString(readLog(t, dir)) != h.LogHex {
				t.Fatal("independent final file differs")
			}
			if err := j.Close(); err != nil {
				t.Fatal(err)
			}
			reopened, err := Open(dir, "timeout.log", given, DefaultLimits())
			if err != nil {
				t.Fatal(err)
			}
			defer reopened.Close()
			if !reflect.DeepEqual(stateView(snapshot(t, reopened)), h.ExpectedState) {
				t.Fatal("complete reopened floor/digest/latest TC differs")
			}
			records, err := reopened.ReplayRecords()
			if err != nil || len(records) != len(h.Steps) {
				t.Fatal("reopened record count")
			}
			for i, r := range records {
				if !reflect.DeepEqual(entryView(EntryView(r)), h.Steps[i].Replay) {
					t.Fatal("full reopened record differs")
				}
			}
		})
	}
	t.Log("new exact TC1/TC2/MaxUint64 history, crypto replay and actual file facts")
}

func TestIndependentTimeoutRefusalsNoWrite(t *testing.T) {
	c := loadCorpus(t)
	for _, a := range c.AppendCases {
		t.Run(a.ID, func(t *testing.T) {
			b := findBootstrap(t, c, a.BootstrapID)
			dir := ownedPrivateDir(t)
			j, err := Open(dir, "timeout.log", b.Bootstrap.value(t), a.Limits.value(t))
			if err != nil {
				t.Fatal(err)
			}
			defer j.Close()
			for _, raw := range a.InitialTCHex {
				if _, err := j.AdvanceWithTC(parseHex(t, raw, -1)); err != nil {
					t.Fatal(err)
				}
			}
			before := readLog(t, dir)
			beforeState := snapshot(t, j)
			receipt, err := j.AdvanceWithTC(parseHex(t, a.TCHex, -1))
			requireError(t, err, a.Expected.ErrorCode)
			if receipt != (Receipt{}) {
				t.Fatal("failed entry supplied a receipt")
			}
			if !reflect.DeepEqual(snapshot(t, j), beforeState) || !reflect.DeepEqual(stateView(snapshot(t, j)), a.Expected.State) {
				t.Fatal("failed entry altered full state")
			}
			after := readLog(t, dir)
			if !bytes.Equal(before, after) || hex.EncodeToString(after) != a.Expected.LogHex {
				t.Fatal("failed entry wrote file")
			}
		})
	}
	t.Logf("%d fixed new append refusals, each zero receipt/no state/no file change", len(c.AppendCases))
}

func TestIndependentTimeoutBadReplayPreservesFile(t *testing.T) {
	c := loadCorpus(t)
	for _, r := range c.ReplayCases {
		t.Run(r.ID, func(t *testing.T) {
			b := findBootstrap(t, c, r.BootstrapID)
			dir := ownedPrivateDir(t)
			wire := parseHex(t, r.LogHex, -1)
			if err := os.WriteFile(filepath.Join(dir, "timeout.log"), wire, 0600); err != nil {
				t.Fatal(err)
			}
			j, err := Open(dir, "timeout.log", b.Bootstrap.value(t), DefaultLimits())
			requireError(t, err, r.Expected.ErrorCode)
			if j != nil {
				t.Fatal("bad replay exposed a prefix Journal")
			}
			if !bytes.Equal(readLog(t, dir), wire) {
				t.Fatal("bad replay repaired/truncated file")
			}
		})
	}
	t.Logf("%d new complete-file replay refusals", len(c.ReplayCases))
}

func TestTimeoutBootstrapRejectsAliasesAndBadPoP(t *testing.T) {
	c := loadCorpus(t)
	base := findBootstrap(t, c, "base")
	cases := []struct {
		name, code string
		mutate     func(*Bootstrap)
	}{
		{"namespace", "NAMESPACE", func(b *Bootstrap) { b.Namespace = [32]byte{} }},
		{"empty-members", "MEMBERS", func(b *Bootstrap) { b.Members = nil }},
		{"member-cap", "MEMBERS", func(b *Bootstrap) { b.Members = make([]Member, MaxMembers+1) }},
		{"nil-weight", "WEIGHT", func(b *Bootstrap) { b.Members[0].Weight = nil }},
		{"zero-weight", "WEIGHT", func(b *Bootstrap) { b.Members[0].Weight.SetInt64(0) }},
		{"wide-weight", "WEIGHT", func(b *Bootstrap) { b.Members[0].Weight.Lsh(big.NewInt(1), 256) }},
		{"duplicate-id", "DUPLICATE_ID", func(b *Bootstrap) { b.Members[1].ID = b.Members[0].ID }},
		{"duplicate-key-id", "DUPLICATE_KEY_ID", func(b *Bootstrap) { b.Members[1].KeyID = b.Members[0].KeyID }},
		{"duplicate-pk-new-key-id", "DUPLICATE_PUBLIC_KEY", func(b *Bootstrap) { b.Members[1].PublicKey = b.Members[0].PublicKey }},
		{"bad-pk", "POP_PUBLIC_KEY", func(b *Bootstrap) { b.Members[0].PublicKey = [48]byte{} }},
		{"bad-pop", "POP_PROOF", func(b *Bootstrap) { b.Members[0].PoP = [96]byte{} }},
		{"unselected-member-bad-pop", "POP_PROOF", func(b *Bootstrap) { b.Members[len(b.Members)-1].PoP = [96]byte{} }},
	}
	for _, item := range cases {
		t.Run(item.name, func(t *testing.T) {
			given := base.Bootstrap.value(t)
			item.mutate(&given)
			dir := ownedPrivateDir(t)
			j, err := Open(dir, "timeout.log", given, DefaultLimits())
			requireError(t, err, item.code)
			if j != nil {
				t.Fatal("invalid bootstrap journal")
			}
			if _, err := os.Stat(filepath.Join(dir, "timeout.log")); !os.IsNotExist(err) {
				t.Fatal("bootstrap refusal performed file IO")
			}
		})
	}
	t.Run("replay-record-cap", func(t *testing.T) {
		l := DefaultLimits()
		l.MaxRecords = MaxRecords + 1
		dir := ownedPrivateDir(t)
		_, err := Open(dir, "timeout.log", base.Bootstrap.value(t), l)
		requireError(t, err, "LOCAL_LIMIT")
		if _, err := os.Stat(filepath.Join(dir, "timeout.log")); !os.IsNotExist(err) {
			t.Fatal("local cap performed IO")
		}
	})
}

func TestTimeoutDetachedViewsSharedCloseAndConcurrentNoAdvance(t *testing.T) {
	c := loadCorpus(t)
	h := c.Histories[0]
	base := findBootstrap(t, c, h.BootstrapID)
	given := base.Bootstrap.value(t)
	dir := ownedPrivateDir(t)
	j, err := Open(dir, "timeout.log", given, DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	defer j.Close()
	copied := *j
	given.Members[0].Weight.SetInt64(1)
	given.Members[0].PublicKey[0] ^= 255
	given.Context.ChainIDLE[31] ^= 255
	given.Members = nil
	step := h.Steps[0]
	raw := parseHex(t, step.TCHex, -1)
	receipt, err := j.AdvanceWithTC(raw)
	if err != nil {
		t.Fatal(err)
	}
	for i := range raw {
		raw[i] ^= 255
	}
	view, err := receipt.View()
	if err != nil {
		t.Fatal(err)
	}
	view.TC[0] ^= 255
	view.ExitBytes[0] ^= 255
	view.Context.ChainIDLE[31] ^= 255
	view.ExitID[0] ^= 255
	view.SigningAuthorized = true
	fresh, _ := receipt.View()
	if !reflect.DeepEqual(entryView(fresh), step.Receipt) {
		t.Fatal("receipt alias")
	}
	state := snapshot(t, j)
	state.LatestTC[0] ^= 255
	state.Context.ParentHash[0] ^= 255
	if !reflect.DeepEqual(stateView(snapshot(t, j)), step.State) {
		t.Fatal("state alias")
	}
	records, err := j.ReplayRecords()
	if err != nil {
		t.Fatal(err)
	}
	records[0].TC[0] ^= 255
	records[0].ExitBytes[0] ^= 255
	again, _ := j.ReplayRecords()
	if !reflect.DeepEqual(entryView(EntryView(again[0])), step.Replay) {
		t.Fatal("replay alias")
	}
	second := h.Steps[1]
	shared := parseHex(t, second.TCHex, -1)
	results := make(chan error, 16)
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := copied.AdvanceWithTC(append([]byte(nil), shared...))
			results <- err
		}()
	}
	wg.Wait()
	close(results)
	success, refused := 0, 0
	for err := range results {
		if err == nil {
			success++
		} else {
			requireError(t, err, "NO_ADVANCE")
			refused++
		}
	}
	if success != 1 || refused != 15 || !reflect.DeepEqual(stateView(snapshot(t, j)), second.State) {
		t.Fatal("shared wrapper allowed duplicate publication")
	}
	if err := copied.Close(); err != nil {
		t.Fatal(err)
	}
	_, err = j.Snapshot()
	requireError(t, err, "CLOSED")
	_, err = j.ReplayRecords()
	requireError(t, err, "CLOSED")
	_, err = j.AdvanceWithTC(shared)
	requireError(t, err, "CLOSED")
	historical, _ := receipt.View()
	if !reflect.DeepEqual(entryView(historical), step.Receipt) {
		t.Fatal("close erased historical ACK")
	}
	if _, err := (Receipt{}).View(); err == nil {
		t.Fatal("zero receipt")
	}
	t.Log("16 ordinary concurrent copied-wrapper consumers: one actual append; not race-detector evidence")
}

type failingLog struct {
	err     error
	zeroAck bool
	closed  bool
}

func (f *failingLog) Append([]byte) (durablelog.Receipt, error) {
	if f.zeroAck {
		return durablelog.Receipt{}, nil
	}
	return durablelog.Receipt{}, f.err
}
func (f *failingLog) Records() ([]durablelog.Record, error) { return nil, nil }
func (f *failingLog) Close() error                          { f.closed = true; return nil }
func TestTimeoutUnknownAppendAndReceiptPoison(t *testing.T) {
	c := loadCorpus(t)
	base := findBootstrap(t, c, "base")
	tc := parseHex(t, c.Histories[0].Steps[0].TCHex, -1)
	cases := []struct {
		name, code   string
		err          error
		zero, poison bool
	}{{"exact-preio-limit", "LOG_LIMIT", durablelog.ErrLimits, false, false}, {"mixed-limit-io", "LOG_IO", errors.Join(durablelog.ErrLimits, durablelog.ErrIO), false, true}, {"unknown", "LOG_INTERNAL", errors.New("private injected error must never escape"), false, true}, {"invalid-ack", "APPEND_RECEIPT", nil, true, true}}
	for _, item := range cases {
		t.Run(item.name, func(t *testing.T) {
			fake := &failingLog{err: item.err, zeroAck: item.zero}
			j, err := openWithLog("not-used", "not-used", base.Bootstrap.value(t), DefaultLimits(), func(string, string, durablelog.Header, durablelog.Limits) (journalIO, error) { return fake, nil })
			if err != nil {
				t.Fatal(err)
			}
			before := j.core.state
			receipt, err := j.AdvanceWithTC(tc)
			requireError(t, err, item.code)
			if receipt != (Receipt{}) || j.core.state != before {
				t.Fatal("unacknowledged append published")
			}
			copied := *j
			if item.poison {
				_, err := copied.Snapshot()
				requireError(t, err, "POISONED")
				_, err = copied.ReplayRecords()
				requireError(t, err, "POISONED")
				_, err = copied.AdvanceWithTC(tc)
				requireError(t, err, "POISONED")
			} else {
				if snapshot(t, j).ViewFloor != 0 {
					t.Fatal("preIO limit changed floor")
				}
			}
			if err := copied.Close(); err != nil || !fake.closed {
				t.Fatal("poison did not close")
			}
		})
	}
	// Scripted private opener negative: the ACK really comes from durablelog,
	// with matching sequence and payload but a different bootstrap header.
	// This is receipt association evidence, not an observed I/O failure.
	t.Run("actual-foreign-header-receipt", func(t *testing.T) {
		dir := ownedPrivateDir(t)
		var foreign *durablelog.Log
		j, err := openWithLog(dir, "timeout.log", base.Bootstrap.value(t), DefaultLimits(), func(directory, name string, h durablelog.Header, l durablelog.Limits) (journalIO, error) {
			h.JournalID[0] ^= 1
			var err error
			foreign, err = durablelog.Open(directory, name, h, l)
			return foreign, err
		})
		if err != nil {
			t.Fatal(err)
		}
		defer j.Close()
		before := j.core.state
		copied := *j
		receipt, err := j.AdvanceWithTC(tc)
		requireError(t, err, "APPEND_RECEIPT")
		if receipt != (Receipt{}) || j.core.state != before {
			t.Fatal("foreign receipt published an entry")
		}
		records, err := foreign.Records()
		if err != nil || len(records) != 1 {
			t.Fatal("foreign test did not actually append")
		}
		frame := parseHex(t, c.Histories[0].Steps[0].PayloadHex, -1)
		if records[0].Sequence() != 1 || !bytes.Equal(records[0].Payload(), frame) || records[0].Digest() == fixed32(t, c.Histories[0].Steps[0].Receipt.RecordDigestHex) {
			t.Fatal("negative did not isolate the header/digest association")
		}
		_, err = copied.Snapshot()
		requireError(t, err, "POISONED")
		_, err = copied.ReplayRecords()
		requireError(t, err, "POISONED")
		_, err = copied.AdvanceWithTC(tc)
		requireError(t, err, "POISONED")
		t.Log("private scripted foreign-header real ACK: same sequence/payload, different digest, zero new receipt/publication")
	})
	// Actual filesystem guard failure, separate from private error injection.
	t.Run("actual-directory-guard", func(t *testing.T) {
		dir := ownedPrivateDir(t)
		j, err := Open(dir, "timeout.log", base.Bootstrap.value(t), DefaultLimits())
		if err != nil {
			t.Fatal(err)
		}
		defer j.Close()
		before := readLog(t, dir)
		if err := os.Chmod(dir, 0755); err != nil {
			t.Fatal(err)
		}
		defer os.Chmod(dir, 0700)
		_, err = j.AdvanceWithTC(tc)
		requireError(t, err, "LOG_PATH")
		if !bytes.Equal(readLog(t, dir), before) {
			t.Fatal("guard failure wrote TC")
		}
		if err := os.Chmod(dir, 0700); err != nil {
			t.Fatal(err)
		}
		_, err = j.Snapshot()
		requireError(t, err, "POISONED")
	})
}

func TestTimeoutJournalKillHelper(t *testing.T) {
	if os.Getenv("TIMEOUT_JOURNAL_CHILD") != "1" {
		t.Skip("subprocess-only helper; not an acceptance pass")
	}
	c := loadCorpus(t)
	h := c.Histories[0]
	base := findBootstrap(t, c, h.BootstrapID)
	j, err := Open(os.Getenv("TIMEOUT_JOURNAL_CHILD_DIR"), "timeout.log", base.Bootstrap.value(t), DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	receipt, err := j.AdvanceWithTC(parseHex(t, h.Steps[0].TCHex, -1))
	if err != nil {
		t.Fatal(err)
	}
	view, err := receipt.View()
	if err != nil {
		t.Fatal(err)
	}
	if err := json.NewEncoder(os.Stdout).Encode(entryView(view)); err != nil {
		t.Fatal(err)
	}
	for {
		time.Sleep(time.Hour)
	}
}
func TestTimeoutActualDurableACKSIGKILLReopen(t *testing.T) {
	c := loadCorpus(t)
	h := c.Histories[0]
	base := findBootstrap(t, c, h.BootstrapID)
	dir := ownedPrivateDir(t)
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(executable, "-test.run=^TestTimeoutJournalKillHelper$")
	cmd.Env = append(os.Environ(), "TIMEOUT_JOURNAL_CHILD=1", "TIMEOUT_JOURNAL_CHILD_DIR="+dir)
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
	scanner := bufio.NewScanner(pipe)
	scanner.Buffer(make([]byte, 4096), 2*1024*1024)
	type childLine struct {
		wire []byte
		err  error
	}
	lines := make(chan childLine, 1)
	go func() {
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
			t.Fatalf("child failed before ACK %v %s", line.err, stderr.String())
		}
	case <-time.After(20 * time.Second):
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		t.Fatalf("child ACK deadline exceeded %s", stderr.String())
	}
	var ack entryWire
	if err := json.Unmarshal(line.wire, &ack); err != nil {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		t.Fatalf("child bootstrap/pre-ACK failure: no valid ACK or recovery SIGKILL; output=%q decode=%v stderr=%s", line.wire, err, stderr.String())
	}
	if !reflect.DeepEqual(ack, h.Steps[0].Receipt) {
		t.Fatal("child actual ACK full fields differ")
	}
	if err := cmd.Process.Signal(syscall.SIGKILL); err != nil {
		t.Fatal(err)
	}
	err = cmd.Wait()
	var exit *exec.ExitError
	if !errors.As(err, &exit) {
		t.Fatal("child did not terminate by kill")
	}
	status, ok := exit.Sys().(syscall.WaitStatus)
	if !ok || !status.Signaled() || status.Signal() != syscall.SIGKILL {
		t.Fatal("child not actually SIGKILL")
	}
	j, err := Open(dir, "timeout.log", base.Bootstrap.value(t), DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	defer j.Close()
	if !reflect.DeepEqual(stateView(snapshot(t, j)), h.Steps[0].State) {
		t.Fatal("post-kill full floor/sequence/digest/latest TC differs")
	}
	records, err := j.ReplayRecords()
	if err != nil || len(records) != 1 || !reflect.DeepEqual(entryView(EntryView(records[0])), h.Steps[0].Replay) {
		t.Fatal("post-kill crypto replay differs")
	}
	want := append(parseHex(t, base.Expected.HeaderHex, -1), parseHex(t, h.Steps[0].FrameHex, -1)...)
	if !bytes.Equal(readLog(t, dir), want) {
		t.Fatal("post-kill complete actual file differs")
	}
	t.Logf("actual child pid %d durable ACK then SIGKILL: full TC/floor restored; no physical power-loss claim", cmd.Process.Pid)
}
