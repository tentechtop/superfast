package accountledger

import (
	"bytes"
	"math"
	"math/big"
	"reflect"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/accountplan"
	"superfast.local/node/internal/protocol/accountwire"
	"superfast.local/node/internal/protocol/keyidentity"
)

func le(n uint64) [32]byte {
	var out [32]byte
	for i := 0; i < 8; i++ {
		out[i] = byte(n >> (8 * i))
	}
	return out
}
func address(n byte) [20]byte { var a [20]byte; a[19] = n; return a }
func development() DevelopmentState {
	return DevelopmentState{
		Scope:      accountplan.Scope{Network: keyidentity.NetworkContext{NetworkID: [32]byte{1}, ChainIDLE: [32]byte{2}, GenesisHash: [32]byte{3}}, RulesDigest: [32]byte{4}, Height: 10},
		Parameters: accountplan.Parameters{MinimumBalanceLE: le(10), MaxValidSpan: 100, MaxTxUnits: 100, TransferUnits: 2, CloseUnits: 3, UnitPriceLE: le(1)},
		Accounts:   []accountplan.Account{{Address: address(1), Presence: accountplan.Open, BalanceLE: le(1000)}, {Address: address(2), Presence: accountplan.Open, BalanceLE: le(1000)}},
	}
}
func newStore(t *testing.T, d DevelopmentState) *Store {
	t.Helper()
	s, err := NewDevelopmentStore(d)
	if err != nil {
		t.Fatal(err)
	}
	return s
}
func snapshot(t *testing.T, s *Store) StateSnapshot {
	t.Helper()
	v, ok := s.Snapshot()
	if !ok {
		t.Fatal("snapshot unavailable")
	}
	return v
}
func find(v StateSnapshot, a [20]byte) accountplan.Account {
	for _, account := range v.Accounts {
		if account.Address == a {
			return account
		}
	}
	return accountplan.Account{Address: a}
}
func raw(t *testing.T, s *Store, from, to byte, kind uint8, amount uint64) []byte {
	t.Helper()
	v := snapshot(t, s)
	sender := find(v, address(from))
	i := accountwire.UnverifiedIntent{Version: 1, Kind: kind, Network: v.Scope.Network, RulesDigest: v.Scope.RulesDigest, Sender: sender.Address, Recipient: address(to), Nonce: sender.NextNonce, Generation: sender.Generation, ValidFromHeight: v.Scope.Height, ValidThroughHeight: v.Scope.Height + 50, MaxFeeLE: le(100), MaxUnitFeeLE: le(10), ResourceLimit: 10, AmountLE: le(amount)}
	r, err := accountwire.EncodeIntent(i, accountwire.DefaultLimits())
	if err != nil {
		t.Fatal(err)
	}
	return r
}
func prepare(t *testing.T, s *Store, r []byte) Prepared {
	t.Helper()
	p, err := s.Prepare(r)
	if err != nil {
		t.Fatal(err)
	}
	return p
}
func commit(t *testing.T, s *Store, p Prepared, r []byte) Receipt {
	t.Helper()
	receipt, err := s.Commit(p, r)
	if err != nil {
		t.Fatal(err)
	}
	if !receipt.LocalCommitted || receipt.Durable || receipt.SignatureVerified || receipt.Trust != "unverified_development_state" {
		t.Fatal("authority scope")
	}
	return receipt
}
func code(t *testing.T, err error, want string) {
	t.Helper()
	e, ok := err.(*Error)
	if !ok || e.Code != want || e.Error() != "accountledger: "+want {
		t.Fatalf("got %v want %s", err, want)
	}
}
func refusedCommit(t *testing.T, s *Store, p Prepared, r []byte, want string) {
	t.Helper()
	before := snapshot(t, s)
	receipt, err := s.Commit(p, r)
	code(t, err, want)
	if !reflect.DeepEqual(receipt, Receipt{}) || !reflect.DeepEqual(before, snapshot(t, s)) {
		t.Fatal("failed commit mutated state or returned receipt")
	}
}

func TestTransferAndDetachedResults(t *testing.T) {
	d := development()
	s := newStore(t, d)
	d.Accounts[0].BalanceLE = le(99)
	r := raw(t, s, 1, 2, accountwire.NativeTransfer, 50)
	retained := append([]byte(nil), r...)
	p := prepare(t, s, r)
	r[0] ^= 1
	view, err := s.Inspect(p)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(view.Raw, retained) || view.Applied || view.SignatureVerified {
		t.Fatal("projection scope")
	}
	view.Raw[0] ^= 1
	view.SenderAfter.NextNonce = 999
	receipt := commit(t, s, p, retained)
	if receipt.FeeDebitLE != le(2) {
		t.Fatal("fee")
	}
	v := snapshot(t, s)
	if find(v, address(1)).BalanceLE != le(948) || find(v, address(2)).BalanceLE != le(1050) || v.FeeTotalLE != le(2) || v.Revision != 1 {
		t.Fatal("state")
	}
	receipt.Raw[0] ^= 1
	receipt.SenderAfter.BalanceLE = le(1)
	v.Accounts[0].BalanceLE = le(1)
	if find(snapshot(t, s), address(1)).BalanceLE != le(948) {
		t.Fatal("mutable alias")
	}
	refusedCommit(t, s, p, retained, "ALREADY_USED")
	if _, err := s.Inspect(p); err == nil {
		t.Fatal("used inspect")
	}
}

func TestCloseReopenPermanentSequence(t *testing.T) {
	s := newStore(t, development())
	unused := raw(t, s, 1, 2, accountwire.NativeTransfer, 20)
	unusedHandle := prepare(t, s, unused)
	closing := raw(t, s, 1, 2, accountwire.CloseAccount, 0)
	commit(t, s, prepare(t, s, closing), closing)
	a := find(snapshot(t, s), address(1))
	if a.Presence != accountplan.Tombstone || a.BalanceLE != le(0) || a.NextNonce != 1 || a.Generation != 1 {
		t.Fatal("tombstone")
	}
	refusedCommit(t, s, unusedHandle, unused, "STALE")
	reopen := raw(t, s, 2, 1, accountwire.NativeTransfer, 100)
	commit(t, s, prepare(t, s, reopen), reopen)
	a = find(snapshot(t, s), address(1))
	if a.Presence != accountplan.Open || a.NextNonce != 1 || a.Generation != 1 || a.BalanceLE != le(100) {
		t.Fatal("reopen reset")
	}
	before := snapshot(t, s)
	_, err := s.Prepare(unused)
	code(t, err, "PLAN_SCOPE_MISMATCH")
	if !reflect.DeepEqual(before, snapshot(t, s)) {
		t.Fatal("old raw mutated")
	}
	newRaw := raw(t, s, 1, 2, accountwire.NativeTransfer, 10)
	commit(t, s, prepare(t, s, newRaw), newRaw)
	if find(snapshot(t, s), address(1)).NextNonce != 2 {
		t.Fatal("sequence")
	}
}

func TestCompetingPreparedAndCopiedStore(t *testing.T) {
	s := newStore(t, development())
	copyStore := *s
	r := raw(t, s, 1, 2, 0, 30)
	a, b := prepare(t, s, r), prepare(t, &copyStore, r)
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for _, p := range []Prepared{a, b} {
		wg.Add(1)
		go func(h Prepared) { defer wg.Done(); _, err := copyStore.Commit(h, r); results <- err }(p)
	}
	wg.Wait()
	close(results)
	successes, stale := 0, 0
	for err := range results {
		if err == nil {
			successes++
		} else {
			code(t, err, "STALE")
			stale++
		}
	}
	if successes != 1 || stale != 1 || snapshot(t, s).Revision != 1 || find(snapshot(t, s), address(1)).NextNonce != 1 {
		t.Fatal("double debit")
	}
}

func TestDuplicateHandleConcurrency(t *testing.T) {
	s := newStore(t, development())
	r := raw(t, s, 1, 2, 0, 30)
	p := prepare(t, s, r)
	results := make(chan error, 24)
	var wg sync.WaitGroup
	for i := 0; i < 24; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, err := s.Commit(p, r); results <- err }()
	}
	wg.Wait()
	close(results)
	successes := 0
	for err := range results {
		if err == nil {
			successes++
		} else {
			code(t, err, "ALREADY_USED")
		}
	}
	if successes != 1 || find(snapshot(t, s), address(1)).BalanceLE != le(968) || snapshot(t, s).FeeTotalLE != le(2) {
		t.Fatal("duplicate publish")
	}
}

func TestWrongStoreRawReplacementAndZeroHandles(t *testing.T) {
	s, other := newStore(t, development()), newStore(t, development())
	r := raw(t, s, 1, 2, 0, 30)
	p := prepare(t, s, r)
	refusedCommit(t, other, p, r, "HANDLE")
	refusedCommit(t, s, Prepared{}, r, "HANDLE")
	changed := raw(t, s, 1, 2, 0, 31)
	refusedCommit(t, s, p, changed, "RAW_MISMATCH")
	commit(t, s, p, r) // A rejected replacement did not consume the handle.
	var zero Store
	if _, ok := zero.Snapshot(); ok {
		t.Fatal("zero snapshot")
	}
	_, err := zero.Prepare(r)
	code(t, err, "STORE")
	_, err = zero.Commit(p, r)
	code(t, err, "STORE")
}

func TestStaleRulesHeightAndContextFailure(t *testing.T) {
	for _, mode := range []string{"rules", "height", "params", "identical"} {
		t.Run(mode, func(t *testing.T) {
			s := newStore(t, development())
			r := raw(t, s, 1, 2, 0, 30)
			p := prepare(t, s, r)
			v := snapshot(t, s)
			scope, params := v.Scope, v.Parameters
			switch mode {
			case "rules":
				scope.RulesDigest[0]++
			case "height":
				scope.Height++
			case "params":
				params.MinimumBalanceLE = le(20)
			}
			if err := s.AdvanceDevelopmentContext(scope, params); err != nil {
				t.Fatal(err)
			}
			refusedCommit(t, s, p, r, "STALE")
			if !reflect.DeepEqual(v.Accounts, snapshot(t, s).Accounts) || snapshot(t, s).FeeTotalLE != le(0) {
				t.Fatal("context account mutation")
			}
		})
	}
	s := newStore(t, development())
	v := snapshot(t, s)
	back := v.Scope
	back.Height--
	code(t, s.AdvanceDevelopmentContext(back, v.Parameters), "CONTEXT")
	wrong := v.Scope
	wrong.Network.NetworkID[0]++
	code(t, s.AdvanceDevelopmentContext(wrong, v.Parameters), "CONTEXT")
	bad := v.Parameters
	bad.MinimumBalanceLE = le(0)
	code(t, s.AdvanceDevelopmentContext(v.Scope, bad), "PARAMETERS")
	if !reflect.DeepEqual(v, snapshot(t, s)) {
		t.Fatal("context failure mutation")
	}
}

func TestPlanRefusalsNeverPublish(t *testing.T) {
	for _, tc := range []struct {
		name     string
		modify   func(*DevelopmentState)
		from, to byte
		kind     uint8
		amount   uint64
		want     string
	}{
		{"minimum", nil, 1, 2, 0, 989, "PLAN_SENDER_MINIMUM"},
		{"ordinary-empty", nil, 1, 2, 0, 998, "PLAN_REQUIRES_CLOSE_PATH"},
		{"self", nil, 1, 1, 0, 10, "PLAN_UNSUPPORTED_SELF_TRANSFER"},
		{"zero", nil, 1, 2, 0, 0, "PLAN_UNSUPPORTED_ZERO_TRANSFER"},
		{"activation-minimum", nil, 1, 3, 0, 1, "PLAN_RECIPIENT_MINIMUM"},
		{"nonce-overflow", func(d *DevelopmentState) { d.Accounts[0].NextNonce = math.MaxUint64 }, 1, 2, 0, 10, "PLAN_NONCE_EXHAUSTED"},
		{"generation-overflow", func(d *DevelopmentState) { d.Accounts[0].Generation = math.MaxUint64 }, 1, 2, 1, 0, "PLAN_GENERATION_EXHAUSTED"},
		{"recipient-overflow", func(d *DevelopmentState) {
			for i := range d.Accounts[1].BalanceLE {
				d.Accounts[1].BalanceLE[i] = 255
			}
		}, 1, 2, 0, 10, "PLAN_RECIPIENT_OVERFLOW"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			d := development()
			if tc.modify != nil {
				tc.modify(&d)
			}
			s := newStore(t, d)
			before := snapshot(t, s)
			p, err := s.Prepare(raw(t, s, tc.from, tc.to, tc.kind, tc.amount))
			code(t, err, tc.want)
			if p.data != nil || !reflect.DeepEqual(before, snapshot(t, s)) {
				t.Fatal("prepare failure mutation")
			}
		})
	}
}

func TestCommitFeeAndRevisionOverflowNoPartialState(t *testing.T) {
	for _, which := range []string{"fee", "revision", "tamper", "plan-swap"} {
		t.Run(which, func(t *testing.T) {
			d := development()
			if which == "fee" {
				for i := range d.FeeTotalLE {
					d.FeeTotalLE[i] = 255
				}
			}
			s := newStore(t, d)
			if which == "revision" {
				s.core.state.revision = math.MaxUint64
			}
			r := raw(t, s, 1, 2, 0, 30)
			p := prepare(t, s, r)
			want := "FEE_TOTAL_OVERFLOW"
			switch which {
			case "revision":
				want = "REVISION_EXHAUSTED"
			case "tamper":
				p.data.raw[0] ^= 1
				want = "PREPARED_CHANGED"
			case "plan-swap":
				other := prepare(t, s, raw(t, s, 1, 2, 0, 31))
				p.data.plan = other.data.plan
				want = "PREPARED_CHANGED"
			}
			refusedCommit(t, s, p, r, want)
			if p.data.used {
				t.Fatal("failure consumed")
			}
		})
	}
}

func TestDevelopmentInputRefusalsAndMetadataPreserved(t *testing.T) {
	for _, tc := range []struct {
		name   string
		modify func(*DevelopmentState)
		want   string
	}{
		{"duplicate", func(d *DevelopmentState) { d.Accounts = append(d.Accounts, d.Accounts[0]) }, "DUPLICATE_ACCOUNT"},
		{"contract", func(d *DevelopmentState) { d.Accounts[0].Category = 1 }, "DEVELOPMENT_ACCOUNT"},
		{"bad-tombstone", func(d *DevelopmentState) { d.Accounts[0].Presence = accountplan.Tombstone }, "DEVELOPMENT_ACCOUNT"},
		{"params", func(d *DevelopmentState) { d.Parameters.TransferUnits = 101 }, "PARAMETERS"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			d := development()
			tc.modify(&d)
			s, err := NewDevelopmentStore(d)
			code(t, err, tc.want)
			if s != nil {
				t.Fatal("partial store")
			}
		})
	}
	d := development()
	d.Accounts[1].NextNonce = 77
	d.Accounts[1].Generation = 9
	s := newStore(t, d)
	r := raw(t, s, 1, 2, 0, 30)
	commit(t, s, prepare(t, s, r), r)
	a := find(snapshot(t, s), address(2))
	if a.NextNonce != 77 || a.Generation != 9 {
		t.Fatal("recipient sequence")
	}
}

func TestConcurrentSnapshotConservation(t *testing.T) {
	s := newStore(t, development())
	var wg sync.WaitGroup
	done := make(chan struct{})
	errs := make(chan bool, 1)
	wg.Add(1)
	go func() {
		defer wg.Done()
		for {
			select {
			case <-done:
				return
			default:
				v, ok := s.Snapshot()
				if !ok {
					return
				}
				total := new(big.Int)
				for _, a := range v.Accounts {
					var b [32]byte
					for i := range a.BalanceLE {
						b[31-i] = a.BalanceLE[i]
					}
					total.Add(total, new(big.Int).SetBytes(b[:]))
				}
				var f [32]byte
				for i := range v.FeeTotalLE {
					f[31-i] = v.FeeTotalLE[i]
				}
				total.Add(total, new(big.Int).SetBytes(f[:]))
				if total.Cmp(big.NewInt(2000)) != 0 {
					select {
					case errs <- true:
					default:
					}
					return
				}
			}
		}
	}()
	for i := 0; i < 100; i++ {
		from, to := byte(1), byte(2)
		if i%2 == 1 {
			from, to = to, from
		}
		r := raw(t, s, from, to, 0, 10)
		commit(t, s, prepare(t, s, r), r)
	}
	close(done)
	wg.Wait()
	select {
	case <-errs:
		t.Fatal("partial snapshot")
	default:
	}
	if snapshot(t, s).FeeTotalLE != le(200) {
		t.Fatal("fee total")
	}
}

func TestUnknownSenderMalformedRawAndCapacity(t *testing.T) {
	s := newStore(t, development())
	for _, r := range [][]byte{nil, {1, 2, 3}, make([]byte, accountwire.MaxBytes+1)} {
		before := snapshot(t, s)
		h, err := s.Prepare(r)
		want := "RAW_INVALID"
		if len(r) > accountwire.MaxBytes {
			want = "RAW_LIMIT"
		}
		code(t, err, want)
		if h.data != nil || !reflect.DeepEqual(before, snapshot(t, s)) {
			t.Fatal("raw failure mutation")
		}
	}
	_, err := s.Prepare(raw(t, s, 3, 2, 0, 10))
	code(t, err, "PLAN_SENDER_NOT_OPEN")
	d := development()
	d.Accounts = make([]accountplan.Account, MaxDevelopmentAccounts+1)
	_, err = NewDevelopmentStore(d)
	code(t, err, "ACCOUNT_LIMIT")
	d = development()
	for n := 0; n < MaxDevelopmentAccounts-2; n++ {
		var a [20]byte
		a[0] = 9
		for i := 0; i < 8; i++ {
			a[19-i] = byte(uint64(n) >> (8 * i))
		}
		d.Accounts = append(d.Accounts, accountplan.Account{Address: a, Presence: accountplan.Open, BalanceLE: le(10)})
	}
	s = newStore(t, d)
	r := raw(t, s, 1, 3, 0, 10)
	h := prepare(t, s, r)
	refusedCommit(t, s, h, r, "ACCOUNT_LIMIT")
}

func TestFeeCounterExactBoundary(t *testing.T) {
	d := development()
	for i := range d.FeeTotalLE {
		d.FeeTotalLE[i] = 255
	}
	d.FeeTotalLE[0] = 253 // 2^256-3, exactly two below the maximum counter.
	s := newStore(t, d)
	r := raw(t, s, 1, 2, 0, 10)
	commit(t, s, prepare(t, s, r), r)
	var maximum [32]byte
	for i := range maximum {
		maximum[i] = 255
	}
	if snapshot(t, s).FeeTotalLE != maximum {
		t.Fatal("fee carry")
	}
	r = raw(t, s, 1, 2, 0, 10)
	refusedCommit(t, s, prepare(t, s, r), r, "FEE_TOTAL_OVERFLOW")
}
