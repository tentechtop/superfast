//go:build linux && !android

package accountjournal

import (
	"errors"
	"reflect"
	"testing"

	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/durablelog"
)

// This private scripted log tests only unknown-error poisoning. It does not
// open a file, synchronize bytes, produce a live durable receipt or inject a
// real disk failure; production OpenDevelopment always uses durablelog.Open.
type journalPoisonBoundaryLog struct {
	appends int
	closes  int
}

func (l *journalPoisonBoundaryLog) Append([]byte) (durablelog.Receipt, error) {
	l.appends++
	return durablelog.Receipt{}, errors.Join(durablelog.ErrLimits, durablelog.ErrIO)
}
func (l *journalPoisonBoundaryLog) Records() ([]durablelog.Record, error) { return nil, nil }
func (l *journalPoisonBoundaryLog) Close() error                          { l.closes++; return nil }

func TestMixedResourceAndIOFailureStopsAllStoreOperations(t *testing.T) {
	var namespace [32]byte
	namespace[0] = 1
	var scope accountplan.Scope
	scope.Network.NetworkID[0], scope.Network.ChainIDLE[0], scope.Network.GenesisHash[0] = 1, 2, 3
	scope.RulesDigest[0], scope.Height = 4, 100
	params := accountplan.Parameters{MaxValidSpan: 20, MaxTxUnits: 50, TransferUnits: 3, CloseUnits: 5}
	params.MinimumBalanceLE[0], params.UnitPriceLE[0] = 100, 2
	sender := accountplan.Account{Category: accountplan.Ordinary, Presence: accountplan.Open, NextNonce: 7, Generation: 2}
	sender.Address[0] = 0xaa
	sender.BalanceLE[0], sender.BalanceLE[1] = 0xe8, 0x03 // PUBLIC_TEST 1000 units.
	var recipient [20]byte
	recipient[0] = 0xbb
	intent := accountwire.UnverifiedIntent{Version: accountwire.FormatVersion, Kind: accountwire.NativeTransfer,
		Network: scope.Network, RulesDigest: scope.RulesDigest, Sender: sender.Address, Generation: 2, Nonce: 7,
		ValidFromHeight: 90, ValidThroughHeight: 110, ResourceLimit: 20, Recipient: recipient}
	intent.MaxFeeLE[0], intent.MaxUnitFeeLE[0], intent.AmountLE[0] = 30, 5, 200
	raw, err := accountwire.EncodeIntent(intent, accountwire.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	log := &journalPoisonBoundaryLog{}
	store, err := openDevelopmentWithLog("/PUBLIC_TEST_NO_FILE", "journal", namespace,
		accountledger.DevelopmentState{Scope: scope, Parameters: params, Accounts: []accountplan.Account{sender}},
		durablelog.DefaultLimits(), func(string, string, durablelog.Header, durablelog.Limits) (journalIO, error) { return log, nil })
	if err != nil {
		t.Fatal(err)
	}
	wantCode := func(err error, code string) {
		t.Helper()
		e, ok := err.(*Error)
		if !ok || e.Code != code || e.Error() != "accountjournal: "+code {
			t.Fatalf("got %v, want fixed %s", err, code)
		}
	}
	r, err := store.Submit(raw)
	wantCode(err, "LOG_IO")
	if r != (Receipt{}) || log.appends != 1 {
		t.Fatal("mixed failure leaked receipt or unexpected append")
	}
	if view, err := r.View(); !reflect.DeepEqual(view, SubmissionView{}) {
		t.Fatal("zero receipt leaked submission")
	} else {
		wantCode(err, "RECEIPT")
	}
	copyStore := *store
	state, err := copyStore.Snapshot()
	wantCode(err, "POISONED")
	if !reflect.DeepEqual(state, StateView{}) {
		t.Fatal("poisoned wrapper leaked state")
	}
	replay, found, err := store.LookupRaw(raw)
	wantCode(err, "POISONED")
	if found || !reflect.DeepEqual(replay, ReplayView{}) {
		t.Fatal("poisoned wrapper leaked replay")
	}
	r, err = copyStore.Submit(raw)
	wantCode(err, "POISONED")
	if r != (Receipt{}) || log.appends != 1 {
		t.Fatal("poisoned copied wrapper appended or returned a receipt")
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	if log.closes != 1 {
		t.Fatal("poisoned close did not release its log")
	}
}
