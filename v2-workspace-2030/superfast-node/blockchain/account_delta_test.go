package blockchain

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"testing"

	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func deltaTestAccount(index, dataSize int) structure.AddressedAccount {
	var address structure.PublicKey
	binary.LittleEndian.PutUint64(address[:8], uint64(index+1))
	return structure.AddressedAccount{Address: address, Account: structure.Account{
		Lamports: 10_000_000_000, Owner: structure.DefaultBuiltinProgramIDs.System,
		Data: bytes.Repeat([]byte{byte(index + 1)}, dataSize),
	}}
}

func TestAccountDeltaTracksEveryPersistedField(t *testing.T) {
	mutations := []struct {
		name string
		edit func(*structure.Account)
	}{
		{"lamports", func(a *structure.Account) { a.Lamports++ }},
		{"owner", func(a *structure.Account) { a.Owner[0]++ }},
		{"executable", func(a *structure.Account) { a.Executable = true }},
		{"rent_epoch", func(a *structure.Account) { a.RentEpoch++ }},
		{"data_contents", func(a *structure.Account) { a.Data[0]++ }},
		{"data_length", func(a *structure.Account) { a.Data = append(a.Data, 1) }},
	}
	for _, mutation := range mutations {
		t.Run(mutation.name, func(t *testing.T) {
			previous := consensus.ChainState{Accounts: []structure.AddressedAccount{deltaTestAccount(0, 16)}}
			next := cloneState(previous)
			mutation.edit(&next.Accounts[0].Account)
			var operations []database.DBOperation
			if err := appendAccountDeltaOps(&operations, previous, next); err != nil {
				t.Fatal(err)
			}
			if len(operations) != 1 || operations[0].Type != database.OperationUpdate || operations[0].Table != database.TableAccount {
				t.Fatalf("changed field lost: %+v", operations)
			}
			decoded, err := structure.UnmarshalAccountBinary(operations[0].Value)
			if err != nil || !accountsEqual(decoded, next.Accounts[0].Account) {
				t.Fatalf("persisted account differs: %v", err)
			}
			next.Accounts[0].Address[0]++
			next.Accounts[0].Account.Data[0]++
			if !bytes.Equal(operations[0].Key, previous.Accounts[0].Address[:]) || !accountsEqual(decoded, mustDecodeDeltaAccount(t, operations[0].Value)) {
				t.Fatal("operation aliases mutable source account")
			}
		})
	}
}

func mustDecodeDeltaAccount(t *testing.T, data []byte) structure.Account {
	t.Helper()
	account, err := structure.UnmarshalAccountBinary(data)
	if err != nil {
		t.Fatal(err)
	}
	return account
}

func TestAccountDeltaReorderInsertDeleteAndNilData(t *testing.T) {
	previous := consensus.ChainState{Accounts: []structure.AddressedAccount{deltaTestAccount(0, 0), deltaTestAccount(1, 0), deltaTestAccount(2, 0)}}
	next := consensus.ChainState{Accounts: []structure.AddressedAccount{previous.Accounts[2], previous.Accounts[0], deltaTestAccount(3, 0)}}
	next.Accounts[1].Account.Data = nil // nil and empty have the same encoded account bytes.
	var operations []database.DBOperation
	if err := appendAccountDeltaOps(&operations, previous, next); err != nil {
		t.Fatal(err)
	}
	if len(operations) != 2 || operations[0].Type != database.OperationUpdate || !bytes.Equal(operations[0].Key, next.Accounts[2].Address[:]) || operations[1].Type != database.OperationDelete || !bytes.Equal(operations[1].Key, previous.Accounts[1].Address[:]) {
		t.Fatalf("unexpected insert/delete delta: %+v", operations)
	}
	operations = nil
	if err := appendAccountDeltaOps(&operations, previous, cloneState(previous)); err != nil || len(operations) != 0 {
		t.Fatalf("identical state generated writes: %d, %v", len(operations), err)
	}
}

func TestAccountDeltaRejectsMalformedStateWithoutPartialOperations(t *testing.T) {
	valid := consensus.ChainState{Accounts: []structure.AddressedAccount{deltaTestAccount(0, 4)}}
	for _, kind := range []string{"duplicate_previous", "duplicate_next", "invalid_unchanged", "invalid_after_valid_update"} {
		t.Run(kind, func(t *testing.T) {
			previous, next := cloneState(valid), cloneState(valid)
			switch kind {
			case "duplicate_previous":
				previous.Accounts = append(previous.Accounts, previous.Accounts[0])
			case "duplicate_next":
				next.Accounts[0].Account.Lamports++
				next.Accounts = append(next.Accounts, next.Accounts[0])
			case "invalid_unchanged":
				previous.Accounts[0].Account.Lamports = 0
				next.Accounts[0].Account.Lamports = 0
			case "invalid_after_valid_update":
				next.Accounts[0].Account.Lamports++
				invalid := deltaTestAccount(1, 16)
				invalid.Account.Lamports = 0
				next.Accounts = append(next.Accounts, invalid)
			}
			operations := []database.DBOperation{database.NewUpdateOperation(database.TableChain, []byte("sentinel"), []byte("kept"))}
			if err := appendAccountDeltaOps(&operations, previous, next); err == nil {
				t.Fatal("malformed state accepted")
			}
			if len(operations) != 1 || string(operations[0].Value) != "kept" {
				t.Fatal("validation failure appended partial writes")
			}
		})
	}
}

func assertPersistedDeltaState(t *testing.T, db database.Database, state consensus.ChainState) {
	t.Helper()
	actual, err := loadState(db)
	if err != nil {
		t.Fatal(err)
	}
	expectedRoot, err := state.RootHash()
	if err != nil {
		t.Fatal(err)
	}
	actualRoot, err := actual.RootHash()
	if err != nil || actualRoot != expectedRoot || len(actual.Accounts) != len(state.Accounts) {
		t.Fatalf("materialized state differs: root=%s want=%s accounts=%d want=%d err=%v", actualRoot.String(), expectedRoot.String(), len(actual.Accounts), len(state.Accounts), err)
	}
}

func TestAccountDeltaCommitDeletesAndPreservesHistoricalSnapshot(t *testing.T) {
	path := t.TempDir()
	config := database.DatabaseConfig{Path: path, Engine: database.EnginePebble, WAL: true, SyncWrites: true}
	db, err := database.NewDatabase(config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	ledger, err := LoadOrCreateLedger(db, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	firstState := ledger.State()
	added := deltaTestAccount(10000, 32768)
	firstState.Accounts = append(firstState.Accounts, added)
	first, _ := testProposalFromHead(t, ledger.Head(), firstState, 1, 1, "delta-first")
	firstHead, err := ledger.CommitBlock(CommitBlockRequest{Proposal: first, NextState: firstState})
	if err != nil {
		t.Fatal(err)
	}
	next := cloneState(firstState)
	next.Accounts = next.Accounts[:len(next.Accounts)-1]
	next.Accounts[0].Account.RentEpoch++
	second, _ := testProposalFromHead(t, firstHead, next, 2, 2, "delta-second")
	if _, err := ledger.CommitBlock(CommitBlockRequest{Proposal: second, NextState: next}); err != nil {
		t.Fatal(err)
	}
	assertPersistedDeltaState(t, db, next)
	if value, err := db.Get(database.TableAccount, added.Address[:]); err != nil || len(value) != 0 {
		t.Fatalf("deleted account remains: %d bytes, %v", len(value), err)
	}
	historical, err := ledger.StateAtBlockHash(firstHead.BlockHash)
	if err != nil || !accountsEqual(findAccount(t, historical, added.Address).Account, added.Account) {
		t.Fatalf("historical full snapshot changed: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = database.NewDatabase(config)
	if err != nil {
		t.Fatal(err)
	}
	reopened, err := LoadOrCreateLedgerWithConfig(db, testGenesis(t), LedgerConfig{DisableStateRecovery: true})
	if err != nil || reopened.Head().StateRoot != ledger.Head().StateRoot {
		t.Fatalf("restart required state repair or changed root: %v", err)
	}
}

func TestAccountDeltaReorgRemovesOldBranchAccounts(t *testing.T) {
	db, err := database.NewDatabase(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true, SyncWrites: true})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ledger, err := LoadOrCreateLedger(db, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	baseState := ledger.State()
	base, _ := testProposalFromHead(t, ledger.Head(), baseState, 1, 1, "delta-common")
	common, err := ledger.CommitBlock(CommitBlockRequest{Proposal: base, NextState: baseState})
	if err != nil {
		t.Fatal(err)
	}
	oldOnly, forkOnly := deltaTestAccount(20000, 32), deltaTestAccount(20001, 64)
	mainState := cloneState(baseState)
	mainState.Accounts = append(mainState.Accounts, oldOnly)
	main, _ := testProposalFromHead(t, common, mainState, 2, 2, "delta-main")
	oldHead, err := ledger.CommitBlock(CommitBlockRequest{Proposal: main, NextState: mainState})
	if err != nil {
		t.Fatal(err)
	}
	forkState := cloneState(baseState)
	forkState.Accounts = append(forkState.Accounts, forkOnly)
	fork, _ := testProposalFromParent(t, common, forkState, 12, 2, "delta-fork")
	forkHash, err := ledger.SaveBlockCandidate(CommitBlockRequest{Proposal: fork, NextState: forkState})
	if err != nil {
		t.Fatal(err)
	}
	forkParent := common
	forkParent.Height, forkParent.Slot, forkParent.BlockHash = 2, 12, forkHash
	tip, _ := testProposalFromParent(t, forkParent, forkState, 13, 3, "delta-tip")
	tipHash, err := ledger.SaveBlockCandidate(CommitBlockRequest{Proposal: tip, NextState: forkState})
	if err != nil {
		t.Fatal(err)
	}
	if decision, err := ledger.ReorganizeTo(tipHash); err != nil || !decision.Reorganized {
		t.Fatalf("reorg: %+v, %v", decision, err)
	}
	assertPersistedDeltaState(t, db, forkState)
	if value, err := db.Get(database.TableAccount, oldOnly.Address[:]); err != nil || len(value) != 0 {
		t.Fatalf("old branch account remains: %d bytes, %v", len(value), err)
	}
	historical, err := ledger.StateAtBlockHash(oldHead.BlockHash)
	if err != nil || !accountsEqual(findAccount(t, historical, oldOnly.Address).Account, oldOnly.Account) {
		t.Fatalf("old branch historical snapshot lost: %v", err)
	}
	if _, err := LoadOrCreateLedgerWithConfig(db, testGenesis(t), LedgerConfig{DisableStateRecovery: true}); err != nil {
		t.Fatalf("reorg materialization required repair: %v", err)
	}
}

type deltaFailingDatabase struct {
	database.Database
	fail bool
}

func (db *deltaFailingDatabase) DataTransaction(operations []database.DBOperation) error {
	if db.fail {
		return errors.New("injected atomic batch failure")
	}
	return db.Database.DataTransaction(operations)
}

func TestAccountDeltaFailedCommitPublishesNothing(t *testing.T) {
	durable, err := database.NewDatabase(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true, SyncWrites: true})
	if err != nil {
		t.Fatal(err)
	}
	defer durable.Close()
	db := &deltaFailingDatabase{Database: durable}
	ledger, err := LoadOrCreateLedger(db, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	before, next := ledger.State(), ledger.State()
	added := deltaTestAccount(30000, 128)
	next.Accounts = append(next.Accounts, added)
	head := ledger.Head()
	proposal, _ := testProposalFromHead(t, head, next, 1, 1, "delta-failed")
	db.fail = true
	if _, err := ledger.CommitBlock(CommitBlockRequest{Proposal: proposal, NextState: next}); err == nil {
		t.Fatal("batch failure was ignored")
	}
	if ledger.Head() != head {
		t.Fatal("failed commit changed in-memory head")
	}
	assertPersistedDeltaState(t, db, before)
	if data, err := db.Get(database.TableAccount, added.Address[:]); err != nil || len(data) != 0 {
		t.Fatalf("failed commit published an account: %v", err)
	}
}

func deltaBenchmarkStates(dataSize int) (consensus.ChainState, consensus.ChainState) {
	previous := consensus.ChainState{Accounts: make([]structure.AddressedAccount, 1000)}
	for index := range previous.Accounts {
		previous.Accounts[index] = deltaTestAccount(index, dataSize)
	}
	next := cloneState(previous) // Distinct Data allocations, as in an execution snapshot.
	for _, index := range []int{0, 250, 500, 999} {
		next.Accounts[index].Account.Lamports++
	}
	return previous, next
}

// fullAccountRewrite is the former current-account loop, kept only as a local
// benchmark control. It does not replace the still-full historical checkpoint.
func fullAccountRewrite(state consensus.ChainState) ([]database.DBOperation, error) {
	var operations []database.DBOperation
	for _, account := range state.Accounts {
		encoded, err := account.Account.MarshalBinary()
		if err != nil {
			return nil, err
		}
		operations = append(operations, database.NewUpdateOperation(database.TableAccount, bytes.Clone(account.Address[:]), encoded))
	}
	return operations, nil
}

func deltaOperationPayload(operations []database.DBOperation) int {
	total := 0
	for _, operation := range operations {
		total += len(operation.Key) + len(operation.Value)
	}
	return total
}

func TestAccountDeltaSparseWriteBudget(t *testing.T) {
	previous, next := deltaBenchmarkStates(8192)
	full, err := fullAccountRewrite(next)
	if err != nil {
		t.Fatal(err)
	}
	var delta []database.DBOperation
	if err := appendAccountDeltaOps(&delta, previous, next); err != nil {
		t.Fatal(err)
	}
	if len(delta) != 4 || len(full) != 1000 || deltaOperationPayload(delta)*250 != deltaOperationPayload(full) {
		t.Fatalf("sparse write budget changed: %d/%d ops, %d/%d payload bytes", len(delta), len(full), deltaOperationPayload(delta), deltaOperationPayload(full))
	}
	t.Logf("current-account writes: full=%d ops/%d bytes delta=%d ops/%d bytes; historical checkpoint remains full", len(full), deltaOperationPayload(full), len(delta), deltaOperationPayload(delta))
}

var accountDeltaBenchmarkSink []database.DBOperation

func BenchmarkAccountPersistenceSparse(b *testing.B) {
	for _, dataSize := range []int{0, 65536} {
		previous, next := deltaBenchmarkStates(dataSize)
		for _, method := range []string{"full-rewrite", "delta"} {
			b.Run(fmt.Sprintf("accounts1000/data%d/%s", dataSize, method), func(b *testing.B) {
				b.ReportAllocs()
				var operations []database.DBOperation
				b.ResetTimer()
				for index := 0; index < b.N; index++ {
					var err error
					operations = nil
					if method == "full-rewrite" {
						operations, err = fullAccountRewrite(next)
					} else {
						err = appendAccountDeltaOps(&operations, previous, next)
					}
					if err != nil {
						b.Fatal(err)
					}
					accountDeltaBenchmarkSink = operations
				}
				b.StopTimer()
				b.ReportMetric(float64(len(operations)), "account_ops/op")
				b.ReportMetric(float64(deltaOperationPayload(operations)), "payload_B/op")
			})
		}
	}
}
