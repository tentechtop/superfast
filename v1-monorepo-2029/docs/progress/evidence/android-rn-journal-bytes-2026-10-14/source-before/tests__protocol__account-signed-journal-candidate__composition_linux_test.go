//go:build linux && !android

package accountsignedjournal_test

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

	signedjournal "superfast.local/node/account-signed-journal-candidate"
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
	Scope              map[string]string `json:"scope"`
	Parameters         map[string]string `json:"parameters"`
	Accounts           []accountJSON     `json:"accounts"`
	FeeTotalLEHex      string            `json:"feeTotalLEHex"`
	Revision           string            `json:"revision"`
	NamespaceHex       string            `json:"namespaceHex"`
	BaseBootstrapIDHex string            `json:"baseBootstrapIDHex"`
	JournalIDHex       string            `json:"journalIDHex"`
	Meaning            string            `json:"meaning"`
	Trust              string            `json:"trust"`
	LocalDurable       *bool             `json:"localDurable"`
	Finalized          *bool             `json:"finalized"`
	ProductionAccepted *bool             `json:"productionAccepted"`
	FundsAuthorized    *bool             `json:"fundsAuthorized"`
}
type viewJSON struct {
	EnvelopeHex        string            `json:"envelopeHex"`
	RawHex             string            `json:"rawHex"`
	CandidateTxIDHex   string            `json:"candidateTxIDHex"`
	PublicKeyHex       string            `json:"publicKeyHex"`
	SigningDigestHex   string            `json:"signingDigestHex"`
	Scope              map[string]string `json:"scope"`
	Parameters         map[string]string `json:"parameters"`
	Revision           string            `json:"revision"`
	SenderAfter        accountJSON       `json:"senderAfter"`
	RecipientAfter     accountJSON       `json:"recipientAfter"`
	FeeDebitLEHex      string            `json:"feeDebitLEHex"`
	FeeTotalLEHex      string            `json:"feeTotalLEHex"`
	Meaning            string            `json:"meaning"`
	Trust              string            `json:"trust"`
	LocalDurable       *bool             `json:"localDurable"`
	CryptographicMatch *bool             `json:"cryptographicMatch"`
	Finalized          *bool             `json:"finalized"`
	ProductionAccepted *bool             `json:"productionAccepted"`
	FundsAuthorized    *bool             `json:"fundsAuthorized"`
}
type stepJSON struct {
	FixtureID   string    `json:"fixtureID"`
	EnvelopeHex string    `json:"envelopeHex"`
	PayloadHex  string    `json:"payloadHex"`
	FrameHex    string    `json:"frameHex"`
	DigestHex   string    `json:"digestHex"`
	FileHex     string    `json:"fileHex"`
	Submission  viewJSON  `json:"submission"`
	Replay      viewJSON  `json:"replay"`
	State       stateJSON `json:"state"`
}
type scenarioJSON struct {
	ID                 string     `json:"id"`
	NamespaceHex       string     `json:"namespaceHex"`
	Initial            stateJSON  `json:"initial"`
	BootstrapHex       string     `json:"bootstrapHex"`
	BaseBootstrapIDHex string     `json:"baseBootstrapIDHex"`
	JournalDomainHex   string     `json:"journalDomainHex"`
	JournalIDHex       string     `json:"journalIDHex"`
	HeaderHex          string     `json:"headerHex"`
	InitialState       stateJSON  `json:"initialState"`
	Steps              []stepJSON `json:"steps"`
}
type fixtureJSON struct {
	Format             string `json:"format"`
	Version            string `json:"version"`
	GeneratedAtUTC     string `json:"generatedAtUtc"`
	PublicTestDataOnly *bool  `json:"publicTestDataOnly"`
	Limits             struct {
		MaxPayloadBytes uint32 `json:"maxPayloadBytes"`
		MaxRecords      uint64 `json:"maxRecords"`
		MaxLogBytes     uint64 `json:"maxLogBytes"`
	} `json:"limits"`
	SourceInputs   []json.RawMessage `json:"sourceInputs"`
	Scenarios      []scenarioJSON    `json:"scenarios"`
	BootstrapCases []struct {
		ID                 string    `json:"id"`
		Initial            stateJSON `json:"initial"`
		NamespaceHex       string    `json:"namespaceHex"`
		BootstrapHex       string    `json:"bootstrapHex"`
		BaseBootstrapIDHex string    `json:"baseBootstrapIDHex"`
		JournalDomainHex   string    `json:"journalDomainHex"`
		JournalIDHex       string    `json:"journalIDHex"`
		HeaderHex          string    `json:"headerHex"`
		InitialState       stateJSON `json:"initialState"`
		Equivalent         *bool     `json:"equivalent"`
	} `json:"bootstrapCases"`
	ReplayCases []struct {
		ID        string `json:"id"`
		FileHex   string `json:"fileHex"`
		ErrorCode string `json:"errorCode"`
	} `json:"replayCases"`
	Competition struct {
		Initial            stateJSON  `json:"initial"`
		NamespaceHex       string     `json:"namespaceHex"`
		BootstrapHex       string     `json:"bootstrapHex"`
		BaseBootstrapIDHex string     `json:"baseBootstrapIDHex"`
		JournalDomainHex   string     `json:"journalDomainHex"`
		JournalIDHex       string     `json:"journalIDHex"`
		HeaderHex          string     `json:"headerHex"`
		InitialState       stateJSON  `json:"initialState"`
		Alternatives       []stepJSON `json:"alternatives"`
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
func wantState(t *testing.T, s stateJSON) signedjournal.StateView {
	t.Helper()
	d := given(t, s)
	return signedjournal.StateView{Scope: d.Scope, Parameters: d.Parameters, Accounts: d.Accounts, FeeTotalLE: d.FeeTotalLE, Revision: n64(t, s.Revision), Namespace: a32(t, s.NamespaceHex), BaseBootstrapID: a32(t, s.BaseBootstrapIDHex), JournalID: a32(t, s.JournalIDHex), Meaning: s.Meaning, Trust: s.Trust, LocalDurable: boolean(t, s.LocalDurable), Finalized: boolean(t, s.Finalized), ProductionAccepted: boolean(t, s.ProductionAccepted), FundsAuthorized: boolean(t, s.FundsAuthorized)}
}
func wantView(t *testing.T, w viewJSON) signedjournal.SubmissionView {
	t.Helper()
	context := given(t, stateJSON{Scope: w.Scope, Parameters: w.Parameters, FeeTotalLEHex: w.FeeTotalLEHex})
	var public [65]byte
	copy(public[:], fixed(t, w.PublicKeyHex, 65))
	return signedjournal.SubmissionView{Envelope: fixed(t, w.EnvelopeHex, -1), Raw: fixed(t, w.RawHex, -1), CandidateTxID: a32(t, w.CandidateTxIDHex), PublicKey: public, SigningDigest: a32(t, w.SigningDigestHex), Scope: context.Scope, Parameters: context.Parameters, Revision: n64(t, w.Revision), SenderAfter: parseAccount(t, w.SenderAfter), RecipientAfter: parseAccount(t, w.RecipientAfter), FeeDebitLE: a32(t, w.FeeDebitLEHex), FeeTotalLE: a32(t, w.FeeTotalLEHex), Meaning: w.Meaning, Trust: w.Trust, LocalDurable: boolean(t, w.LocalDurable), CryptographicMatch: boolean(t, w.CryptographicMatch), Finalized: boolean(t, w.Finalized), ProductionAccepted: boolean(t, w.ProductionAccepted), FundsAuthorized: boolean(t, w.FundsAuthorized)}
}
func fixture(t *testing.T) fixtureJSON {
	t.Helper()
	path := os.Getenv("SUPERFAST_SIGNED_JOURNAL_VECTORS")
	if path == "" {
		path = filepath.Join("..", "..", "vectors", "transactions", "signed-journal-v0.1.json")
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
	if data.Format != "superfast.f3.signed-journal-vectors.v1" || data.Version != "0.1.0" || !boolean(t, data.PublicTestDataOnly) || len(data.Scenarios) != 2 || len(data.BootstrapCases) != 5 || len(data.ReplayCases) != 12 || len(data.Competition.Alternatives) != 2 {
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
	var e *signedjournal.Error
	if !errors.As(err, &e) || e.Code != expected || err.Error() != "accountsignedjournal: "+expected {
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
func checkState(t *testing.T, s *signedjournal.Store, expected stateJSON) {
	t.Helper()
	actual, err := s.Snapshot()
	if err != nil || !reflect.DeepEqual(actual, wantState(t, expected)) {
		t.Fatalf("complete independent state mismatch: %v", err)
	}
}
func emptyReceipt(t *testing.T, r signedjournal.Receipt) {
	t.Helper()
	v, err := r.View()
	code(t, err, "RECEIPT")
	if !reflect.DeepEqual(v, signedjournal.SubmissionView{}) {
		t.Fatal("failure leaked nonzero receipt data")
	}
}
func open(t *testing.T, directory string, row scenarioJSON, l durablelog.Limits) *signedjournal.Store {
	t.Helper()
	s, err := signedjournal.OpenDevelopment(directory, "accounts", a32(t, row.NamespaceHex), given(t, row.Initial), l)
	if err != nil || s == nil {
		t.Fatalf("new journal open: %v", err)
	}
	return s
}

func TestSignedFileStateReceiptAndReplay(t *testing.T) {
	f := fixture(t)
	for _, row := range f.Scenarios {
		t.Run(row.ID, func(t *testing.T) {
			dir := privateDirectory(t)
			path := filepath.Join(dir, "accounts")
			input := given(t, row.Initial)
			s, e := signedjournal.OpenDevelopment(dir, "accounts", a32(t, row.NamespaceHex), input, limits(f))
			if e != nil {
				t.Fatal(e)
			}
			defer s.Close()
			input.Accounts[0].BalanceLE[0] ^= 1 // Given account slice must not remain live.
			checkState(t, s, row.InitialState)
			unchanged(t, path, fixed(t, row.HeaderHex, -1))
			for _, step := range row.Steps {
				body := fixed(t, step.EnvelopeHex, -1)
				r, e := s.SubmitEnvelope(body)
				if e != nil {
					t.Fatal(e)
				}
				body[0] ^= 1
				v, e := r.View()
				if e != nil || !reflect.DeepEqual(v, wantView(t, step.Submission)) {
					t.Fatal("full signed submission view mismatch")
				}
				v.Envelope[0] ^= 1
				v.Raw[0] ^= 1
				v, e = r.View()
				if e != nil || !reflect.DeepEqual(v, wantView(t, step.Submission)) {
					t.Fatal("signed receipt aliases caller data")
				}
				q, found, e := s.LookupEnvelope(fixed(t, step.EnvelopeHex, -1))
				if e != nil || !found || !reflect.DeepEqual(q, signedjournal.ReplayView(wantView(t, step.Replay))) {
					t.Fatal("full signed replay view mismatch")
				}
				q.Envelope[0] ^= 1
				q.Raw[0] ^= 1
				checkState(t, s, step.State)
				state, _ := s.Snapshot()
				state.Accounts[0].BalanceLE[0] ^= 1
				checkState(t, s, step.State)
				unchanged(t, path, fixed(t, step.FileHex, -1))
				r, e = s.SubmitEnvelope(fixed(t, step.EnvelopeHex, -1))
				code(t, e, "DUPLICATE_ENVELOPE")
				emptyReceipt(t, r)
				checkState(t, s, step.State)
				unchanged(t, path, fixed(t, step.FileHex, -1))
			}
			last := row.Steps[len(row.Steps)-1]
			if e := s.Close(); e != nil {
				t.Fatal(e)
			}
			reopened := open(t, dir, row, limits(f))
			defer reopened.Close()
			checkState(t, reopened, last.State)
			for _, step := range row.Steps {
				q, found, e := reopened.LookupEnvelope(fixed(t, step.EnvelopeHex, -1))
				if e != nil || !found || !reflect.DeepEqual(q, signedjournal.ReplayView(wantView(t, step.Replay))) {
					t.Fatal("reopen did not recover complete signed input and identity")
				}
			}
			unchanged(t, path, fixed(t, last.FileHex, -1))
			if row.ID == "close-reopen-permanent-nonce-generation" {
				obsolete := f.Scenarios[0].Steps[0].EnvelopeHex
				r, e := reopened.SubmitEnvelope(fixed(t, obsolete, -1))
				code(t, e, "EXECUTION_LEDGER_PLAN_SCOPE_MISMATCH")
				emptyReceipt(t, r)
				checkState(t, reopened, last.State)
				unchanged(t, path, fixed(t, last.FileHex, -1))
			}
		})
	}
}

func TestSignedBootstrapDomainAndReplayRefusals(t *testing.T) {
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
			if sha256.Sum256(fixed(t, tc.BootstrapHex, -1)) != a32(t, tc.BaseBootstrapIDHex) {
				t.Fatal("independent base bootstrap mismatch")
			}
			domain := fixed(t, tc.JournalDomainHex, 44)
			if string(domain[:8]) != "SFASJID1" || !bytes.Equal(domain[8:12], []byte{1, 0, 1, 0}) || sha256.Sum256(domain) != a32(t, tc.JournalIDHex) {
				t.Fatal("signed domain format/suite binding")
			}
			store, e := signedjournal.OpenDevelopment(dir, "accounts", a32(t, tc.NamespaceHex), given(t, tc.Initial), limits(f))
			if boolean(t, tc.Equivalent) {
				if e != nil || store == nil {
					t.Fatal("equivalent complete bootstrap failed")
				}
				checkState(t, store, tc.InitialState)
				if e := store.Close(); e != nil {
					t.Fatal(e)
				}
			} else {
				if store != nil {
					store.Close()
					t.Fatal("different complete bootstrap opened")
				}
				code(t, e, "LOG_HEADER")
			}
			unchanged(t, path, fixed(t, base.HeaderHex, -1))
		})
	}
	for _, tc := range f.ReplayCases {
		t.Run(tc.ID, func(t *testing.T) {
			dir := privateDirectory(t)
			path := filepath.Join(dir, "accounts")
			data := fixed(t, tc.FileHex, -1)
			if e := os.WriteFile(path, data, 0600); e != nil {
				t.Fatal(e)
			}
			store, e := signedjournal.OpenDevelopment(dir, "accounts", a32(t, base.NamespaceHex), given(t, base.Initial), limits(f))
			if store != nil {
				store.Close()
				t.Fatal("invalid signed history published a prefix state")
			}
			code(t, e, tc.ErrorCode)
			unchanged(t, path, data)
			info, e := os.Stat(path)
			if e != nil || info.Mode().Perm() != 0600 {
				t.Fatal("replay repaired file metadata")
			}
		})
	}
}

func TestSignedRejectionsBeforeIOAndUsableBudgets(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[0]
	dir := privateDirectory(t)
	path := filepath.Join(dir, "accounts")
	s := open(t, dir, row, limits(f))
	defer s.Close()
	bad := fixed(t, row.Steps[0].EnvelopeHex, -1)
	clear(bad[len(bad)-65 : len(bad)-33])
	for _, tc := range []struct {
		data []byte
		code string
	}{{bad, "PROOF_R_RANGE"}, {make([]byte, 399), "ENVELOPE_LIMIT"}, {fixed(t, row.Steps[0].Submission.RawHex, -1), "PROOF_DOMAIN"}} {
		r, e := s.SubmitEnvelope(tc.data)
		code(t, e, tc.code)
		emptyReceipt(t, r)
		checkState(t, s, row.InitialState)
		unchanged(t, path, fixed(t, row.HeaderHex, -1))
	}
	q, found, e := s.LookupEnvelope(fixed(t, f.Competition.Alternatives[1].EnvelopeHex, -1))
	if e != nil || found || !reflect.DeepEqual(q, signedjournal.ReplayView{}) {
		t.Fatal("unsubmitted valid envelope invented history")
	}
	for _, kind := range []string{"payload", "records", "file"} {
		t.Run(kind, func(t *testing.T) {
			d := privateDirectory(t)
			l := limits(f)
			if kind == "payload" {
				l.MaxPayloadBytes = 451
			}
			if kind == "records" {
				l.MaxRecords = 1
			}
			if kind == "file" {
				l.MaxLogBytes = 138 + 90 + 420
			}
			store := open(t, d, row, l)
			defer store.Close()
			target := row.Steps[0]
			if kind == "records" {
				if _, e := store.SubmitEnvelope(fixed(t, target.EnvelopeHex, -1)); e != nil {
					t.Fatal(e)
				}
				target = row.Steps[1]
			}
			r, e := store.SubmitEnvelope(fixed(t, target.EnvelopeHex, -1))
			code(t, e, "LOG_LIMIT")
			emptyReceipt(t, r)
			if kind == "records" {
				checkState(t, store, row.Steps[0].State)
				unchanged(t, filepath.Join(d, "accounts"), fixed(t, row.Steps[0].FileHex, -1))
			} else {
				checkState(t, store, row.InitialState)
				unchanged(t, filepath.Join(d, "accounts"), fixed(t, row.HeaderHex, -1))
				closing := f.Scenarios[1].Steps[0]
				r, e = store.SubmitEnvelope(fixed(t, closing.EnvelopeHex, -1))
				if e != nil {
					t.Fatal("legitimate smaller close cannot follow a writing-before-IO limit refusal", e)
				}
				v, e := r.View()
				if e != nil || !reflect.DeepEqual(v, wantView(t, closing.Submission)) {
					t.Fatal("limited close view mismatch")
				}
				checkState(t, store, closing.State)
			}
		})
	}
}

func TestSignedSameNonceCompetitionAndSharedClose(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[0]
	dir := privateDirectory(t)
	s := open(t, dir, row, limits(f))
	defer s.Close()
	copyWrapper := *s
	inputs := [2][]byte{fixed(t, f.Competition.Alternatives[0].EnvelopeHex, -1), fixed(t, f.Competition.Alternatives[1].EnvelopeHex, -1)}
	var receipts [2]signedjournal.Receipt
	var errs [2]error
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			<-start
			if i == 0 {
				receipts[i], errs[i] = s.SubmitEnvelope(inputs[i])
			} else {
				receipts[i], errs[i] = copyWrapper.SubmitEnvelope(inputs[i])
			}
		}(i)
	}
	close(start)
	wg.Wait()
	winner := -1
	for i, e := range errs {
		if e == nil {
			if winner >= 0 {
				t.Fatal("different candidate ID reused a permanent nonce")
			}
			winner = i
			v, e := receipts[i].View()
			if e != nil || !reflect.DeepEqual(v, wantView(t, f.Competition.Alternatives[i].Submission)) {
				t.Fatal("competition winner differs from fixed facts")
			}
		} else {
			code(t, e, "EXECUTION_LEDGER_PLAN_SCOPE_MISMATCH")
			emptyReceipt(t, receipts[i])
		}
	}
	if winner < 0 {
		t.Fatal("both valid competitors failed")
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
	if !reflect.DeepEqual(v, signedjournal.StateView{}) {
		t.Fatal("closed shared wrapper exposed state")
	}
	q, found, e := s.LookupEnvelope(inputs[winner])
	code(t, e, "CLOSED")
	if found || !reflect.DeepEqual(q, signedjournal.ReplayView{}) {
		t.Fatal("closed shared wrapper exposed history")
	}
	r, e := s.SubmitEnvelope(inputs[winner])
	code(t, e, "CLOSED")
	emptyReceipt(t, r)
	live, e := receipts[winner].View()
	if e != nil || !reflect.DeepEqual(live, wantView(t, want.Submission)) {
		t.Fatal("closing changed past receipt fact")
	}
}

func TestSignedGuardFailurePoisonsCopiesWithoutASecondWrite(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[0]
	dir := privateDirectory(t)
	path := filepath.Join(dir, "accounts")
	s := open(t, dir, row, limits(f))
	defer s.Close()
	copyWrapper := *s
	first, e := s.SubmitEnvelope(fixed(t, row.Steps[0].EnvelopeHex, -1))
	if e != nil {
		t.Fatal(e)
	}
	if e := os.Chmod(path, 0640); e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { _ = os.Chmod(path, 0600) })
	r, e := copyWrapper.SubmitEnvelope(fixed(t, row.Steps[1].EnvelopeHex, -1))
	code(t, e, "LOG_PATH")
	emptyReceipt(t, r)
	unchanged(t, path, fixed(t, row.Steps[0].FileHex, -1))
	if e := os.Chmod(path, 0600); e != nil {
		t.Fatal(e)
	}
	for _, wrapper := range []*signedjournal.Store{s, &copyWrapper} {
		v, e := wrapper.Snapshot()
		code(t, e, "POISONED")
		if !reflect.DeepEqual(v, signedjournal.StateView{}) {
			t.Fatal("poison returned current state")
		}
		q, found, e := wrapper.LookupEnvelope(fixed(t, row.Steps[0].EnvelopeHex, -1))
		code(t, e, "POISONED")
		if found || !reflect.DeepEqual(q, signedjournal.ReplayView{}) {
			t.Fatal("poison returned replay view")
		}
		r, e := wrapper.SubmitEnvelope(fixed(t, row.Steps[1].EnvelopeHex, -1))
		code(t, e, "POISONED")
		emptyReceipt(t, r)
	}
	past, e := first.View()
	if e != nil || !reflect.DeepEqual(past, wantView(t, row.Steps[0].Submission)) {
		t.Fatal("poison altered an actual earlier ACK")
	}
	unchanged(t, path, fixed(t, row.Steps[0].FileHex, -1))
}

// The normal invocation has no behavior here. A separate child process emits
// its ACK only after complete signed SubmitEnvelope and Receipt.View returned.
func TestSignedJournalChildProcess(t *testing.T) {
	if os.Getenv("SUPERFAST_SIGNED_JOURNAL_CHILD") != "append" {
		return
	}
	f := fixture(t)
	row := f.Scenarios[1]
	dir := os.Getenv("SUPERFAST_SIGNED_JOURNAL_CHILD_DIRECTORY")
	s := open(t, dir, row, limits(f))
	var last signedjournal.SubmissionView
	for _, step := range row.Steps {
		r, e := s.SubmitEnvelope(fixed(t, step.EnvelopeHex, -1))
		if e != nil {
			fmt.Fprintln(os.Stderr, e)
			os.Exit(2)
		}
		last, e = r.View()
		if e != nil || !reflect.DeepEqual(last, wantView(t, step.Submission)) {
			fmt.Fprintln(os.Stderr, "child full receipt mismatch")
			os.Exit(2)
		}
	}
	line, e := json.Marshal(struct {
		Revision         uint64 `json:"revision"`
		CandidateTxIDHex string `json:"candidateTxIDHex"`
	}{last.Revision, hex.EncodeToString(last.CandidateTxID[:])})
	if e != nil {
		os.Exit(2)
	}
	if _, e := fmt.Fprintln(os.Stdout, string(line)); e != nil {
		os.Exit(2)
	}
	for {
		time.Sleep(time.Hour)
	} // no Close or graceful-exit flush
}

func TestSignedDurableACKThenRealSIGKILLAndReopen(t *testing.T) {
	f := fixture(t)
	row := f.Scenarios[1]
	dir := privateDirectory(t)
	executable, e := os.Executable()
	if e != nil {
		t.Fatal(e)
	}
	command := exec.Command(executable, "-test.run=^TestSignedJournalChildProcess$", "-test.timeout=30s")
	command.Env = append(os.Environ(), "SUPERFAST_SIGNED_JOURNAL_CHILD=append", "SUPERFAST_SIGNED_JOURNAL_CHILD_DIRECTORY="+dir)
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
		line, e := bufio.NewReader(stdout).ReadString('\n')
		if e != nil {
			ready <- ""
		} else {
			ready <- line
		}
	}()
	var line string
	select {
	case line = <-ready:
	case <-time.After(10 * time.Second):
		t.Fatal("child did not acknowledge synchronous signed submission")
	}
	var ack struct {
		Revision         uint64 `json:"revision"`
		CandidateTxIDHex string `json:"candidateTxIDHex"`
	}
	last := row.Steps[len(row.Steps)-1]
	if e := json.Unmarshal([]byte(line), &ack); e != nil || ack.Revision != n64(t, last.State.Revision) || ack.CandidateTxIDHex != last.Submission.CandidateTxIDHex {
		t.Fatal("child ACK differs from fixed complete signed operation")
	}
	if e := command.Process.Kill(); e != nil {
		t.Fatal(e)
	}
	e = command.Wait()
	waited = true
	var exit *exec.ExitError
	if !errors.As(e, &exit) {
		t.Fatal("child did not die by signal")
	}
	status, ok := exit.Sys().(syscall.WaitStatus)
	if !ok || !status.Signaled() || status.Signal() != syscall.SIGKILL {
		t.Fatal("child did not terminate through actual SIGKILL")
	}
	if stderr.Len() != 0 {
		t.Fatal("child stderr", stderr.String())
	}
	unchanged(t, filepath.Join(dir, "accounts"), fixed(t, last.FileHex, -1))
	s := open(t, dir, row, limits(f))
	defer s.Close()
	checkState(t, s, last.State)
	for _, step := range row.Steps {
		q, found, e := s.LookupEnvelope(fixed(t, step.EnvelopeHex, -1))
		if e != nil || !found || !reflect.DeepEqual(q, signedjournal.ReplayView(wantView(t, step.Replay))) {
			t.Fatal("ACKed complete envelope/identity lost after real process death")
		}
	}
	t.Logf("real child pid %d: returned signed durable ACK -> SIGKILL -> exact signed file and permanent sequences restored; physical power loss not tested", command.Process.Pid)
}
