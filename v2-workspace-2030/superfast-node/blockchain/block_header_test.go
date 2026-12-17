package blockchain

import (
	"encoding/json"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
	"testing"
)

func TestStoredHeaderChecksHashWithoutDecodingBody(t *testing.T) {
	db, err := database.OpenStore(database.DatabaseConfig{Path: t.TempDir(), Engine: database.EnginePebble, WAL: true, SyncWrites: true})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ledger := &Ledger{db: db}
	header := consensus.BlockHeader{ChainID: "header-fixture", Height: 1}
	hash, err := (consensus.BlockProposal{Header: header}).Hash()
	if err != nil {
		t.Fatal(err)
	}
	// A header-only read does not claim the body is valid. Full body validation
	// and historical receipt authentication retain their own strict paths.
	data, _ := json.Marshal(map[string]any{"header": header, "transactions": []string{"not binary"}})
	if err = db.Put(database.TableBlock, hash[:], data); err != nil {
		t.Fatal(err)
	}
	got, found, err := ledger.BlockHeaderByHash(hash)
	if err != nil || !found || got != header {
		t.Fatalf("header %v %v %v", got, found, err)
	}
	header.Height++
	data, _ = json.Marshal(map[string]any{"header": header})
	if err = db.Put(database.TableBlock, hash[:], data); err != nil {
		t.Fatal(err)
	}
	if _, _, err = ledger.BlockHeaderByHash(hash); err == nil {
		t.Fatal("changed header accepted under old hash")
	}
	if _, found, err = ledger.BlockHeaderByHash(structure.Hash{123}); err != nil || found {
		t.Fatal("unknown header found")
	}
}
