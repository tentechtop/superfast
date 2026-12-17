package accountexecution

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"reflect"
	"strconv"
	"sync"
	"testing"

	accountproof "superfast.local/node/account-proof-candidate"
	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/keyidentity"
)

type jsonScope struct {
	NetworkIDHex   string `json:"networkIDHex"`
	ChainIDLEHex   string `json:"chainIDLEHex"`
	GenesisHashHex string `json:"genesisHashHex"`
	RulesDigestHex string `json:"rulesDigestHex"`
	Height         string `json:"height"`
}

type jsonParameters struct {
	MinimumBalanceLEHex string `json:"minimumBalanceLEHex"`
	MaxValidSpan        string `json:"maxValidSpan"`
	MaxTxUnits          string `json:"maxTxUnits"`
	TransferUnits       string `json:"transferUnits"`
	CloseUnits          string `json:"closeUnits"`
	UnitPriceLEHex      string `json:"unitPriceLEHex"`
}

type jsonAccount struct {
	AddressHex   string `json:"addressHex"`
	Category     uint8  `json:"category"`
	Presence     uint8  `json:"presence"`
	BalanceLEHex string `json:"balanceLEHex"`
	NextNonce    string `json:"nextNonce"`
	Generation   string `json:"generation"`
}

type jsonState struct {
	ID            string         `json:"id,omitempty"`
	Scope         jsonScope      `json:"scope"`
	Parameters    jsonParameters `json:"parameters"`
	Accounts      []jsonAccount  `json:"accounts"`
	FeeTotalLEHex string         `json:"feeTotalLEHex"`
	Revision      string         `json:"revision"`
}

type signedFixture struct {
	ID                 string          `json:"id"`
	PublicTestDataOnly bool            `json:"publicTestDataOnly"`
	PublicTestScalar   string          `json:"publicTestScalar"`
	EnvelopeHex        string          `json:"envelopeHex"`
	RawHex             string          `json:"rawHex"`
	PublicKeyHex       string          `json:"publicKeyHex"`
	AddressHex         string          `json:"addressHex"`
	SignatureHex       string          `json:"signatureHex"`
	SigningDigestHex   string          `json:"signingDigestHex"`
	CandidateTxIDHex   string          `json:"candidateTxIDHex"`
	GivenStateID       string          `json:"semanticallyLegalUnderGivenStateID"`
	Projection         json.RawMessage `json:"candidateProjection"`
	clientEnvelopeHex  string
}

type operation struct {
	Action           string         `json:"action"`
	Handle           string         `json:"handle"`
	FixtureID        string         `json:"fixtureID"`
	EnvelopeHex      *string        `json:"envelopeHex"`
	MaxEnvelopeBytes *int           `json:"maxEnvelopeBytes"`
	Scope            jsonScope      `json:"scope"`
	Parameters       jsonParameters `json:"parameters"`
	Expected         struct {
		OK        bool            `json:"ok"`
		ErrorCode *string         `json:"errorCode"`
		State     json.RawMessage `json:"state"`
		Snapshot  json.RawMessage `json:"snapshot"`
		Receipt   json.RawMessage `json:"receipt"`
	} `json:"expected"`
}

type executionCase struct {
	ID         string      `json:"id"`
	Initial    jsonState   `json:"initial"`
	Operations []operation `json:"operations"`
}

type executionCorpus struct {
	Format             string          `json:"format"`
	Version            string          `json:"version"`
	PublicTestDataOnly bool            `json:"publicTestDataOnly"`
	ProductionSigner   bool            `json:"productionSigner"`
	FundsAuthorized    bool            `json:"fundsAuthorized"`
	Durable            bool            `json:"durable"`
	Finalized          bool            `json:"finalized"`
	Fixtures           []signedFixture `json:"fixtures"`
	GivenStates        []jsonState     `json:"givenStates"`
	Cases              []executionCase `json:"cases"`
}

func readJSON(t *testing.T, path string, target any) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal("public execution fixture read failed")
	}
	if err := json.Unmarshal(data, target); err != nil {
		t.Fatal("public execution fixture JSON failed")
	}
}

func hexBytes(t *testing.T, value string) []byte {
	t.Helper()
	result, err := hex.DecodeString(value)
	if err != nil {
		t.Fatal("public execution fixture hex failed")
	}
	return result
}

func fixed32(t *testing.T, value string) (result [32]byte) {
	t.Helper()
	decoded := hexBytes(t, value)
	if len(decoded) != 32 {
		t.Fatal("public execution 32-byte fact width failed")
	}
	copy(result[:], decoded)
	return
}

func fixed20(t *testing.T, value string) (result [20]byte) {
	t.Helper()
	decoded := hexBytes(t, value)
	if len(decoded) != 20 {
		t.Fatal("public execution address fact width failed")
	}
	copy(result[:], decoded)
	return
}

func u64(t *testing.T, value string) uint64 {
	t.Helper()
	result, err := strconv.ParseUint(value, 10, 64)
	if err != nil || strconv.FormatUint(result, 10) != value {
		t.Fatal("public execution u64 fact failed")
	}
	return result
}

func (s jsonScope) value(t *testing.T) accountplan.Scope {
	return accountplan.Scope{
		Network:     keyidentity.NetworkContext{NetworkID: fixed32(t, s.NetworkIDHex), ChainIDLE: fixed32(t, s.ChainIDLEHex), GenesisHash: fixed32(t, s.GenesisHashHex)},
		RulesDigest: fixed32(t, s.RulesDigestHex), Height: u64(t, s.Height),
	}
}

func (p jsonParameters) value(t *testing.T) accountplan.Parameters {
	return accountplan.Parameters{MinimumBalanceLE: fixed32(t, p.MinimumBalanceLEHex), MaxValidSpan: u64(t, p.MaxValidSpan),
		MaxTxUnits: u64(t, p.MaxTxUnits), TransferUnits: u64(t, p.TransferUnits), CloseUnits: u64(t, p.CloseUnits), UnitPriceLE: fixed32(t, p.UnitPriceLEHex)}
}

func (a jsonAccount) value(t *testing.T) accountplan.Account {
	return accountplan.Account{Address: fixed20(t, a.AddressHex), Category: a.Category, Presence: a.Presence,
		BalanceLE: fixed32(t, a.BalanceLEHex), NextNonce: u64(t, a.NextNonce), Generation: u64(t, a.Generation)}
}

func (s jsonState) value(t *testing.T) accountledger.DevelopmentState {
	accounts := make([]accountplan.Account, len(s.Accounts))
	for index, account := range s.Accounts {
		accounts[index] = account.value(t)
	}
	return accountledger.DevelopmentState{Scope: s.Scope.value(t), Parameters: s.Parameters.value(t), Accounts: accounts, FeeTotalLE: fixed32(t, s.FeeTotalLEHex)}
}

func scopeView(s accountplan.Scope) jsonScope {
	return jsonScope{hex.EncodeToString(s.Network.NetworkID[:]), hex.EncodeToString(s.Network.ChainIDLE[:]), hex.EncodeToString(s.Network.GenesisHash[:]), hex.EncodeToString(s.RulesDigest[:]), strconv.FormatUint(s.Height, 10)}
}

func parametersView(p accountplan.Parameters) jsonParameters {
	return jsonParameters{hex.EncodeToString(p.MinimumBalanceLE[:]), strconv.FormatUint(p.MaxValidSpan, 10), strconv.FormatUint(p.MaxTxUnits, 10), strconv.FormatUint(p.TransferUnits, 10), strconv.FormatUint(p.CloseUnits, 10), hex.EncodeToString(p.UnitPriceLE[:])}
}

func accountView(a accountplan.Account) jsonAccount {
	return jsonAccount{hex.EncodeToString(a.Address[:]), a.Category, a.Presence, hex.EncodeToString(a.BalanceLE[:]), strconv.FormatUint(a.NextNonce, 10), strconv.FormatUint(a.Generation, 10)}
}

func stateView(s accountledger.StateSnapshot) jsonState {
	accounts := make([]jsonAccount, len(s.Accounts))
	for index, account := range s.Accounts {
		accounts[index] = accountView(account)
	}
	return jsonState{Scope: scopeView(s.Scope), Parameters: parametersView(s.Parameters), Accounts: accounts, FeeTotalLEHex: hex.EncodeToString(s.FeeTotalLE[:]), Revision: strconv.FormatUint(s.Revision, 10)}
}

func projectionView(p accountplan.Projection) map[string]any {
	return map[string]any{
		"rawHex": hex.EncodeToString(p.Raw), "scope": scopeView(p.Scope), "parameters": parametersView(p.Parameters),
		"senderBefore": accountView(p.SenderBefore), "senderAfter": accountView(p.SenderAfter), "recipientBefore": accountView(p.RecipientBefore), "recipientAfter": accountView(p.RecipientAfter),
		"senderClassBefore": p.SenderClassBefore, "senderClassAfter": p.SenderClassAfter, "recipientClassBefore": p.RecipientClassBefore, "recipientClassAfter": p.RecipientClassAfter,
		"unitsCharged": strconv.FormatUint(p.UnitsCharged, 10), "feeDebitLEHex": hex.EncodeToString(p.FeeDebitLE[:]), "transferredLEHex": hex.EncodeToString(p.TransferredLE[:]),
		"meaning": p.Meaning, "trust": p.Trust, "applied": p.Applied, "signatureVerified": p.SignatureVerified,
	}
}

func preparedView(s PreparedSnapshot) map[string]any {
	return map[string]any{"envelopeHex": hex.EncodeToString(s.Envelope), "rawHex": hex.EncodeToString(s.Raw), "candidateTxIDHex": hex.EncodeToString(s.CandidateTxID[:]),
		"publicKeyHex": hex.EncodeToString(s.PublicKey[:]), "signingDigestHex": hex.EncodeToString(s.SigningDigest[:]), "projection": projectionView(s.Projection), "cryptographicMatch": s.CryptographicMatch}
}

func receiptView(r DevelopmentReceipt) map[string]any {
	return map[string]any{"envelopeHex": hex.EncodeToString(r.Envelope), "rawHex": hex.EncodeToString(r.Raw), "candidateTxIDHex": hex.EncodeToString(r.CandidateTxID[:]),
		"publicKeyHex": hex.EncodeToString(r.PublicKey[:]), "signingDigestHex": hex.EncodeToString(r.SigningDigest[:]), "scope": scopeView(r.Scope), "parameters": parametersView(r.Parameters),
		"senderAfter": accountView(r.SenderAfter), "recipientAfter": accountView(r.RecipientAfter), "feeDebitLEHex": hex.EncodeToString(r.FeeDebitLE[:]), "feeTotalLEHex": hex.EncodeToString(r.FeeTotalLE[:]),
		"revision": strconv.FormatUint(r.Revision, 10), "cryptographicMatch": r.CryptographicMatch, "localCommitted": r.LocalCommitted, "trust": r.Trust,
		"durable": r.Durable, "finalized": r.Finalized, "productionAccepted": r.ProductionAccepted, "fundsAuthorized": r.FundsAuthorized}
}

func equalJSON(t *testing.T, actual any, expected json.RawMessage) {
	t.Helper()
	serialized, err := json.Marshal(actual)
	if err != nil {
		t.Fatal("public execution output serialization failed")
	}
	var got, want any
	if json.Unmarshal(serialized, &got) != nil || json.Unmarshal(expected, &want) != nil || !reflect.DeepEqual(got, want) {
		t.Fatal("complete independent execution fact differs")
	}
}

func loadCorpus(t *testing.T) executionCorpus {
	t.Helper()
	var corpus executionCorpus
	readJSON(t, "../../vectors/transactions/signed-account-execution-v0.1.json", &corpus)
	if corpus.Format != "superfast.f3.signed-account-execution-vectors.v1" || corpus.Version != "0.1.0" || !corpus.PublicTestDataOnly ||
		corpus.ProductionSigner || corpus.FundsAuthorized || corpus.Durable || corpus.Finalized || len(corpus.Fixtures) != 6 || len(corpus.Cases) != 31 {
		t.Fatal("public execution corpus metadata failed")
	}
	seen := make(map[string]bool)
	for _, fixture := range corpus.Fixtures {
		if fixture.ID == "" || seen[fixture.ID] || !fixture.PublicTestDataOnly || (fixture.PublicTestScalar != "1" && fixture.PublicTestScalar != "2") {
			t.Fatal("public signed fixture identity failed")
		}
		seen[fixture.ID] = true
	}
	if path := os.Getenv("SUPERFAST_SIGNED_EXECUTION_PACKETS"); path != "" {
		var packets struct {
			Format  string `json:"format"`
			Packets []struct {
				FixtureID   string `json:"fixtureID"`
				EnvelopeHex string `json:"envelopeHex"`
			} `json:"packets"`
		}
		readJSON(t, path, &packets)
		if packets.Format != "superfast.f2f3.signed-account-client-packets.v1" || len(packets.Packets) != len(corpus.Fixtures) {
			t.Fatal("actual client packet metadata failed")
		}
		byID := make(map[string]string)
		for _, packet := range packets.Packets {
			if !seen[packet.FixtureID] || byID[packet.FixtureID] != "" {
				t.Fatal("actual client packet is extra or duplicated")
			}
			byID[packet.FixtureID] = packet.EnvelopeHex
		}
		for index := range corpus.Fixtures {
			fixture := &corpus.Fixtures[index]
			if byID[fixture.ID] != fixture.EnvelopeHex {
				t.Fatal("actual client complete envelope differs from independent fact")
			}
			fixture.clientEnvelopeHex = byID[fixture.ID]
		}
	}
	return corpus
}

func fixtureMap(corpus executionCorpus) map[string]signedFixture {
	result := make(map[string]signedFixture)
	for _, fixture := range corpus.Fixtures {
		result[fixture.ID] = fixture
	}
	return result
}

func fixtureEnvelope(t *testing.T, fixture signedFixture) []byte {
	t.Helper()
	if fixture.clientEnvelopeHex != "" {
		return hexBytes(t, fixture.clientEnvelopeHex)
	}
	return hexBytes(t, fixture.EnvelopeHex)
}

func operationEnvelope(t *testing.T, op operation, fixtures map[string]signedFixture) []byte {
	t.Helper()
	if op.FixtureID != "" {
		fixture, ok := fixtures[op.FixtureID]
		if !ok {
			t.Fatal("operation references missing signed fixture")
		}
		if op.EnvelopeHex == nil || *op.EnvelopeHex == fixture.EnvelopeHex {
			return fixtureEnvelope(t, fixture)
		}
	}
	if op.EnvelopeHex == nil {
		t.Fatal("operation has no explicit envelope")
	}
	return hexBytes(t, *op.EnvelopeHex)
}

func snapshot(t *testing.T, executor *Executor) accountledger.StateSnapshot {
	t.Helper()
	state, ok := executor.Snapshot()
	if !ok || state.Trust != "unverified_development_state" || state.Durable {
		t.Fatal("owned development snapshot meaning differs")
	}
	return state
}

func expectError(t *testing.T, err error, code string) {
	t.Helper()
	var failure *Error
	if !errors.As(err, &failure) || failure.Code != code || err.Error() != "accountexecution: "+code {
		t.Fatalf("fixed execution refusal mismatch: want %s", code)
	}
}

func requireZeroReceipt(t *testing.T, receipt DevelopmentReceipt) {
	t.Helper()
	if !reflect.DeepEqual(receipt, DevelopmentReceipt{}) {
		t.Fatal("failure retained a nonzero receipt")
	}
}

func baseFixture(t *testing.T) (executionCorpus, signedFixture, accountledger.DevelopmentState) {
	t.Helper()
	corpus := loadCorpus(t)
	fixture := fixtureMap(corpus)["transfer-first"]
	for _, given := range corpus.GivenStates {
		if given.ID == fixture.GivenStateID {
			return corpus, fixture, given.value(t)
		}
	}
	t.Fatal("initial public development state missing")
	return executionCorpus{}, signedFixture{}, accountledger.DevelopmentState{}
}

func newExecutor(t *testing.T, given accountledger.DevelopmentState) *Executor {
	t.Helper()
	executor, err := NewDevelopmentExecutor(given)
	if err != nil || executor == nil {
		t.Fatal("public development executor initialization failed")
	}
	return executor
}

func TestActualClientOrIndependentSignedFixtures(t *testing.T) {
	corpus := loadCorpus(t)
	givens := make(map[string]jsonState)
	for _, given := range corpus.GivenStates {
		givens[given.ID] = given
	}
	for _, fixture := range corpus.Fixtures {
		t.Run(fixture.ID, func(t *testing.T) {
			given, ok := givens[fixture.GivenStateID]
			if !ok {
				t.Fatal("signed fixture development state missing")
			}
			executor := newExecutor(t, given.value(t))
			envelope := fixtureEnvelope(t, fixture)
			handle, err := executor.PrepareEnvelope(envelope, accountproof.DefaultLimits())
			if err != nil {
				t.Fatal("real signed fixture did not prepare")
			}
			view, err := executor.Inspect(handle)
			if err != nil || !view.CryptographicMatch || hex.EncodeToString(view.Envelope) != fixture.EnvelopeHex || hex.EncodeToString(view.Raw) != fixture.RawHex ||
				hex.EncodeToString(view.PublicKey[:]) != fixture.PublicKeyHex || hex.EncodeToString(view.SigningDigest[:]) != fixture.SigningDigestHex || hex.EncodeToString(view.CandidateTxID[:]) != fixture.CandidateTxIDHex ||
				hex.EncodeToString(view.Projection.SenderBefore.Address[:]) != fixture.AddressHex || hex.EncodeToString(view.Envelope[len(view.Envelope)-65:]) != fixture.SignatureHex {
				t.Fatal("complete signed public identity facts differ")
			}
			equalJSON(t, projectionView(view.Projection), fixture.Projection)
			if fixture.clientEnvelopeHex != "" {
				t.Logf("CLIENT_PACKET_USED fixtureID=%s actualClientInput=true", fixture.ID)
			}
			output, _ := json.Marshal(preparedView(view))
			t.Logf("SIGNED_FIXTURE_PUBLIC_FACT fixtureID=%s actualClientInput=%t %s", fixture.ID, fixture.clientEnvelopeHex != "", output)
		})
	}
}

func TestIndependentSignedExecutionScenarios(t *testing.T) {
	corpus := loadCorpus(t)
	fixtures := fixtureMap(corpus)
	operations, receipts := 0, 0
	for _, scenario := range corpus.Cases {
		t.Run(scenario.ID, func(t *testing.T) {
			if scenario.Initial.Revision != "0" {
				t.Fatal("new owned store must start at local revision zero")
			}
			executor := newExecutor(t, scenario.Initial.value(t))
			handles := make(map[string]PreparedEnvelope)
			for index, op := range scenario.Operations {
				operations++
				before := snapshot(t, executor)
				var err error
				var prepared PreparedEnvelope
				var inspected PreparedSnapshot
				var committed DevelopmentReceipt
				var actualSnapshot, actualReceipt any
				switch op.Action {
				case "prepare":
					limits := accountproof.DefaultLimits()
					if op.MaxEnvelopeBytes != nil {
						limits.MaxEnvelopeBytes = *op.MaxEnvelopeBytes
					}
					envelope := operationEnvelope(t, op, fixtures)
					original := bytes.Clone(envelope)
					prepared, err = executor.PrepareEnvelope(envelope, limits)
					if !bytes.Equal(envelope, original) {
						t.Fatal("prepare changed caller envelope")
					}
					if err == nil {
						handles[op.Handle] = prepared
					} else if prepared != (PreparedEnvelope{}) {
						t.Fatal("prepare failure retained a handle")
					}
				case "inspect":
					inspected, err = executor.Inspect(handles[op.Handle])
					if err == nil {
						actualSnapshot = preparedView(inspected)
					} else if !reflect.DeepEqual(inspected, PreparedSnapshot{}) {
						t.Fatal("inspect failure retained a snapshot")
					}
				case "commit":
					envelope := operationEnvelope(t, op, fixtures)
					original := bytes.Clone(envelope)
					committed, err = executor.CommitEnvelope(handles[op.Handle], envelope)
					if !bytes.Equal(envelope, original) {
						t.Fatal("commit changed caller envelope")
					}
					if err == nil {
						actualReceipt = receiptView(committed)
						receipts++
					} else {
						requireZeroReceipt(t, committed)
					}
				case "context":
					err = executor.AdvanceDevelopmentContext(op.Scope.value(t), op.Parameters.value(t))
				default:
					t.Fatal("unknown public execution operation")
				}
				if op.Expected.OK {
					if err != nil || op.Expected.ErrorCode != nil {
						t.Fatalf("expected execution success at operation %d", index)
					}
				} else {
					if op.Expected.ErrorCode == nil {
						t.Fatal("expected refusal code absent")
					}
					expectError(t, err, *op.Expected.ErrorCode)
					if !reflect.DeepEqual(before, snapshot(t, executor)) {
						t.Fatal("failed operation changed complete state")
					}
				}
				after := snapshot(t, executor)
				equalJSON(t, stateView(after), op.Expected.State)
				if len(op.Expected.Snapshot) > 0 {
					equalJSON(t, actualSnapshot, op.Expected.Snapshot)
				} else if actualSnapshot != nil {
					t.Fatal("unexpected inspect output")
				}
				if len(op.Expected.Receipt) > 0 {
					equalJSON(t, actualReceipt, op.Expected.Receipt)
				} else if actualReceipt != nil {
					t.Fatal("unexpected commit output")
				}
				output, _ := json.Marshal(map[string]any{"caseID": scenario.ID, "operation": index, "action": op.Action, "ok": err == nil, "errorCode": op.Expected.ErrorCode, "state": stateView(after), "snapshot": actualSnapshot, "receipt": actualReceipt})
				t.Logf("SIGNED_EXECUTION_PUBLIC_FACT %s", output)
			}
		})
	}
	if operations != 70 || receipts != 10 {
		t.Fatalf("independent scenario coverage differs: operations=%d receipts=%d", operations, receipts)
	}
}

func TestEveryCompleteEnvelopeByteAndLengthMismatchDoesNotConsume(t *testing.T) {
	_, fixture, given := baseFixture(t)
	executor := newExecutor(t, given)
	envelope := fixtureEnvelope(t, fixture)
	handle, err := executor.PrepareEnvelope(envelope, accountproof.DefaultLimits())
	if err != nil {
		t.Fatal("mismatch-boundary preparation failed")
	}
	before := snapshot(t, executor)
	for index := range envelope {
		changed := bytes.Clone(envelope)
		changed[index] ^= 1
		receipt, err := executor.CommitEnvelope(handle, changed)
		expectError(t, err, "ENVELOPE_MISMATCH")
		requireZeroReceipt(t, receipt)
		if !reflect.DeepEqual(before, snapshot(t, executor)) {
			t.Fatal("envelope byte mismatch changed state")
		}
	}
	for _, changed := range [][]byte{nil, envelope[:len(envelope)-1], hexBytes(t, fixture.RawHex)} {
		receipt, err := executor.CommitEnvelope(handle, changed)
		expectError(t, err, "ENVELOPE_MISMATCH")
		requireZeroReceipt(t, receipt)
	}
	receipt, err := executor.CommitEnvelope(handle, append(bytes.Clone(envelope), 0))
	expectError(t, err, "ENVELOPE_LIMIT")
	requireZeroReceipt(t, receipt)
	if _, err := executor.Inspect(handle); err != nil {
		t.Fatal("whole mismatch consumed the live handle")
	}
	if _, err := executor.CommitEnvelope(handle, envelope); err != nil {
		t.Fatal("original complete envelope could not commit after mismatches")
	}
}

func TestZeroForeignUsedAndCopiedExecutorBoundaries(t *testing.T) {
	_, fixture, given := baseFixture(t)
	envelope := fixtureEnvelope(t, fixture)
	var zero Executor
	for _, executor := range []*Executor{nil, &zero} {
		prepared, err := executor.PrepareEnvelope(envelope, accountproof.DefaultLimits())
		expectError(t, err, "EXECUTOR")
		if prepared != (PreparedEnvelope{}) {
			t.Fatal("zero executor prepared a handle")
		}
		view, err := executor.Inspect(PreparedEnvelope{})
		expectError(t, err, "EXECUTOR")
		if !reflect.DeepEqual(view, PreparedSnapshot{}) {
			t.Fatal("zero executor returned a snapshot")
		}
		receipt, err := executor.CommitEnvelope(PreparedEnvelope{}, envelope)
		expectError(t, err, "EXECUTOR")
		requireZeroReceipt(t, receipt)
		expectError(t, executor.AdvanceDevelopmentContext(given.Scope, given.Parameters), "EXECUTOR")
		if state, ok := executor.Snapshot(); ok || !reflect.DeepEqual(state, accountledger.StateSnapshot{}) {
			t.Fatal("zero executor returned state")
		}
	}
	first, second := newExecutor(t, given), newExecutor(t, given)
	handle, err := first.PrepareEnvelope(envelope, accountproof.DefaultLimits())
	if err != nil {
		t.Fatal("foreign-boundary preparation failed")
	}
	before := snapshot(t, second)
	for _, foreign := range []PreparedEnvelope{{}, handle} {
		view, err := second.Inspect(foreign)
		expectError(t, err, "HANDLE")
		if !reflect.DeepEqual(view, PreparedSnapshot{}) {
			t.Fatal("foreign inspect returned data")
		}
		receipt, err := second.CommitEnvelope(foreign, make([]byte, 399))
		expectError(t, err, "HANDLE")
		requireZeroReceipt(t, receipt)
	}
	if !reflect.DeepEqual(before, snapshot(t, second)) {
		t.Fatal("foreign handle changed other executor")
	}
	copiedExecutor, copiedHandle := *first, handle
	if _, err := copiedExecutor.CommitEnvelope(copiedHandle, envelope); err != nil {
		t.Fatal("copied wrapper failed its shared-core commit")
	}
	if !reflect.DeepEqual(snapshot(t, first), snapshot(t, &copiedExecutor)) {
		t.Fatal("copied executor did not share state")
	}
	view, err := first.Inspect(handle)
	expectError(t, err, "ALREADY_USED")
	if !reflect.DeepEqual(view, PreparedSnapshot{}) {
		t.Fatal("used inspect returned data")
	}
	receipt, err := first.CommitEnvelope(handle, make([]byte, 399))
	expectError(t, err, "ALREADY_USED")
	requireZeroReceipt(t, receipt)
}

func TestPublicInputInspectReceiptAndStateCopyIsolation(t *testing.T) {
	_, fixture, given := baseFixture(t)
	executor := newExecutor(t, given)
	savedState := snapshot(t, executor)
	given.Accounts[0].BalanceLE[0] ^= 0xff
	if !reflect.DeepEqual(savedState, snapshot(t, executor)) {
		t.Fatal("caller development accounts alias store")
	}
	envelope := fixtureEnvelope(t, fixture)
	canonical := bytes.Clone(envelope)
	handle, err := executor.PrepareEnvelope(envelope, accountproof.DefaultLimits())
	if err != nil {
		t.Fatal("copy-boundary prepare failed")
	}
	clear(envelope)
	view, err := executor.Inspect(handle)
	if err != nil {
		t.Fatal("input mutation changed preparation")
	}
	second, err := executor.Inspect(handle)
	if err != nil {
		t.Fatal("repeat inspect failed")
	}
	view.Envelope[16] ^= 1
	if !bytes.Equal(view.Raw, second.Raw) || !bytes.Equal(view.Projection.Raw, second.Projection.Raw) {
		t.Fatal("inspect raw carriers alias the complete envelope")
	}
	view.Raw[0] ^= 1
	if !bytes.Equal(view.Projection.Raw, second.Projection.Raw) {
		t.Fatal("projection raw aliases outer raw")
	}
	view.Projection.Raw[0] ^= 1
	view.PublicKey[0] ^= 1
	view.Projection.SenderAfter.BalanceLE[0] ^= 1
	third, err := executor.Inspect(handle)
	if err != nil || !reflect.DeepEqual(second, third) {
		t.Fatal("inspect copies alias another result or private handle")
	}
	if !bytes.Equal(second.Raw, second.Projection.Raw) || !bytes.Equal(second.Envelope[16:len(second.Envelope)-65], second.Raw) {
		t.Fatal("independent inspect carriers disagree")
	}
	receipt, err := executor.CommitEnvelope(handle, canonical)
	if err != nil {
		t.Fatal("copy-boundary commit failed")
	}
	after := snapshot(t, executor)
	receipt.Envelope[16] ^= 1
	if !bytes.Equal(receipt.Raw, second.Raw) {
		t.Fatal("receipt raw aliases its complete envelope")
	}
	receipt.Raw[0] ^= 1
	receipt.CandidateTxID[0] ^= 1
	receipt.PublicKey[0] ^= 1
	receipt.SenderAfter.BalanceLE[0] ^= 1
	receipt.Scope.RulesDigest[0] ^= 1
	receipt.Parameters.MinimumBalanceLE[0] ^= 1
	clear(canonical)
	after.Accounts[0].BalanceLE[0] ^= 1
	after.Scope.RulesDigest[0] ^= 1
	current := snapshot(t, executor)
	if current.Scope != second.Projection.Scope || current.Parameters != second.Projection.Parameters || current.Revision != 1 {
		t.Fatal("receipt or snapshot mutation affected owned state/context")
	}
	for _, account := range current.Accounts {
		if account.Address == second.Projection.SenderAfter.Address && account != second.Projection.SenderAfter {
			t.Fatal("after-account value alias affected store")
		}
	}
}

func TestConcurrentSameHandleAndSameNoncePublishOnce(t *testing.T) {
	for _, sameHandle := range []bool{true, false} {
		t.Run(fmt.Sprintf("same-handle-%t", sameHandle), func(t *testing.T) {
			_, fixture, given := baseFixture(t)
			executor := newExecutor(t, given)
			envelope := fixtureEnvelope(t, fixture)
			first, err := executor.PrepareEnvelope(envelope, accountproof.DefaultLimits())
			if err != nil {
				t.Fatal("concurrency first prepare failed")
			}
			second := first
			if !sameHandle {
				second, err = executor.PrepareEnvelope(envelope, accountproof.DefaultLimits())
				if err != nil {
					t.Fatal("concurrency second prepare failed")
				}
			}
			start := make(chan struct{})
			var group sync.WaitGroup
			type outcome struct {
				receipt DevelopmentReceipt
				err     error
			}
			results := make(chan outcome, 2)
			for _, handle := range []PreparedEnvelope{first, second} {
				group.Add(1)
				go func(handle PreparedEnvelope) {
					defer group.Done()
					<-start
					r, e := executor.CommitEnvelope(handle, envelope)
					results <- outcome{r, e}
				}(handle)
			}
			close(start)
			group.Wait()
			close(results)
			successes := 0
			for result := range results {
				if result.err == nil {
					successes++
					if result.receipt.Revision != 1 {
						t.Fatal("concurrent success revision differs")
					}
				} else {
					code := "LEDGER_STALE"
					if sameHandle {
						code = "ALREADY_USED"
					}
					expectError(t, result.err, code)
					requireZeroReceipt(t, result.receipt)
				}
			}
			if successes != 1 || snapshot(t, executor).Revision != 1 {
				t.Fatal("concurrent commit did not publish exactly once")
			}
			_, err = executor.PrepareEnvelope(envelope, accountproof.DefaultLimits())
			expectError(t, err, "LEDGER_PLAN_SCOPE_MISMATCH")
		})
	}
}

func TestInitializationAndFixedForeignErrorText(t *testing.T) {
	_, _, given := baseFixture(t)
	invalid := given
	invalid.Parameters.MinimumBalanceLE = [32]byte{}
	executor, err := NewDevelopmentExecutor(invalid)
	expectError(t, err, "LEDGER_PARAMETERS")
	if executor != nil {
		t.Fatal("invalid initialization returned executor")
	}
	duplicate := given
	duplicate.Accounts = append(bytesAccounts(given.Accounts), given.Accounts[0])
	executor, err = NewDevelopmentExecutor(duplicate)
	expectError(t, err, "LEDGER_DUPLICATE_ACCOUNT")
	if executor != nil {
		t.Fatal("duplicate initialization returned executor")
	}
	for _, err := range []error{errors.New("FOREIGN_TEXT"), &accountproof.Error{Code: "FOREIGN_TEXT"}, (*accountproof.Error)(nil)} {
		expectError(t, proofError(err), "INTERNAL")
	}
	for _, err := range []error{errors.New("FOREIGN_TEXT"), &accountledger.Error{Code: "FOREIGN_TEXT"}, (*accountledger.Error)(nil)} {
		expectError(t, ledgerError(err), "INTERNAL")
	}
}

func bytesAccounts(accounts []accountplan.Account) []accountplan.Account {
	return append([]accountplan.Account(nil), accounts...)
}
