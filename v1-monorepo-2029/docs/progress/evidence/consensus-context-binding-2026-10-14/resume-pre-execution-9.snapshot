package contextbinding

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"superfast.local/node/internal/protocol/contextwire"
)

type fixtureContext struct {
	NetworkID   string `json:"networkID"`
	ChainIDLE   string `json:"chainIDLE"`
	GenesisHash string `json:"genesisHash"`
	Height      string `json:"height"`
	RulesDigest string `json:"rulesDigest"`
	SetDigest   string `json:"setDigest"`
	ParentHash  string `json:"parentHash"`
}
type fixtureCase struct {
	ID              string         `json:"id"`
	Operation       string         `json:"operation"`
	ExpectedContext fixtureContext `json:"expectedContext"`
	ValueHex        string         `json:"valueHex"`
	PrepareHex      string         `json:"prepareHex"`
	Expected        struct {
		OK         bool            `json:"ok"`
		ErrorCode  *string         `json:"errorCode"`
		Projection json.RawMessage `json:"projection"`
	} `json:"expected"`
}
type sourceBinding struct {
	Path   string `json:"path"`
	Bytes  uint64 `json:"bytes"`
	SHA256 string `json:"sha256"`
}
type fixtureCorpus struct {
	Format         string          `json:"format"`
	Version        string          `json:"version"`
	SourceInputs   []sourceBinding `json:"sourceInputs"`
	GeneratedAtUTC string          `json:"generatedAtUtc"`
	Scope          struct {
		CandidateOnly        bool   `json:"candidateOnly"`
		Authority            string `json:"authority"`
		ContextAuthenticated bool   `json:"contextAuthenticated"`
		MembershipVerified   bool   `json:"membershipVerified"`
		SignatureVerified    bool   `json:"signatureVerified"`
		QuorumVerified       bool   `json:"quorumVerified"`
		FinalityVerified     bool   `json:"finalityVerified"`
		FundsAuthorized      bool   `json:"fundsAuthorized"`
		VotingAuthorized     bool   `json:"votingAuthorized"`
	} `json:"scope"`
	Cases []fixtureCase `json:"cases"`
}

func required(t *testing.T, raw json.RawMessage, names ...string) map[string]json.RawMessage {
	t.Helper()
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		t.Fatalf("invalid fixture object: %v", err)
	}
	if len(fields) != len(names) {
		t.Fatalf("fixture object has %d keys, require %d", len(fields), len(names))
	}
	for _, name := range names {
		value, found := fields[name]
		if !found {
			t.Fatalf("missing fixture key %q", name)
		}
		if bytes.Equal(bytes.TrimSpace(value), []byte("null")) && name != "errorCode" && name != "projection" {
			t.Fatalf("null fixture key %q", name)
		}
	}
	return fields
}
func contextKeys(t *testing.T, raw json.RawMessage) {
	required(t, raw, "networkID", "chainIDLE", "genesisHash", "height", "rulesDigest", "setDigest", "parentHash")
}
func valueKeys(t *testing.T, operation string, raw json.RawMessage) {
	var fields map[string]json.RawMessage
	switch operation {
	case "prepare":
		fields = required(t, raw, "version", "context", "view", "blockHash")
	case "commit":
		fields = required(t, raw, "version", "context", "view", "blockHash", "prepareID")
	case "exit":
		fields = required(t, raw, "version", "context", "targetView")
	default:
		t.Fatal("unknown fixture operation")
	}
	contextKeys(t, fields["context"])
}
func projectionKeys(t *testing.T, operation string, raw json.RawMessage) {
	var fields map[string]json.RawMessage
	if operation == "commit" {
		fields = required(t, raw, "valueHex", "value", "propositionID", "meaning", "trust", "prepareHex", "prepare", "preparePropositionID")
		valueKeys(t, "prepare", fields["prepare"])
	} else {
		fields = required(t, raw, "valueHex", "value", "propositionID", "meaning", "trust")
	}
	valueKeys(t, operation, fields["value"])
}

func loadFixtures(t *testing.T) fixtureCorpus {
	t.Helper()
	path := os.Getenv("CONTEXT_BINDING_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "..", "..", "tests", "vectors", "encoding", "context-binding-v0.1.json")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	root := required(t, raw, "format", "version", "sourceInputs", "generatedAtUtc", "scope", "cases")
	required(t, root["scope"], "candidateOnly", "authority", "contextAuthenticated", "membershipVerified", "signatureVerified", "quorumVerified", "finalityVerified", "fundsAuthorized", "votingAuthorized")
	var sources []json.RawMessage
	if err := json.Unmarshal(root["sourceInputs"], &sources); err != nil {
		t.Fatal(err)
	}
	for _, source := range sources {
		required(t, source, "path", "bytes", "sha256")
	}
	var cases []json.RawMessage
	if err := json.Unmarshal(root["cases"], &cases); err != nil {
		t.Fatal(err)
	}
	for _, entry := range cases {
		fields := required(t, entry, "id", "operation", "expectedContext", "valueHex", "prepareHex", "expected")
		contextKeys(t, fields["expectedContext"])
		expected := required(t, fields["expected"], "ok", "errorCode", "projection")
		var operation string
		if err := json.Unmarshal(fields["operation"], &operation); err != nil {
			t.Fatal(err)
		}
		if operation != "prepare" && operation != "commit" && operation != "exit" {
			t.Fatal("unknown operation")
		}
		if !bytes.Equal(bytes.TrimSpace(expected["projection"]), []byte("null")) {
			projectionKeys(t, operation, expected["projection"])
		}
	}
	var corpus fixtureCorpus
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&corpus); err != nil {
		t.Fatal(err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		t.Fatalf("extra corpus data: %v", err)
	}
	if corpus.Format != "superfast.f1.context-binding-vectors.v1" || corpus.Version != Version || len(corpus.Cases) == 0 || len(corpus.Cases) > 64 || len(corpus.SourceInputs) == 0 {
		t.Fatal("fixture format/version/count")
	}
	if _, err := time.Parse(time.RFC3339Nano, corpus.GeneratedAtUTC); err != nil || !strings.HasSuffix(corpus.GeneratedAtUTC, "Z") {
		t.Fatal("fixture generation timestamp")
	}
	scope := corpus.Scope
	if !scope.CandidateOnly || scope.Authority != "none" || scope.ContextAuthenticated || scope.MembershipVerified || scope.SignatureVerified || scope.QuorumVerified || scope.FinalityVerified || scope.FundsAuthorized || scope.VotingAuthorized {
		t.Fatal("fixture elevates authority")
	}
	seenSources := make(map[string]bool)
	for _, source := range corpus.SourceInputs {
		if source.Path == "" || source.Bytes == 0 || seenSources[source.Path] {
			t.Fatal("invalid/duplicate source metadata")
		}
		seenSources[source.Path] = true
		parseHex(t, source.SHA256, 32)
	}
	seen := make(map[string]bool)
	for _, entry := range corpus.Cases {
		if entry.ID == "" || seen[entry.ID] {
			t.Fatal("empty/duplicate fixture id")
		}
		seen[entry.ID] = true
		entry.ExpectedContext.value(t)
		parseHex(t, entry.ValueHex, -1)
		parseHex(t, entry.PrepareHex, -1)
		if entry.Operation != "commit" && entry.PrepareHex != "" {
			t.Fatal("unexpected side prepare")
		}
		isNull := bytes.Equal(bytes.TrimSpace(entry.Expected.Projection), []byte("null"))
		if entry.Expected.OK {
			if entry.Expected.ErrorCode != nil || isNull {
				t.Fatal("inconsistent success")
			}
			validateProjection(t, entry.Operation, entry.Expected.Projection)
		} else if entry.Expected.ErrorCode == nil || *entry.Expected.ErrorCode == "" || !isNull {
			t.Fatal("inconsistent refusal")
		}
	}
	return corpus
}

func parseHex(t *testing.T, value string, width int) []byte {
	t.Helper()
	b, err := hex.DecodeString(value)
	if err != nil || hex.EncodeToString(b) != value || (width >= 0 && len(b) != width) {
		t.Fatalf("invalid canonical fixture hex/width %d", width)
	}
	return b
}
func fixed32(t *testing.T, value string) (out [32]byte) { copy(out[:], parseHex(t, value, 32)); return }
func decimal(t *testing.T, value string) uint64 {
	t.Helper()
	n, err := strconv.ParseUint(value, 10, 64)
	if err != nil || strconv.FormatUint(n, 10) != value {
		t.Fatalf("invalid fixture u64 %q", value)
	}
	return n
}
func (f fixtureContext) value(t *testing.T) contextwire.Context {
	return contextwire.Context{NetworkID: fixed32(t, f.NetworkID), ChainIDLE: fixed32(t, f.ChainIDLE), GenesisHash: fixed32(t, f.GenesisHash), Height: decimal(t, f.Height), RulesDigest: fixed32(t, f.RulesDigest), SetDigest: fixed32(t, f.SetDigest), ParentHash: fixed32(t, f.ParentHash)}
}
func normalize(t *testing.T, value any) map[string]any {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return normalizeRaw(t, raw)
}
func normalizeRaw(t *testing.T, raw []byte) map[string]any {
	t.Helper()
	var value map[string]any
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	if err := d.Decode(&value); err != nil || value == nil {
		t.Fatalf("invalid projected object: %v", err)
	}
	if err := d.Decode(new(any)); err != io.EOF {
		t.Fatal("projected trailing JSON")
	}
	return value
}
func validateProjection(t *testing.T, operation string, raw json.RawMessage) {
	t.Helper()
	fields := normalizeRaw(t, raw)
	getString := func(name string) string {
		value, ok := fields[name].(string)
		if !ok {
			t.Fatalf("projection %s must be string", name)
		}
		return value
	}
	width := contextwire.PrepareBytes
	if operation == "commit" {
		width = contextwire.CommitBytes
	}
	if operation == "exit" {
		width = contextwire.ExitBytes
	}
	parseHex(t, getString("valueHex"), width)
	parseHex(t, getString("propositionID"), 32)
	if getString("meaning") != "unverified_"+operation+"_context_binding" || getString("trust") != givenTrust {
		t.Fatal("projected authority/meaning")
	}
	if operation == "commit" {
		parseHex(t, getString("prepareHex"), contextwire.PrepareBytes)
		parseHex(t, getString("preparePropositionID"), 32)
	}
}

func contextView(c contextwire.Context) map[string]any {
	return map[string]any{"networkID": hex.EncodeToString(c.NetworkID[:]), "chainIDLE": hex.EncodeToString(c.ChainIDLE[:]), "genesisHash": hex.EncodeToString(c.GenesisHash[:]), "height": strconv.FormatUint(c.Height, 10), "rulesDigest": hex.EncodeToString(c.RulesDigest[:]), "setDigest": hex.EncodeToString(c.SetDigest[:]), "parentHash": hex.EncodeToString(c.ParentHash[:])}
}
func prepareView(p contextwire.Prepare) map[string]any {
	return map[string]any{"version": p.Version, "context": contextView(p.Context), "view": strconv.FormatUint(p.View, 10), "blockHash": hex.EncodeToString(p.BlockHash[:])}
}
func prepareProjectionView(p PrepareProjection) map[string]any {
	return map[string]any{"valueHex": hex.EncodeToString(p.ValueBytes), "value": prepareView(p.Value), "propositionID": hex.EncodeToString(p.PropositionID[:]), "meaning": p.Meaning, "trust": p.Trust}
}
func commitProjectionView(p CommitProjection) map[string]any {
	value := map[string]any{"version": p.Value.Version, "context": contextView(p.Value.Context), "view": strconv.FormatUint(p.Value.View, 10), "blockHash": hex.EncodeToString(p.Value.BlockHash[:]), "prepareID": hex.EncodeToString(p.Value.PrepareID[:])}
	return map[string]any{"valueHex": hex.EncodeToString(p.ValueBytes), "prepareHex": hex.EncodeToString(p.PrepareBytes), "value": value, "prepare": prepareView(p.Prepare), "propositionID": hex.EncodeToString(p.PropositionID[:]), "preparePropositionID": hex.EncodeToString(p.PreparePropositionID[:]), "meaning": p.Meaning, "trust": p.Trust}
}
func exitProjectionView(p ExitProjection) map[string]any {
	value := map[string]any{"version": p.Value.Version, "context": contextView(p.Value.Context), "targetView": strconv.FormatUint(p.Value.TargetView, 10)}
	return map[string]any{"valueHex": hex.EncodeToString(p.ValueBytes), "value": value, "propositionID": hex.EncodeToString(p.PropositionID[:]), "meaning": p.Meaning, "trust": p.Trust}
}
func checkError(t *testing.T, err error, expected *string) {
	t.Helper()
	if expected == nil {
		if err != nil {
			t.Fatalf("unexpected error %v", err)
		}
		return
	}
	typed, ok := err.(*Error)
	if !ok || typed.Code != *expected || typed.Error() != "contextbinding: "+*expected {
		t.Fatalf("fixed error got %v, want %s", err, *expected)
	}
}

func TestIndependentContextBindings(t *testing.T) {
	corpus := loadFixtures(t)
	positive, refused := 0, 0
	for _, entry := range corpus.Cases {
		t.Run(entry.ID, func(t *testing.T) {
			expected := entry.ExpectedContext.value(t)
			value, prepare := parseHex(t, entry.ValueHex, -1), parseHex(t, entry.PrepareHex, -1)
			beforeExpected, beforeValue, beforePrepare := expected, append([]byte(nil), value...), append([]byte(nil), prepare...)
			var projected map[string]any
			var present bool
			switch entry.Operation {
			case "prepare":
				bound, err := BindPrepare(expected, value)
				checkError(t, err, entry.Expected.ErrorCode)
				projection, ok := bound.Snapshot()
				present = ok
				if !entry.Expected.OK && (bound != (BoundPrepare{}) || !reflect.DeepEqual(projection, PrepareProjection{})) {
					t.Fatal("partial failed prepare")
				}
				if ok {
					projected = normalize(t, prepareProjectionView(projection))
				}
			case "commit":
				bound, err := BindCommit(expected, value, prepare)
				checkError(t, err, entry.Expected.ErrorCode)
				projection, ok := bound.Snapshot()
				present = ok
				if !entry.Expected.OK && (bound != (BoundCommit{}) || !reflect.DeepEqual(projection, CommitProjection{})) {
					t.Fatal("partial failed commit")
				}
				if ok {
					projected = normalize(t, commitProjectionView(projection))
				}
			case "exit":
				bound, err := BindExit(expected, value)
				checkError(t, err, entry.Expected.ErrorCode)
				projection, ok := bound.Snapshot()
				present = ok
				if !entry.Expected.OK && (bound != (BoundExit{}) || !reflect.DeepEqual(projection, ExitProjection{})) {
					t.Fatal("partial failed exit")
				}
				if ok {
					projected = normalize(t, exitProjectionView(projection))
				}
			}
			if expected != beforeExpected || !bytes.Equal(value, beforeValue) || !bytes.Equal(prepare, beforePrepare) {
				t.Fatal("caller input changed")
			}
			if present != entry.Expected.OK {
				t.Fatal("presence means data exists only, wrong presence")
			}
			if entry.Expected.OK {
				positive++
				if !reflect.DeepEqual(projected, normalizeRaw(t, entry.Expected.Projection)) {
					t.Fatalf("full binding differs\ngot %#v\nwant %s", projected, entry.Expected.Projection)
				}
			} else {
				refused++
			}
		})
	}
	if positive < 3 || refused < 21 {
		t.Fatalf("inadequate scope/polarity: %d/%d", positive, refused)
	}
	t.Logf("new binding facts %d: %d positive, %d refused; no old codec/ID suite replay", len(corpus.Cases), positive, refused)
}

func TestZeroAndDetachedBindings(t *testing.T) {
	if p, ok := (BoundPrepare{}).Snapshot(); ok || !reflect.DeepEqual(p, PrepareProjection{}) {
		t.Fatal("zero prepare capability")
	}
	if p, ok := (BoundCommit{}).Snapshot(); ok || !reflect.DeepEqual(p, CommitProjection{}) {
		t.Fatal("zero commit capability")
	}
	if p, ok := (BoundExit{}).Snapshot(); ok || !reflect.DeepEqual(p, ExitProjection{}) {
		t.Fatal("zero exit capability")
	}
	for _, entry := range loadFixtures(t).Cases {
		if !entry.Expected.OK {
			continue
		}
		t.Run(entry.ID, func(t *testing.T) {
			expected := entry.ExpectedContext.value(t)
			value, prepare := parseHex(t, entry.ValueHex, -1), parseHex(t, entry.PrepareHex, -1)
			want := normalizeRaw(t, entry.Expected.Projection)
			var next func() map[string]any
			switch entry.Operation {
			case "prepare":
				bound, err := BindPrepare(expected, value)
				if err != nil {
					t.Fatal(err)
				}
				copyBound := bound
				first, ok := copyBound.Snapshot()
				if !ok {
					t.Fatal("missing data")
				}
				first.ValueBytes[0] ^= 255
				first.Value.Context.ChainIDLE[31] ^= 255
				first.Value.BlockHash[0] ^= 255
				first.PropositionID[0] ^= 255
				first.Trust = "verified"
				next = func() map[string]any {
					p, ok := bound.Snapshot()
					if !ok {
						t.Fatal("missing prepare")
					}
					second, _ := copyBound.Snapshot()
					if &p.ValueBytes[0] == &second.ValueBytes[0] {
						t.Fatal("prepare snapshot alias")
					}
					return normalize(t, prepareProjectionView(p))
				}
			case "commit":
				bound, err := BindCommit(expected, value, prepare)
				if err != nil {
					t.Fatal(err)
				}
				copyBound := bound
				first, ok := copyBound.Snapshot()
				if !ok {
					t.Fatal("missing data")
				}
				first.ValueBytes[0] ^= 255
				first.PrepareBytes[0] ^= 255
				first.Value.Context.ChainIDLE[31] ^= 255
				first.Prepare.Context.ChainIDLE[31] ^= 255
				first.Value.PrepareID[0] ^= 255
				first.PreparePropositionID[0] ^= 255
				first.Trust = "verified"
				next = func() map[string]any {
					p, ok := bound.Snapshot()
					if !ok {
						t.Fatal("missing commit")
					}
					second, _ := copyBound.Snapshot()
					if &p.ValueBytes[0] == &second.ValueBytes[0] || &p.PrepareBytes[0] == &second.PrepareBytes[0] || &p.ValueBytes[0] == &p.PrepareBytes[0] {
						t.Fatal("commit snapshot alias")
					}
					return normalize(t, commitProjectionView(p))
				}
			case "exit":
				bound, err := BindExit(expected, value)
				if err != nil {
					t.Fatal(err)
				}
				copyBound := bound
				first, ok := copyBound.Snapshot()
				if !ok {
					t.Fatal("missing data")
				}
				first.ValueBytes[0] ^= 255
				first.Value.Context.ChainIDLE[31] ^= 255
				first.PropositionID[0] ^= 255
				first.Trust = "verified"
				next = func() map[string]any {
					p, ok := bound.Snapshot()
					if !ok {
						t.Fatal("missing exit")
					}
					second, _ := copyBound.Snapshot()
					if &p.ValueBytes[0] == &second.ValueBytes[0] {
						t.Fatal("exit snapshot alias")
					}
					return normalize(t, exitProjectionView(p))
				}
			}
			for i := range value {
				value[i] ^= 255
			}
			for i := range prepare {
				prepare[i] ^= 255
			}
			expected.ChainIDLE[31] ^= 255
			expected.ParentHash[0] ^= 255
			if !reflect.DeepEqual(next(), want) {
				t.Fatal("input/projection/copy alias altered binding")
			}
		})
	}
}

func TestConcurrentNewBindingConsumers(t *testing.T) {
	corpus := loadFixtures(t)
	var selected []fixtureCase
	seen := make(map[string]bool)
	for _, entry := range corpus.Cases {
		if entry.Expected.OK && !seen[entry.Operation] {
			selected = append(selected, entry)
			seen[entry.Operation] = true
		}
	}
	if len(selected) != 3 {
		t.Fatal("need three phase positives")
	}
	for _, entry := range selected {
		t.Run(entry.Operation, func(t *testing.T) {
			expected := entry.ExpectedContext.value(t)
			value := parseHex(t, entry.ValueHex, -1)
			prepare := parseHex(t, entry.PrepareHex, -1)
			want := normalizeRaw(t, entry.Expected.Projection)
			// Convert before launch; goroutines never call testing helpers or write
			// shared caller inputs. Their new bindings and snapshots are independent.
			views := make(chan map[string]any, 32)
			issues := make(chan string, 32)
			var wg sync.WaitGroup
			for worker := 0; worker < 32; worker++ {
				wg.Add(1)
				go func(worker int) {
					defer wg.Done()
					callerValue := append([]byte(nil), value...)
					callerPrepare := append([]byte(nil), prepare...)
					var view map[string]any
					switch entry.Operation {
					case "prepare":
						bound, err := BindPrepare(expected, callerValue)
						if err != nil {
							issues <- fmt.Sprintf("worker %d %v", worker, err)
							return
						}
						p, ok := bound.Snapshot()
						if !ok {
							issues <- "prepare missing"
							return
						}
						view = prepareProjectionView(p)
						p.ValueBytes[0] ^= 255
						p.Value.Context.ChainIDLE[31] ^= 255
					case "commit":
						bound, err := BindCommit(expected, callerValue, callerPrepare)
						if err != nil {
							issues <- fmt.Sprintf("worker %d %v", worker, err)
							return
						}
						p, ok := bound.Snapshot()
						if !ok {
							issues <- "commit missing"
							return
						}
						view = commitProjectionView(p)
						p.ValueBytes[0] ^= 255
						p.PrepareBytes[0] ^= 255
						p.Value.Context.ChainIDLE[31] ^= 255
					case "exit":
						bound, err := BindExit(expected, callerValue)
						if err != nil {
							issues <- fmt.Sprintf("worker %d %v", worker, err)
							return
						}
						p, ok := bound.Snapshot()
						if !ok {
							issues <- "exit missing"
							return
						}
						view = exitProjectionView(p)
						p.ValueBytes[0] ^= 255
						p.Value.Context.ChainIDLE[31] ^= 255
					}
					views <- view
				}(worker)
			}
			wg.Wait()
			close(views)
			close(issues)
			for issue := range issues {
				t.Error(issue)
			}
			count := 0
			for view := range views {
				count++
				if !reflect.DeepEqual(normalize(t, view), want) {
					t.Fatal("concurrent complete binding differs")
				}
			}
			if count != 32 {
				t.Fatal("concurrent consumer incomplete")
			}
		})
	}
	t.Log("32 independent consumers per phase; ordinary concurrency is not a race-detector result")
}
