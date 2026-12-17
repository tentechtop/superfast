package blockchain

import (
	"encoding/json"
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

// BlockHeaderByHash reads the authenticated header without decoding every
// historical transaction and receipt. BLOCKHASH follows this exact parent
// branch, including stored prepared blocks, rather than a canonical height.
func (ledger *Ledger) BlockHeaderByHash(hash structure.Hash) (consensus.BlockHeader, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.closed {
		return consensus.BlockHeader{}, false, ErrLedgerClosed
	}
	if ledger.db == nil {
		return consensus.BlockHeader{}, false, nil
	}
	data, err := ledger.db.Get(database.TableBlock, hash[:])
	if err != nil || len(data) == 0 {
		return consensus.BlockHeader{}, false, err
	}
	var stored struct {
		Header consensus.BlockHeader `json:"header"`
	}
	if err = json.Unmarshal(data, &stored); err != nil {
		return consensus.BlockHeader{}, false, err
	}
	digest, err := (consensus.BlockProposal{Header: stored.Header}).Hash()
	if err != nil || digest != hash {
		return consensus.BlockHeader{}, false, fmt.Errorf("blockchain: stored header hash mismatch")
	}
	return stored.Header, true, nil
}
