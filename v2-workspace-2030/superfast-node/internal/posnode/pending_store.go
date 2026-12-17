package posnode

import (
	"encoding/base64"
	"encoding/json"
	"fmt"

	"superfast-node/database"
	"superfast-node/internal/txpool"
	"superfast-node/structure"
)

var mempoolKeyPrefix = []byte("pos/mempool/")

type storedMempoolTransaction struct {
	Transaction string `json:"transaction"`
	SubmitTime  int64  `json:"submit_time"`
	Fee         uint64 `json:"fee"`
}
type pendingStore struct{ node *posNode }

func (s pendingStore) PutBatch(transactions []structure.Transaction) error {
	if s.node.db == nil {
		return nil
	}
	ops := make([]database.DBOperation, 0, len(transactions))
	for _, tx := range transactions {
		id, err := tx.TxIDString()
		if err != nil {
			return err
		}
		wire, err := tx.MarshalBinary()
		if err != nil {
			return err
		}
		data, err := json.Marshal(storedMempoolTransaction{base64.StdEncoding.EncodeToString(wire), tx.SubmitTime, tx.Fee})
		if err != nil {
			return err
		}
		ops = append(ops, database.NewUpdateOperation(database.TableChain, mempoolKey(id), data))
	}
	return s.node.db.DataTransaction(ops)
}

func (s pendingStore) Put(id string, tx structure.Transaction) error {
	if s.node.db == nil {
		return nil
	}
	wire, err := tx.MarshalBinary()
	if err != nil {
		return err
	}
	data, err := json.Marshal(storedMempoolTransaction{base64.StdEncoding.EncodeToString(wire), tx.SubmitTime, tx.Fee})
	if err != nil {
		return err
	}
	return s.node.db.Put(database.TableChain, mempoolKey(id), data)
}
func (s pendingStore) Delete(ids []string) error {
	if s.node.db == nil {
		return nil
	}
	ops := make([]database.DBOperation, 0, len(ids))
	for _, id := range ids {
		ops = append(ops, database.NewDeleteOperation(database.TableChain, mempoolKey(id)))
	}
	return s.node.db.DataTransaction(ops)
}
func (node *posNode) pendingPool() *txpool.Pool {
	node.pendingInit.Lock()
	defer node.pendingInit.Unlock()
	if node.pending == nil {
		node.pending = txpool.New(node.config.MempoolMaxTransactions, node.config.MempoolMaxBytes, pendingStore{node})
	}
	return node.pending
}
func (node *posNode) pendingSnapshot() []structure.Transaction { return node.pendingPool().Snapshot() }
func (node *posNode) pendingCount() int                        { return node.pendingPool().Len() }
func mempoolKey(id string) []byte {
	return append(append([]byte(nil), mempoolKeyPrefix...), []byte(id)...)
}
func (node *posNode) persistMempoolTransaction(id string, tx structure.Transaction) error {
	return (pendingStore{node}).Put(id, tx)
}
func (node *posNode) removePendingLocked(ids []string) error {
	if err := node.pendingPool().Remove(ids); err != nil {
		node.reportFailure(err)
		return err
	}
	return nil
}
func (node *posNode) mempoolTransactionByID(id string) (structure.Transaction, bool) {
	return node.pendingPool().Get(id)
}
func (node *posNode) mempoolTransactionByIDLocked(id string) (structure.Transaction, bool) {
	return node.pendingPool().Get(id)
}
func pendingRecordID(key []byte, tx structure.Transaction) (string, error) {
	id, err := tx.TxIDString()
	if err != nil {
		return "", err
	}
	if string(key) != string(mempoolKey(id)) {
		return "", fmt.Errorf("pending record key does not match signed transaction")
	}
	return id, nil
}
