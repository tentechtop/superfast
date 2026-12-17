package blockchain

import (
	"bytes"
	"errors"
	"fmt"
	"testing"

	"superfast-node/database"
	"superfast-node/structure"
)

var errIndexIO = errors.New("injected transaction index I/O failure")

type observedIndexDatabase struct {
	database.Database
	writes          int
	transactions    int
	maxBatch        int
	maxPage         int
	failTransaction int
	failHeadRead    bool
	failIndexRead   bool
	failMarker      bool
	rejectIndexScan bool
	afterIndexRead  func()
}

func (db *observedIndexDatabase) Get(table database.Table, key []byte) ([]byte, error) {
	if db.failHeadRead && table == database.TableChain && bytes.Equal(key, chainHeadKey) {
		return nil, errIndexIO
	}
	return db.Database.Get(table, key)
}

func (db *observedIndexDatabase) Put(table database.Table, key, value []byte) error {
	db.writes++
	if db.failMarker && table == database.TableChain && bytes.Equal(key, transactionIndexReadyKey) {
		return errIndexIO
	}
	return db.Database.Put(table, key, value)
}

func (db *observedIndexDatabase) DataTransaction(operations []database.DBOperation) error {
	db.writes++
	db.transactions++
	if len(operations) > db.maxBatch {
		db.maxBatch = len(operations)
	}
	if db.transactions == db.failTransaction {
		return errIndexIO
	}
	return db.Database.DataTransaction(operations)
}

func (db *observedIndexDatabase) BeginReadTransaction() (database.ReadTransaction, error) {
	readTx, err := db.Database.BeginReadTransaction()
	if err != nil {
		return nil, err
	}
	return &observedIndexRead{ReadTransaction: readTx, owner: db}, nil
}

type observedIndexRead struct {
	database.ReadTransaction
	owner *observedIndexDatabase
}

func (tx *observedIndexRead) Get(table database.Table, key []byte) ([]byte, error) {
	if table == database.TableTxToBlock && tx.owner.failIndexRead {
		return nil, errIndexIO
	}
	value, err := tx.ReadTransaction.Get(table, key)
	if table == database.TableTxToBlock && tx.owner.afterIndexRead != nil {
		after := tx.owner.afterIndexRead
		tx.owner.afterIndexRead = nil
		after()
	}
	return value, err
}

func (tx *observedIndexRead) RangeQuery(table database.Table, start, end []byte) ([]database.KeyValue, error) {
	if table == database.TableTxToBlock && tx.owner.rejectIndexScan {
		return nil, errors.New("unexpected full transaction-index scan")
	}
	return tx.ReadTransaction.RangeQuery(table, start, end)
}

func (tx *observedIndexRead) RangeQueryWithLimit(table database.Table, start, end []byte, limit int) ([]database.KeyValue, error) {
	if table == database.TableTxToBlock {
		if tx.owner.rejectIndexScan {
			return nil, errors.New("unexpected transaction-index page scan")
		}
		if limit > tx.owner.maxPage {
			tx.owner.maxPage = limit
		}
	}
	return tx.ReadTransaction.RangeQueryWithLimit(table, start, end, limit)
}

func openIndexTestDatabase(t testing.TB, engine database.EngineType) database.Database {
	t.Helper()
	db, err := database.NewDatabase(database.DatabaseConfig{Path: t.TempDir(), Engine: engine, WAL: true})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

func commitIndexTestTransactions(t *testing.T, ledger *Ledger, count int, tag string) ([]string, structure.Hash) {
	t.Helper()
	proposal, next := testProposalFromHead(t, ledger.Head(), ledger.State(), ledger.Head().Slot+1, ledger.Head().Height+1, tag)
	payer, recipient := testKeyPair(t, "staker-a"), testKeyPair(t, tag+"-recipient")
	ids := make([]string, 0, count)
	for index := 0; index < count; index++ {
		transaction, err := NewTransferTransaction(payer, recipient.PublicKey, uint64(index+1), ledger.Head().BlockHash)
		if err != nil {
			t.Fatal(err)
		}
		proposal.Transactions = append(proposal.Transactions, transaction)
		id, err := transaction.TxIDString()
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	head, err := ledger.CommitBlock(CommitBlockRequest{Proposal: proposal, NextState: next})
	if err != nil {
		t.Fatal(err)
	}
	return ids, head.BlockHash
}

func TestPersistentTransactionIndexDoesNotRetainHistoricalMapOrScanOnReload(t *testing.T) {
	for _, engine := range []database.EngineType{database.EnginePebble, database.EngineLevelDB} {
		t.Run(string(engine), func(t *testing.T) {
			db := openIndexTestDatabase(t, engine)
			ledger, err := LoadOrCreateLedger(db, testGenesis(t))
			if err != nil {
				t.Fatal(err)
			}
			ids, hash := commitIndexTestTransactions(t, ledger, 300, "index-owned-by-disk")
			if ledger.committedTransactions != nil {
				t.Fatal("persistent commit retained a historical RAM index")
			}
			observed := &observedIndexDatabase{Database: db, rejectIndexScan: true}
			reloaded, err := LoadOrCreateLedger(observed, testGenesis(t))
			if err != nil {
				t.Fatal(err)
			}
			if reloaded.committedTransactions != nil {
				t.Fatal("persistent reload materialized historical transaction IDs")
			}
			for _, id := range []string{ids[0], ids[150], ids[299]} {
				found, err := reloaded.HasCommittedTransaction(id)
				if err != nil || !found {
					t.Fatalf("committed ID missing: %v, %v", found, err)
				}
				_, actualHash, found, err := reloaded.TransactionByID(id)
				if err != nil || !found || actualHash != hash {
					t.Fatalf("historical block lookup failed: %v, %v", found, err)
				}
			}
		})
	}
}

func TestUnmarkedIndexMigrationRepairsMissingCorruptAndStaleEntriesInBoundedBatches(t *testing.T) {
	for _, engine := range []database.EngineType{database.EnginePebble, database.EngineLevelDB} {
		t.Run(string(engine), func(t *testing.T) {
			db := openIndexTestDatabase(t, engine)
			ledger, err := LoadOrCreateLedger(db, testGenesis(t))
			if err != nil {
				t.Fatal(err)
			}
			ids, hash := commitIndexTestTransactions(t, ledger, 300, "index-migration")
			if err := db.Delete(database.TableChain, transactionIndexReadyKey); err != nil {
				t.Fatal(err)
			}
			if err := db.Delete(database.TableTxToBlock, []byte(ids[1])); err != nil {
				t.Fatal(err)
			}
			if err := db.Put(database.TableTxToBlock, []byte(ids[2]), []byte{1}); err != nil {
				t.Fatal(err)
			}
			if err := db.Put(database.TableTxToBlock, []byte("stale-fork"), hash[:]); err != nil {
				t.Fatal(err)
			}
			observed := &observedIndexDatabase{Database: db}
			if err := ensureCommittedTransactionIndex(observed, ledger.Head()); err != nil {
				t.Fatal(err)
			}
			if observed.maxBatch > transactionIndexBatchSize || observed.maxPage != transactionIndexBatchSize {
				t.Fatalf("migration escaped batch bound: writes=%d, page=%d", observed.maxBatch, observed.maxPage)
			}
			for _, id := range ids {
				stored, err := db.Get(database.TableTxToBlock, []byte(id))
				if err != nil || !bytes.Equal(stored, hash[:]) {
					t.Fatalf("failed to rebuild %s: %x, %v", id, stored, err)
				}
			}
			if stale, err := db.Get(database.TableTxToBlock, []byte("stale-fork")); err != nil || len(stale) != 0 {
				t.Fatalf("stale fork ID survived rebuild: %x, %v", stale, err)
			}
			observed.rejectIndexScan = true
			if err := ensureCommittedTransactionIndex(observed, ledger.Head()); err != nil {
				t.Fatalf("marked index was scanned again: %v", err)
			}
		})
	}
}

func TestIndexMigrationFailureNeverPublishesReadinessAndCanRetry(t *testing.T) {
	for _, phase := range []string{"clear", "rebuild", "marker"} {
		t.Run(phase, func(t *testing.T) {
			db := openIndexTestDatabase(t, database.EnginePebble)
			ledger, err := LoadOrCreateLedger(db, testGenesis(t))
			if err != nil {
				t.Fatal(err)
			}
			ids, hash := commitIndexTestTransactions(t, ledger, 300, "restartable-index-migration")
			if err := db.Delete(database.TableChain, transactionIndexReadyKey); err != nil {
				t.Fatal(err)
			}
			before, err := db.Get(database.TableChain, chainHeadKey)
			if err != nil {
				t.Fatal(err)
			}
			observed := &observedIndexDatabase{Database: db, failTransaction: 2}
			if phase == "rebuild" {
				observed.failTransaction = 5
			} else if phase == "marker" {
				observed.failTransaction, observed.failMarker = 0, true
			}
			if err := ensureCommittedTransactionIndex(observed, ledger.Head()); !errors.Is(err, errIndexIO) {
				t.Fatalf("expected migration failure: %v", err)
			}
			if marker, _ := db.Get(database.TableChain, transactionIndexReadyKey); len(marker) != 0 {
				t.Fatal("partial migration was published as ready")
			}
			after, err := db.Get(database.TableChain, chainHeadKey)
			if err != nil || !bytes.Equal(before, after) {
				t.Fatal("derived-index migration modified the durable chain head")
			}
			observed.failTransaction, observed.failMarker = 0, false
			if err := ensureCommittedTransactionIndex(observed, ledger.Head()); err != nil {
				t.Fatalf("retry failed: %v", err)
			}
			for _, id := range ids {
				stored, err := db.Get(database.TableTxToBlock, []byte(id))
				if err != nil || !bytes.Equal(stored, hash[:]) {
					t.Fatalf("incomplete retry: %s, %v", id, err)
				}
			}
		})
	}
}

func TestIndexCorruptionAndIOErrorsReachQueriesAndReplayChecks(t *testing.T) {
	db := openIndexTestDatabase(t, database.EnginePebble)
	ledger, err := LoadOrCreateLedger(db, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	ids, _ := commitIndexTestTransactions(t, ledger, 1, "index-read-errors")
	proposal, _, _, err := ledger.TransactionByID(ids[0])
	if err != nil {
		t.Fatal(err)
	}
	for _, size := range []int{1, 31, 33, 64} {
		t.Run(fmt.Sprint(size), func(t *testing.T) {
			if err := db.Put(database.TableTxToBlock, []byte(ids[0]), make([]byte, size)); err != nil {
				t.Fatal(err)
			}
			if _, err := ledger.HasCommittedTransaction(ids[0]); err == nil {
				t.Fatal("malformed persistent index was treated as a committed/absent transaction")
			}
			if _, _, _, err := ledger.TransactionByID(ids[0]); err == nil {
				t.Fatal("malformed lookup index was ignored")
			}
			next, state := testProposalFromHead(t, ledger.Head(), ledger.State(), 2, 2, "malformed-index-replay")
			next.Transactions = proposal.Transactions
			if _, err := ledger.CommitBlock(CommitBlockRequest{Proposal: next, NextState: state}); err == nil {
				t.Fatal("malformed index allowed a replay")
			}
		})
	}
	observed := &observedIndexDatabase{Database: db, failIndexRead: true}
	ledger.db = observed
	if _, err := ledger.HasCommittedTransaction(ids[0]); !errors.Is(err, errIndexIO) {
		t.Fatal(err)
	}
	if _, _, _, err := ledger.TransactionByID(ids[0]); !errors.Is(err, errIndexIO) {
		t.Fatal(err)
	}
	next, state := testProposalFromHead(t, ledger.Head(), ledger.State(), 2, 2, "read-failed-replay")
	next.Transactions = proposal.Transactions
	if _, err := ledger.CommitBlock(CommitBlockRequest{Proposal: next, NextState: state}); !errors.Is(err, errIndexIO) || observed.writes != 0 {
		t.Fatalf("index I/O failure was bypassed: %v, writes=%d", err, observed.writes)
	}
}

func TestChainHeadReadFailureDoesNotInitializeOrWriteGenesis(t *testing.T) {
	for _, populated := range []bool{false, true} {
		t.Run(fmt.Sprint("populated=", populated), func(t *testing.T) {
			db := openIndexTestDatabase(t, database.EnginePebble)
			if populated {
				ledger, err := LoadOrCreateLedger(db, testGenesis(t))
				if err != nil {
					t.Fatal(err)
				}
				commitIndexTestTransactions(t, ledger, 1, "preserved-head")
			}
			observed := &observedIndexDatabase{Database: db, failHeadRead: true}
			if ledger, err := LoadOrCreateLedger(observed, testGenesis(t)); !errors.Is(err, errIndexIO) || ledger != nil || observed.writes != 0 {
				t.Fatalf("failed head read initialized genesis: ledger=%v, err=%v, writes=%d", ledger != nil, err, observed.writes)
			}
		})
	}
}

func TestImportedSnapshotTransactionIndexIsAtomicAndSurvivesReload(t *testing.T) {
	db := openIndexTestDatabase(t, database.EnginePebble)
	ledger, err := LoadOrCreateLedger(db, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	before := ledger.Head()
	proposal, state := testProposalFromParent(t, Head{ChainID: before.ChainID, Height: 9, Slot: 99, BlockHash: testHash(t, "index-import-parent")}, ledger.State(), 100, 10, "index-import")
	transaction, err := NewTransferTransaction(testKeyPair(t, "staker-a"), testKeyPair(t, "index-import-recipient").PublicKey, 1, before.BlockHash)
	if err != nil {
		t.Fatal(err)
	}
	proposal.Transactions = []structure.Transaction{transaction}
	id, _ := transaction.TxIDString()
	hash, err := proposal.Hash()
	if err != nil {
		t.Fatal(err)
	}
	qc := testRewardLedgerQC(100, 10, hash, 6, []string{"validator-a", "validator-b", "validator-c"}, 10)
	request := ImportSnapshotRequest{Proposal: proposal, State: state, QC: &qc}
	observed := &observedIndexDatabase{Database: db, failTransaction: 1}
	ledger.db = observed
	if _, err := ledger.ImportFinalizedSnapshot(request); !errors.Is(err, errIndexIO) {
		t.Fatal(err)
	}
	if ledger.Head() != before {
		t.Fatal("failed import published its chain head")
	}
	if value, _ := db.Get(database.TableTxToBlock, []byte(id)); len(value) != 0 {
		t.Fatal("failed import published its transaction index")
	}
	observed.failTransaction = 0
	if _, err := ledger.ImportFinalizedSnapshot(request); err != nil {
		t.Fatal(err)
	}
	for _, view := range []*Ledger{ledger, mustReloadIndexLedger(t, db)} {
		_, actual, found, err := view.TransactionByID(id)
		if err != nil || !found || actual != hash || view.committedTransactions != nil {
			t.Fatalf("imported disk index missing: %v, %v", found, err)
		}
	}
}

func mustReloadIndexLedger(t *testing.T, db database.Database) *Ledger {
	t.Helper()
	ledger, err := LoadOrCreateLedger(db, testGenesis(t))
	if err != nil {
		t.Fatal(err)
	}
	return ledger
}

func TestInMemoryLedgerKeepsReplayIndex(t *testing.T) {
	ledger := mustReloadIndexLedger(t, nil)
	ids, _ := commitIndexTestTransactions(t, ledger, 1, "memory-replay-index")
	if len(ledger.committedTransactions) != 1 {
		t.Fatal("in-memory ledger lost its authoritative index")
	}
	if found, err := ledger.HasCommittedTransaction(ids[0]); err != nil || !found {
		t.Fatalf("in-memory committed ID lost: %v, %v", found, err)
	}
	if err := ledger.rejectCommittedTransactionIDsLocked(ids); !errors.Is(err, ErrInvalidCommit) {
		t.Fatal("in-memory replay accepted")
	}
}

func TestTransactionLookupUsesOneSnapshotForIndexAndBlock(t *testing.T) {
	db := openIndexTestDatabase(t, database.EnginePebble)
	ledger := mustReloadIndexLedger(t, db)
	ids, hash := commitIndexTestTransactions(t, ledger, 1, "index-snapshot")
	observed := &observedIndexDatabase{Database: db}
	observed.afterIndexRead = func() {
		// Simulate a concurrent atomic replacement between the two reads. A
		// second snapshot would now miss the block selected by the first one.
		if err := db.DataTransaction([]database.DBOperation{
			database.NewDeleteOperation(database.TableTxToBlock, []byte(ids[0])),
			database.NewDeleteOperation(database.TableBlock, hash[:]),
		}); err != nil {
			t.Fatal(err)
		}
	}
	ledger.db = observed
	_, actual, found, err := ledger.TransactionByID(ids[0])
	if err != nil || !found || actual != hash {
		t.Fatalf("lookup mixed snapshots: found=%v, err=%v", found, err)
	}
}

func TestPersistentReorganizationPublishesOnlyCanonicalTransactionIndex(t *testing.T) {
	db := openIndexTestDatabase(t, database.EnginePebble)
	ledger := mustReloadIndexLedger(t, db)
	commitIndexTestTransactions(t, ledger, 1, "reorg-shared")
	ancestor, stateOne := ledger.Head(), ledger.State()
	oldIDs, _ := commitIndexTestTransactions(t, ledger, 1, "reorg-old")
	newBlock, newState := testProposalFromParent(t, ancestor, stateOne, 12, 2, "reorg-new")
	transaction, err := NewTransferTransaction(testKeyPair(t, "staker-a"), testKeyPair(t, "reorg-new-recipient").PublicKey, 1, ancestor.BlockHash)
	if err != nil {
		t.Fatal(err)
	}
	newBlock.Transactions = []structure.Transaction{transaction}
	newID, _ := transaction.TxIDString()
	newHash, err := ledger.SaveBlockCandidate(CommitBlockRequest{Proposal: newBlock, NextState: newState})
	if err != nil {
		t.Fatal(err)
	}
	third, thirdState := testProposalFromParent(t, Head{ChainID: newBlock.Header.ChainID, Height: 2, Slot: 12, BlockHash: newHash, QCHash: ancestor.QCHash}, newState, 13, 3, "reorg-third")
	tipHash, err := ledger.SaveBlockCandidate(CommitBlockRequest{Proposal: third, NextState: thirdState})
	if err != nil {
		t.Fatal(err)
	}
	observed := &observedIndexDatabase{Database: db, failTransaction: 1}
	ledger.db = observed
	before := ledger.Head()
	if _, err := ledger.ReorganizeTo(tipHash); !errors.Is(err, errIndexIO) {
		t.Fatal(err)
	}
	if found, err := ledger.HasCommittedTransaction(oldIDs[0]); err != nil || !found || ledger.Head() != before {
		t.Fatalf("failed reorg lost canonical data: %v, %v", found, err)
	}
	if found, err := ledger.HasCommittedTransaction(newID); err != nil || found {
		t.Fatalf("failed reorg exposed a candidate transaction: %v, %v", found, err)
	}
	observed.failTransaction = 0
	decision, err := ledger.ReorganizeTo(tipHash)
	if err != nil || !decision.Accepted || !decision.Reorganized {
		t.Fatalf("valid reorganization failed: %+v, %v", decision, err)
	}
	for _, view := range []*Ledger{ledger, mustReloadIndexLedger(t, db)} {
		if found, err := view.HasCommittedTransaction(oldIDs[0]); err != nil || found {
			t.Fatalf("rolled-back transaction stayed canonical: %v, %v", found, err)
		}
		_, actual, found, err := view.TransactionByID(newID)
		if err != nil || !found || actual != newHash || view.committedTransactions != nil {
			t.Fatalf("new canonical transaction missing: %v, %v", found, err)
		}
	}
}

func TestIndexMigrationRejectsBadCanonicalHeightAndReadinessMarker(t *testing.T) {
	db := openIndexTestDatabase(t, database.EnginePebble)
	ledger := mustReloadIndexLedger(t, db)
	_, hash := commitIndexTestTransactions(t, ledger, 1, "migration-corrupt-height")
	if err := db.Put(database.TableChain, transactionIndexReadyKey, []byte{2}); err != nil {
		t.Fatal(err)
	}
	observed := &observedIndexDatabase{Database: db}
	if err := ensureCommittedTransactionIndex(observed, ledger.Head()); err == nil || observed.writes != 0 {
		t.Fatal("invalid readiness marker was silently accepted or rewritten")
	}
	if err := db.Delete(database.TableChain, transactionIndexReadyKey); err != nil {
		t.Fatal(err)
	}
	if err := db.Put(database.TableHeightToHash, uint64Key(1), hash[:31]); err != nil {
		t.Fatal(err)
	}
	if err := ensureCommittedTransactionIndex(observed, ledger.Head()); err == nil {
		t.Fatal("corrupt canonical height index was ignored during migration")
	}
	if marker, _ := db.Get(database.TableChain, transactionIndexReadyKey); len(marker) != 0 {
		t.Fatal("failed canonical validation published readiness")
	}
}
