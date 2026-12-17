package blockchain

import (
	"bytes"
	"errors"
	"math"
	"testing"

	"superfast-node/database"
	"superfast-node/structure"
)

func TestImportReplacementRemovesSameHeightTransactionIndexesAtomically(t *testing.T) {
	for _, engine := range []database.EngineType{database.EnginePebble, database.EngineLevelDB} {
		for _, rewind := range []bool{false, true} {
			name := string(engine) + "/same-height"
			if rewind {
				name = string(engine) + "/rewind"
			}
			t.Run(name, func(t *testing.T) {
				db := openIndexTestDatabase(t, engine)
				ledger := mustReloadIndexLedger(t, db)
				commonIDs, _ := commitIndexTestTransactions(t, ledger, 1, "import-common")
				ancestor, ancestorState := ledger.Head(), ledger.State()
				oldIDs, oldHash := commitIndexTestTransactions(t, ledger, 1, "import-replaced-height")
				if rewind {
					descendantIDs, _ := commitIndexTestTransactions(t, ledger, 1, "import-descendant")
					oldIDs = append(oldIDs, descendantIDs...)
				}
				before := ledger.Head()
				beforeBytes, err := db.Get(database.TableChain, chainHeadKey)
				if err != nil {
					t.Fatal(err)
				}
				fork, forkState := testProposalFromParent(t, ancestor, ancestorState, 20, 2, "import-replacement")
				transaction, err := NewTransferTransaction(testKeyPair(t, "staker-a"), testKeyPair(t, "import-replacement-recipient").PublicKey, 1, ancestor.BlockHash)
				if err != nil {
					t.Fatal(err)
				}
				fork.Transactions = []structure.Transaction{transaction}
				newID, err := transaction.TxIDString()
				if err != nil {
					t.Fatal(err)
				}
				newHash, err := fork.Hash()
				if err != nil || newHash == oldHash {
					t.Fatalf("invalid fork fixture: %v", err)
				}
				request := testImportSnapshotRequest(t, fork, forkState)
				observed := &observedIndexDatabase{Database: db, failTransaction: 1}
				ledger.db = observed
				if _, err := ledger.ImportFinalizedSnapshot(request); !errors.Is(err, errIndexIO) {
					t.Fatalf("expected atomic import failure: %v", err)
				}
				afterBytes, err := db.Get(database.TableChain, chainHeadKey)
				if err != nil || ledger.Head() != before || !bytes.Equal(beforeBytes, afterBytes) {
					t.Fatalf("failed replacement changed chain head: %v", err)
				}
				for _, id := range oldIDs {
					if found, err := ledger.HasCommittedTransaction(id); err != nil || !found {
						t.Fatalf("failed replacement removed old canonical ID: %v, %v", found, err)
					}
				}
				if found, err := ledger.HasCommittedTransaction(newID); err != nil || found {
					t.Fatalf("failed replacement exposed new ID: %v, %v", found, err)
				}
				observed.failTransaction = 0
				if _, err := ledger.ImportFinalizedSnapshot(request); err != nil {
					t.Fatal(err)
				}
				for _, view := range []*Ledger{ledger, mustReloadIndexLedger(t, db)} {
					if head := view.Head(); head.Height != 2 || head.FinalizedHeight != 2 || head.BlockHash != newHash {
						t.Fatal("replacement did not publish its finalized head")
					}
					for _, id := range oldIDs {
						if found, err := view.HasCommittedTransaction(id); err != nil || found {
							t.Fatalf("noncanonical old ID survived import: %v, %v", found, err)
						}
						if _, _, found, err := view.TransactionByID(id); err != nil || found {
							t.Fatalf("lookup returned a replaced block: %v, %v", found, err)
						}
					}
					_, hash, found, err := view.TransactionByID(newID)
					if err != nil || !found || hash != newHash {
						t.Fatalf("new canonical ID missing: %v, %v", found, err)
					}
					if found, err := view.HasCommittedTransaction(commonIDs[0]); err != nil || !found {
						t.Fatalf("replacement removed common prefix ID: %v, %v", found, err)
					}
					history, err := view.AddressHistory(testKeyPair(t, "staker-a").PublicKey, "", 100)
					if err != nil || len(history.Records) != 2 {
						t.Fatalf("replacement left stale address-history rows: count=%d, err=%v", len(history.Records), err)
					}
					for _, record := range history.Records {
						if record.TransactionID != commonIDs[0] && record.TransactionID != newID {
							t.Fatalf("address history exposed noncanonical transaction %s", record.TransactionID)
						}
					}
				}
			})
		}
	}
}

type wrapGuardIndexDatabase struct{ database.Database }

func (db wrapGuardIndexDatabase) BeginReadTransaction() (database.ReadTransaction, error) {
	readTx, err := db.Database.BeginReadTransaction()
	if err != nil {
		return nil, err
	}
	return wrapGuardIndexRead{readTx}, nil
}

type wrapGuardIndexRead struct{ database.ReadTransaction }

func (read wrapGuardIndexRead) Get(table database.Table, key []byte) ([]byte, error) {
	if table == database.TableHeightToHash {
		if !bytes.Equal(key, uint64Key(math.MaxUint64)) {
			return nil, errors.New("height wrapped after missing final height")
		}
		return nil, nil // Sparse imported histories may omit this height.
	}
	return read.ReadTransaction.Get(table, key)
}

func TestImportRollbackMissingMaxUint64HeightDoesNotWrap(t *testing.T) {
	db := openIndexTestDatabase(t, database.EnginePebble)
	ledger := &Ledger{db: wrapGuardIndexDatabase{db}, head: Head{Height: math.MaxUint64}}
	operations, ids, err := ledger.collectImportedSnapshotRollbackOpsLocked(math.MaxUint64)
	if err != nil || len(operations) != 0 || len(ids) != 0 {
		t.Fatalf("missing final height wrapped into unrelated history: %v", err)
	}
}
