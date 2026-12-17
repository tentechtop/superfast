//go:build linux && !android

package accountjournal_test

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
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

	"superfast.local/node/internal/protocol/accountjournal"
	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/durablelog"
	"superfast.local/node/internal/protocol/keyidentity"
)

// Every fixture is public synthetic data generated before reading journal Go.
// Only this new consumer runs: old ledger/log/wire/crypto suites are not called.
type accountJSON struct {
	AddressHex   string `json:"addressHex"`
	Category     *uint8 `json:"category"`
	Presence     *uint8 `json:"presence"`
	BalanceLEHex string `json:"balanceLEHex"`
	NextNonce    string `json:"nextNonce"`
	Generation   string `json:"generation"`
}
type stateJSON struct {
	Scope             map[string]string `json:"scope"`
	Parameters        map[string]string `json:"parameters"`
	Accounts          []accountJSON     `json:"accounts"`
	FeeTotalLEHex     string            `json:"feeTotalLEHex"`
	Revision          string            `json:"revision"`
	NamespaceHex      string            `json:"namespaceHex"`
	BootstrapIDHex    string            `json:"bootstrapIDHex"`
	Meaning           string            `json:"meaning"`
	Trust             string            `json:"trust"`
	LocalDurable      *bool             `json:"localDurable"`
	SignatureVerified *bool             `json:"signatureVerified"`
	Finalized         *bool             `json:"finalized"`
	FundsAuthorized   *bool             `json:"fundsAuthorized"`
}
type viewJSON struct {
	RawHex            string      `json:"rawHex"`
	RawIDHex          string      `json:"rawIDHex"`
	Revision          string      `json:"revision"`
	SenderAfter       accountJSON `json:"senderAfter"`
	RecipientAfter    accountJSON `json:"recipientAfter"`
	FeeDebitLEHex     string      `json:"feeDebitLEHex"`
	FeeTotalLEHex     string      `json:"feeTotalLEHex"`
	Meaning           string      `json:"meaning"`
	Trust             string      `json:"trust"`
	LocalDurable      *bool       `json:"localDurable"`
	SignatureVerified *bool       `json:"signatureVerified"`
	Finalized         *bool       `json:"finalized"`
	FundsAuthorized   *bool       `json:"fundsAuthorized"`
}
type stepJSON struct {
	RawHex     string    `json:"rawHex"`
	PayloadHex string    `json:"payloadHex"`
	FrameHex   string    `json:"frameHex"`
	DigestHex  string    `json:"digestHex"`
	FileHex    string    `json:"fileHex"`
	Submission viewJSON  `json:"submission"`
	Replay     viewJSON  `json:"replay"`
	State      stateJSON `json:"state"`
}
type scenarioJSON struct {
	ID             string     `json:"id"`
	NamespaceHex   string     `json:"namespaceHex"`
	Initial        stateJSON  `json:"initial"`
	BootstrapHex   string     `json:"bootstrapHex"`
	BootstrapIDHex string     `json:"bootstrapIDHex"`
	HeaderHex      string     `json:"headerHex"`
	InitialState   stateJSON  `json:"initialState"`
	Steps          []stepJSON `json:"steps"`
}
type fixtureJSON struct {
	Format         string `json:"format"`
	Version        string `json:"version"`
	GeneratedAtUTC string `json:"generatedAtUtc"`
	CandidateOnly  *bool  `json:"candidateOnly"`
	Limits         struct {
		MaxPayloadBytes uint32 `json:"maxPayloadBytes"`
		MaxRecords      uint64 `json:"maxRecords"`
		MaxLogBytes     uint64 `json:"maxLogBytes"`
	} `json:"limits"`
	SourceInputs   []json.RawMessage `json:"sourceInputs"`
	Scenarios      []scenarioJSON    `json:"scenarios"`
	BootstrapCases []struct {
		ID             string    `json:"id"`
		Initial        stateJSON `json:"initial"`
		NamespaceHex   string    `json:"namespaceHex"`
		BootstrapHex   string    `json:"bootstrapHex"`
		BootstrapIDHex string    `json:"bootstrapIDHex"`
		HeaderHex      string    `json:"headerHex"`
		Equivalent     *bool     `json:"equivalent"`
	} `json:"bootstrapCases"`
	ReplayCases []struct {
		ID        string `json:"id"`
		FileHex   string `json:"fileHex"`
		ErrorCode string `json:"errorCode"`
	} `json:"replayCases"`
	Competition struct {
		Initial        stateJSON  `json:"initial"`
		NamespaceHex   string     `json:"namespaceHex"`
		BootstrapHex   string     `json:"bootstrapHex"`
		BootstrapIDHex string     `json:"bootstrapIDHex"`
		HeaderHex      string     `json:"headerHex"`
		Alternatives   []stepJSON `json:"alternatives"`
	} `json:"competition"`
}

func fixed(t *testing.T, h string, size int) []byte {
	t.Helper()
	b, err := hex.DecodeString(h)
	if err != nil || (size >= 0 && len(b) != size) || hex.EncodeToString(b) != h {
		t.Fatal("noncanonical fixed vector hex")
	}
	return b
}
func a32(t *testing.T, h string) (out [32]byte) { t.Helper(); copy(out[:], fixed(t, h, 32)); return }
func n64(t *testing.T, s string) uint64 {
	t.Helper()
	n, err := strconv.ParseUint(s, 10, 64)
	if err != nil || strconv.FormatUint(n, 10) != s {
		t.Fatal("noncanonical vector u64")
	}
	return n
}
func boolean(t *testing.T, b *bool) bool {
	t.Helper()
	if b == nil {
		t.Fatal("missing explicit vector boolean")
	}
	return *b
}
func parseAccount(t *testing.T, a accountJSON) accountplan.Account {
	t.Helper()
	if a.Category == nil || a.Presence == nil {
		t.Fatal("missing account metadata")
	}
	var address [20]byte
	copy(address[:], fixed(t, a.AddressHex, 20))
	return accountplan.Account{Address: address, Category: *a.Category, Presence: *a.Presence, BalanceLE: a32(t, a.BalanceLEHex), NextNonce: n64(t, a.NextNonce), Generation: n64(t, a.Generation)}
}
func given(t *testing.T, s stateJSON) accountledger.DevelopmentState {
	t.Helper()
	w, p := s.Scope, s.Parameters
	if len(w) != 5 || len(p) != 6 {
		t.Fatal("scope/parameters vector keys differ from the fixed schema")
	}
	for _, key := range []string{"networkIDHex", "chainIDLEHex", "genesisHashHex", "rulesDigestHex", "height"} {
		if _, exists := w[key]; !exists {
			t.Fatal("missing required scope vector key")
		}
	}
	for _, key := range []string{"minimumBalanceLEHex", "maxValidSpan", "maxTxUnits", "transferUnits", "closeUnits", "unitPriceLEHex"} {
		if _, exists := p[key]; !exists {
			t.Fatal("missing required parameter vector key")
		}
	}
	accounts := make([]accountplan.Account, len(s.Accounts))
	for i, a := range s.Accounts {
		accounts[i] = parseAccount(t, a)
	}
	return accountledger.DevelopmentState{
		Scope:      accountplan.Scope{Network: keyidentity.NetworkContext{NetworkID: a32(t, w["networkIDHex"]), ChainIDLE: a32(t, w["chainIDLEHex"]), GenesisHash: a32(t, w["genesisHashHex"])}, RulesDigest: a32(t, w["rulesDigestHex"]), Height: n64(t, w["height"])},
		Parameters: accountplan.Parameters{MinimumBalanceLE: a32(t, p["minimumBalanceLEHex"]), MaxValidSpan: n64(t, p["maxValidSpan"]), MaxTxUnits: n64(t, p["maxTxUnits"]), TransferUnits: n64(t, p["transferUnits"]), CloseUnits: n64(t, p["closeUnits"]), UnitPriceLE: a32(t, p["unitPriceLEHex"])},
		Accounts:   accounts, FeeTotalLE: a32(t, s.FeeTotalLEHex),
	}
}
func wantState(t *testing.T, s stateJSON) accountjournal.StateView {
	t.Helper()
	d := given(t, s)
	return accountjournal.StateView{Scope: d.Scope, Parameters: d.Parameters, Accounts: d.Accounts, FeeTotalLE: d.FeeTotalLE, Revision: n64(t, s.Revision), Namespace: a32(t, s.NamespaceHex), BootstrapID: a32(t, s.BootstrapIDHex), Meaning: s.Meaning, Trust: s.Trust, LocalDurable: boolean(t, s.LocalDurable), SignatureVerified: boolean(t, s.SignatureVerified), Finalized: boolean(t, s.Finalized), FundsAuthorized: boolean(t, s.FundsAuthorized)}
}
func wantView(t *testing.T, w viewJSON) accountjournal.SubmissionView {
	t.Helper()
	return accountjournal.SubmissionView{Raw: fixed(t, w.RawHex, -1), RawID: a32(t, w.RawIDHex), Revision: n64(t, w.Revision), SenderAfter: parseAccount(t, w.SenderAfter), RecipientAfter: parseAccount(t, w.RecipientAfter), FeeDebitLE: a32(t, w.FeeDebitLEHex), FeeTotalLE: a32(t, w.FeeTotalLEHex), Meaning: w.Meaning, Trust: w.Trust, LocalDurable: boolean(t, w.LocalDurable), SignatureVerified: boolean(t, w.SignatureVerified), Finalized: boolean(t, w.Finalized), FundsAuthorized: boolean(t, w.FundsAuthorized)}
}
func fixture(t *testing.T) fixtureJSON {
	t.Helper()
	path := os.Getenv("SUPERFAST_ACCOUNT_JOURNAL_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "..", "..", "tests", "vectors", "transactions", "account-journal-v0.1.json")
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var data fixtureJSON
	decoder := json.NewDecoder(f)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&data); err != nil {
		t.Fatal(err)
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		t.Fatal("vector fixture contains a second JSON value or trailing data")
	}
	if data.Format != "superfast.f3.account-journal-vectors.v1" || data.Version != "0.1.0" || !boolean(t, data.CandidateOnly) || len(data.Scenarios) != 2 || len(data.BootstrapCases) != 21 || len(data.ReplayCases) != 14 || len(data.Competition.Alternatives) != 2 {
		t.Fatal("independent fixture identity/counts")
	}
	return data
}
func limits(f fixtureJSON) durablelog.Limits {
	return durablelog.Limits{MaxPayloadBytes: f.Limits.MaxPayloadBytes, MaxRecords: f.Limits.MaxRecords, MaxLogBytes: f.Limits.MaxLogBytes}
}
func privateDirectory(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	var fs syscall.Statfs_t
	if err := syscall.Statfs(dir, &fs); err != nil {
		t.Fatal(err)
	}
	if fs.Type == 0x01021997 {
		t.Fatal("actual journal files must use Linux rootfs rather than 9p/DrvFS")
	}
	t.Logf("Linux journal filesystem type %#x", fs.Type)
	return dir
}
func code(t *testing.T, err error, expected string) {
	t.Helper()
	var e *accountjournal.Error
	if !errors.As(err, &e) || e.Code != expected || err.Error() != "accountjournal: "+expected {
		t.Fatalf("journal error %v, expected fixed %s", err, expected)
	}
}
func unchanged(t *testing.T, path string, expected []byte) {
	t.Helper()
	actual, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(actual, expected) {
		t.Fatal("complete journal bytes differ from fixed expectation")
	}
}
func checkState(t *testing.T, s *accountjournal.Store, expected stateJSON) {
	t.Helper()
	actual, err := s.Snapshot()
	if err != nil || !reflect.DeepEqual(actual, wantState(t, expected)) {
		t.Fatalf("complete independent state mismatch: %v", err)
	}
}
func emptyReceipt(t *testing.T, r accountjournal.Receipt) {
	t.Helper()
	v, err := r.View()
	code(t, err, "RECEIPT")
	if !reflect.DeepEqual(v, accountjournal.SubmissionView{}) {
		t.Fatal("failure leaked nonzero receipt data")
	}
}
func open(t *testing.T, directory string, row scenarioJSON, l durablelog.Limits) *accountjournal.Store {
	t.Helper()
	s, err := accountjournal.OpenDevelopment(directory, "accounts", a32(t, row.NamespaceHex), given(t, row.Initial), l)
	if err != nil || s == nil {
		t.Fatalf("new journal open: %v", err)
	}
	return s
}

func TestIndependentJournalBytesStateAndRecovery(t *testing.T) {
	f := fixture(t)
	for _, row := range f.Scenarios {
		t.Run(row.ID, func(t *testing.T) {
			dir := privateDirectory(t)
			path := filepath.Join(dir, "accounts")
			s := open(t, dir, row, limits(f))
			defer s.Close()
			unchanged(t, path, fixed(t, row.HeaderHex, -1))
			checkState(t, s, row.InitialState)
			for _, step := range row.Steps {
				raw := fixed(t, step.RawHex, -1)
				receipt, err := s.Submit(raw)
				if err != nil {
					t.Fatal(err)
				}
				raw[0] ^= 1 // Submit retained owned exact bytes, not this caller buffer.
				v, err := receipt.View()
				if err != nil || !reflect.DeepEqual(v, wantView(t, step.Submission)) {
					t.Fatal("independent submission mismatch")
				}
				v.Raw[0] ^= 1
				v, err = receipt.View()
				if err != nil || !reflect.DeepEqual(v, wantView(t, step.Submission)) {
					t.Fatal("receipt leaked raw alias")
				}
				query, found, err := s.LookupRaw(fixed(t, step.RawHex, -1))
				if err != nil || !found || !reflect.DeepEqual(query, accountjournal.ReplayView(wantView(t, step.Replay))) {
					t.Fatal("independent query mismatch")
				}
				query.Raw[0] ^= 1
				checkState(t, s, step.State)
				unchanged(t, path, fixed(t, step.FileHex, -1))
				state, _ := s.Snapshot()
				state.Accounts[0].BalanceLE[0] ^= 1
				checkState(t, s, step.State)
				rejected, e := s.Submit(fixed(t, step.RawHex, -1))
				code(t, e, "DUPLICATE_RAW")
				emptyReceipt(t, rejected)
				checkState(t, s, step.State)
				unchanged(t, path, fixed(t, step.FileHex, -1))
			}
			last := row.Steps[len(row.Steps)-1]
			if err := s.Close(); err != nil {
				t.Fatal(err)
			}
			reopened := open(t, dir, row, limits(f))
			defer reopened.Close()
			checkState(t, reopened, last.State)
			for _, step := range row.Steps {
				q, found, e := reopened.LookupRaw(fixed(t, step.RawHex, -1))
				if e != nil || !found || !reflect.DeepEqual(q, accountjournal.ReplayView(wantView(t, step.Replay))) {
					t.Fatal("reopen lost exact history")
				}
			}
			unchanged(t, path, fixed(t, last.FileHex, -1))
			unknown := fixed(t, last.RawHex, -1)
			if len(unknown) == 317 {
				unknown[285] ^= 1
			} else {
				unknown[177] ^= 1
			}
			q, found, e := reopened.LookupRaw(unknown)
			if e != nil || found || !reflect.DeepEqual(q, accountjournal.ReplayView{}) {
				t.Fatal("unknown legal declaration produced data")
			}
		})
	}
}

func TestCompleteBootstrapBindingAndValidationBeforeIO(t *testing.T) {
	f := fixture(t)
	base := f.Scenarios[0]
	dir := privateDirectory(t)
	path := filepath.Join(dir, "accounts")
	s := open(t, dir, base, limits(f))
	if e := s.Close(); e != nil {
		t.Fatal(e)
	}
	for _, tc := range f.BootstrapCases {
		t.Run(tc.ID, func(t *testing.T) {
			b := fixed(t, tc.BootstrapHex, -1)
			if sha256.Sum256(b) != a32(t, tc.BootstrapIDHex) {
				t.Fatal("independent bootstrap fingerprint")
			}
			v, e := accountjournal.OpenDevelopment(dir, "accounts", a32(t, tc.NamespaceHex), given(t, tc.Initial), limits(f))
			if boolean(t, tc.Equivalent) {
				if e != nil || v == nil {
					t.Fatal("equivalent sorted initial rejected")
				}
				view, err := v.Snapshot()
				if err != nil || view.BootstrapID != a32(t, tc.BootstrapIDHex) {
					t.Fatal("complete bootstrap binding")
				}
				if e := v.Close(); e != nil {
					t.Fatal(e)
				}
			} else {
				if v != nil {
					v.Close()
					t.Fatal("mismatched complete initial accepted")
				}
				code(t, e, "LOG_HEADER")
			}
			unchanged(t, path, fixed(t, base.HeaderHex, -1))
		})
	}
	for _, kind := range []string{"namespace", "duplicate-account", "category", "parameters"} {
		t.Run("invalid-"+kind, func(t *testing.T) {
			fresh := privateDirectory(t)
			d := given(t, base.Initial)
			ns := a32(t, base.NamespaceHex)
			want := ""
			switch kind {
			case "namespace":
				ns = [32]byte{}
				want = "NAMESPACE"
			case "duplicate-account":
				d.Accounts = append(d.Accounts, d.Accounts[0])
				want = "BOOTSTRAP_DUPLICATE_ACCOUNT"
			case "category":
				d.Accounts[0].Category = 1
				want = "BOOTSTRAP_DEVELOPMENT_ACCOUNT"
			case "parameters":
				d.Parameters.MinimumBalanceLE = [32]byte{}
				want = "BOOTSTRAP_PARAMETERS"
			}
			v, e := accountjournal.OpenDevelopment(fresh, "accounts", ns, d, limits(f))
			if v != nil {
				v.Close()
				t.Fatal("bad given opened")
			}
			code(t, e, want)
			entries, e := os.ReadDir(fresh)
			if e != nil || len(entries) != 0 {
				t.Fatal("invalid initial caused file IO")
			}
		})
	}
}

func TestIndependentReplayRefusalsPreserveRealFiles(t *testing.T) {
	f := fixture(t)
	base := f.Scenarios[0]
	for _, tc := range f.ReplayCases {
		t.Run(tc.ID, func(t *testing.T) {
			dir := privateDirectory(t)
			path := filepath.Join(dir, "accounts")
			raw := fixed(t, tc.FileHex, -1)
			if e := os.WriteFile(path, raw, 0600); e != nil {
				t.Fatal(e)
			}
			s, e := accountjournal.OpenDevelopment(dir, "accounts", a32(t, base.NamespaceHex), given(t, base.Initial), limits(f))
			if s != nil {
				s.Close()
				t.Fatal("bad complete journal published state")
			}
			code(t, e, tc.ErrorCode)
			unchanged(t, path, raw)
			info, e := os.Stat(path)
			if e != nil || info.Mode().Perm() != 0600 {
				t.Fatal("replay changed permissions")
			}
		})
	}
}

func TestRejectedRawAndResourceBudgetsKeepUsableState(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[0]
	dir := privateDirectory(t)
	path := filepath.Join(dir, "accounts")
	s := open(t, dir, row, limits(f))
	defer s.Close()
	bad := fixed(t, row.Steps[0].RawHex, -1)
	bad[0] ^= 1
	nonce := fixed(t, row.Steps[0].RawHex, -1)
	nonce[169] ^= 1
	for _, tc := range []struct {
		raw  []byte
		code string
	}{{bad, "RAW_INVALID"}, {make([]byte, 318), "RAW_LIMIT"}, {nonce, "LEDGER_PLAN_SCOPE_MISMATCH"}} {
		r, e := s.Submit(tc.raw)
		code(t, e, tc.code)
		emptyReceipt(t, r)
		checkState(t, s, row.InitialState)
		unchanged(t, path, fixed(t, row.HeaderHex, -1))
	}
	for _, kind := range []string{"payload", "records", "file"} {
		t.Run(kind, func(t *testing.T) {
			d := privateDirectory(t)
			l := limits(f)
			if kind == "payload" {
				l.MaxPayloadBytes = 338
			}
			if kind == "records" {
				l.MaxRecords = 1
			}
			if kind == "file" {
				l.MaxLogBytes = 138 + 90 + 307
			}
			store := open(t, d, row, l)
			defer store.Close()
			target := row.Steps[0]
			if kind == "records" {
				r, e := store.Submit(fixed(t, target.RawHex, -1))
				if e != nil {
					t.Fatal(e)
				}
				if v, e := r.View(); e != nil || !reflect.DeepEqual(v, wantView(t, target.Submission)) {
					t.Fatal("first limited receipt")
				}
				target = row.Steps[1]
			}
			r, e := store.Submit(fixed(t, target.RawHex, -1))
			code(t, e, "LOG_LIMIT")
			emptyReceipt(t, r)
			if kind == "records" {
				checkState(t, store, row.Steps[0].State)
				unchanged(t, filepath.Join(d, "accounts"), fixed(t, row.Steps[0].FileHex, -1))
			} else {
				checkState(t, store, row.InitialState)
				unchanged(t, filepath.Join(d, "accounts"), fixed(t, row.HeaderHex, -1))
				closing := f.Scenarios[1].Steps[0]
				r, e = store.Submit(fixed(t, closing.RawHex, -1))
				if e != nil {
					t.Fatal("writing smaller legitimate close after budget refusal", e)
				}
				checkState(t, store, closing.State)
			}
		})
	}
}

func TestConcurrentSameNonceAndCopiedWrapper(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[0]
	dir := privateDirectory(t)
	s := open(t, dir, row, limits(f))
	defer s.Close()
	copyWrapper := *s
	var results [2]accountjournal.Receipt
	var errs [2]error
	start := make(chan struct{})
	var wg sync.WaitGroup
	inputs := [2][]byte{fixed(t, f.Competition.Alternatives[0].RawHex, -1), fixed(t, f.Competition.Alternatives[1].RawHex, -1)}
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			<-start
			if i == 0 {
				results[i], errs[i] = s.Submit(inputs[i])
			} else {
				results[i], errs[i] = copyWrapper.Submit(inputs[i])
			}
		}(i)
	}
	close(start)
	wg.Wait()
	winner := -1
	for i, e := range errs {
		if e == nil {
			if winner != -1 {
				t.Fatal("same permanent nonce applied twice")
			}
			winner = i
			v, e := results[i].View()
			if e != nil || !reflect.DeepEqual(v, wantView(t, f.Competition.Alternatives[i].Submission)) {
				t.Fatal("race winner exact state")
			}
		} else {
			code(t, e, "LEDGER_PLAN_SCOPE_MISMATCH")
			emptyReceipt(t, results[i])
		}
	}
	if winner < 0 {
		t.Fatal("neither legitimate alternative committed")
	}
	want := f.Competition.Alternatives[winner]
	checkState(t, s, want.State)
	checkState(t, &copyWrapper, want.State)
	unchanged(t, filepath.Join(dir, "accounts"), fixed(t, want.FileHex, -1))
	if e := copyWrapper.Close(); e != nil {
		t.Fatal(e)
	}
	v, e := s.Snapshot()
	code(t, e, "CLOSED")
	if !reflect.DeepEqual(v, accountjournal.StateView{}) {
		t.Fatal("closed original exposed state")
	}
	q, found, e := s.LookupRaw(fixed(t, want.RawHex, -1))
	code(t, e, "CLOSED")
	if found || !reflect.DeepEqual(q, accountjournal.ReplayView{}) {
		t.Fatal("closed original exposed query")
	}
	r, e := s.Submit(fixed(t, want.RawHex, -1))
	code(t, e, "CLOSED")
	emptyReceipt(t, r)
	live, e := results[winner].View()
	if e != nil || !reflect.DeepEqual(live, wantView(t, want.Submission)) {
		t.Fatal("closing erased actual append receipt")
	}
}

func TestRealPermissionGuardPoisonsEveryCopiedView(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[0]
	dir := privateDirectory(t)
	path := filepath.Join(dir, "accounts")
	s := open(t, dir, row, limits(f))
	defer s.Close()
	copyWrapper := *s
	if _, e := s.Submit(fixed(t, row.Steps[0].RawHex, -1)); e != nil {
		t.Fatal(e)
	}
	if e := os.Chmod(path, 0640); e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0600) })
	r, e := copyWrapper.Submit(fixed(t, row.Steps[1].RawHex, -1))
	code(t, e, "LOG_PATH")
	emptyReceipt(t, r)
	unchanged(t, path, fixed(t, row.Steps[0].FileHex, -1))
	if e := os.Chmod(path, 0600); e != nil {
		t.Fatal(e)
	} // Repairing host permissions cannot unpoison this instance.
	for _, handle := range []*accountjournal.Store{s, &copyWrapper} {
		v, e := handle.Snapshot()
		code(t, e, "POISONED")
		if !reflect.DeepEqual(v, accountjournal.StateView{}) {
			t.Fatal("poison exposed state")
		}
		q, found, e := handle.LookupRaw(fixed(t, row.Steps[0].RawHex, -1))
		code(t, e, "POISONED")
		if found || !reflect.DeepEqual(q, accountjournal.ReplayView{}) {
			t.Fatal("poison exposed history")
		}
		r, e := handle.Submit(fixed(t, row.Steps[1].RawHex, -1))
		code(t, e, "POISONED")
		emptyReceipt(t, r)
	}
	if e := s.Close(); e != nil {
		t.Fatal(e)
	}
	unchanged(t, path, fixed(t, row.Steps[0].FileHex, -1))
}

// This helper is a real separate executable invocation, not simulated IO. Its
// line is sent only after all synchronous Submit and View calls returned.
func TestAccountJournalChildProcess(t *testing.T) {
	if os.Getenv("SUPERFAST_ACCOUNT_JOURNAL_CHILD") != "append" {
		return
	}
	f := fixture(t)
	row := f.Scenarios[0]
	dir := os.Getenv("SUPERFAST_ACCOUNT_JOURNAL_CHILD_DIRECTORY")
	s := open(t, dir, row, limits(f))
	var last accountjournal.SubmissionView
	for _, step := range row.Steps {
		r, e := s.Submit(fixed(t, step.RawHex, -1))
		if e != nil {
			fmt.Fprintln(os.Stderr, e)
			os.Exit(2)
		}
		last, e = r.View()
		if e != nil || !reflect.DeepEqual(last, wantView(t, step.Submission)) {
			fmt.Fprintln(os.Stderr, "child returned view differs")
			os.Exit(2)
		}
	}
	line, e := json.Marshal(struct {
		Revision uint64 `json:"revision"`
		RawIDHex string `json:"rawIDHex"`
	}{last.Revision, hex.EncodeToString(last.RawID[:])})
	if e != nil {
		os.Exit(2)
	}
	if _, e := fmt.Fprintln(os.Stdout, string(line)); e != nil {
		os.Exit(2)
	}
	for {
		time.Sleep(time.Hour)
	} // No Close, deferred flush or graceful-exit action.
}

func TestReturnedDurableAccountACKThenSIGKILLRecovery(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[0]
	dir := privateDirectory(t)
	executable, e := os.Executable()
	if e != nil {
		t.Fatal(e)
	}
	command := exec.Command(executable, "-test.run=^TestAccountJournalChildProcess$", "-test.timeout=30s")
	command.Env = append(os.Environ(), "SUPERFAST_ACCOUNT_JOURNAL_CHILD=append", "SUPERFAST_ACCOUNT_JOURNAL_CHILD_DIRECTORY="+dir)
	stdout, e := command.StdoutPipe()
	if e != nil {
		t.Fatal(e)
	}
	var stderr bytes.Buffer
	command.Stderr = &stderr
	if e := command.Start(); e != nil {
		t.Fatal(e)
	}
	waited := false
	t.Cleanup(func() {
		if !waited {
			_ = command.Process.Kill()
			_ = command.Wait()
		}
	})
	ready := make(chan string, 1)
	go func() {
		line, err := bufio.NewReader(stdout).ReadString('\n')
		if err != nil {
			ready <- ""
		} else {
			ready <- line
		}
	}()
	var line string
	select {
	case line = <-ready:
	case <-time.After(10 * time.Second):
		t.Fatal("child did not acknowledge actual Submit completion")
	}
	var ack struct {
		Revision uint64 `json:"revision"`
		RawIDHex string `json:"rawIDHex"`
	}
	last := row.Steps[len(row.Steps)-1]
	if e := json.Unmarshal([]byte(line), &ack); e != nil || ack.Revision != n64(t, last.State.Revision) || ack.RawIDHex != last.Submission.RawIDHex {
		t.Fatal("invalid observed durable ACK")
	}
	if e := command.Process.Kill(); e != nil {
		t.Fatal(e)
	}
	e = command.Wait()
	waited = true
	var exit *exec.ExitError
	if !errors.As(e, &exit) {
		t.Fatal("child did not terminate by signal")
	}
	status, ok := exit.Sys().(syscall.WaitStatus)
	if !ok || !status.Signaled() || status.Signal() != syscall.SIGKILL {
		t.Fatal("child termination was not SIGKILL")
	}
	if stderr.Len() != 0 {
		t.Fatal("child stderr:", stderr.String())
	}
	unchanged(t, filepath.Join(dir, "accounts"), fixed(t, last.FileHex, -1))
	s := open(t, dir, row, limits(f))
	defer s.Close()
	checkState(t, s, last.State)
	q, found, e := s.LookupRaw(fixed(t, last.RawHex, -1))
	if e != nil || !found || !reflect.DeepEqual(q, accountjournal.ReplayView(wantView(t, last.Replay))) {
		t.Fatal("ACKed transaction lost after actual process death")
	}
	t.Logf("real child pid %d: durable Submit returned -> parent observed ACK -> SIGKILL -> exact state/bytes reopen; physical power loss not tested", command.Process.Pid)
}
