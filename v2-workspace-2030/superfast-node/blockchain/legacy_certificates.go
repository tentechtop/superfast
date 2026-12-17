package blockchain

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
	"time"
)

// SaveQC 保存最高 QC + 下一次出块必须引用最新确认凭证。
func (ledger *Ledger) SaveQC(qc consensus.QuorumCertificate) (savedHead Head, err error) {
	startedAt := time.Now()
	var qcHash structure.Hash
	promoted := false
	ledger.mutex.Lock()
	logger := ledger.loggerLocked()
	savedHead = ledger.head
	defer func() {
		logQCSave(logger, qc, qcHash, savedHead, promoted, startedAt, err)
	}()
	defer ledger.mutex.Unlock()
	if ledger.hotStuff2Finality {
		return Head{}, fmt.Errorf("%w: legacy QC cannot update a HotStuff-2 ledger", ErrInvalidCommit)
	}
	if ledger.closed {
		return Head{}, ErrLedgerClosed
	}
	if err := qc.Validate(); err != nil {
		return Head{}, err
	}
	if qc.Type != consensus.VoteTypeConfirm {
		return Head{}, fmt.Errorf("%w: only confirm qc can be persisted as a block certificate", ErrInvalidCommit)
	}
	qcHash, err = HashCanonicalQC(qc)
	if err != nil {
		return Head{}, err
	}
	fullQCHash, err := HashQC(qc)
	if err != nil {
		return Head{}, err
	}
	nextHead := ledger.head
	if ledger.db != nil {
		readTx, err := ledger.db.BeginReadTransaction()
		if err != nil {
			return Head{}, fmt.Errorf("blockchain: begin qc snapshot: %w", err)
		}
		defer readTx.Close()
		bestBlockQC := qc
		updateBlockQC := true
		currentBlockQC, blockQCExists, err := readStoredQCByBlockHash(readTx, qc.BlockHash)
		if err != nil {
			return Head{}, err
		}
		if blockQCExists && !isBetterRewardQC(qc, currentBlockQC) {
			bestBlockQC = currentBlockQC
			updateBlockQC = false
		}
		promoteHeadQC, promoteErr := shouldPromoteHeadQC(readTx, nextHead, bestBlockQC)
		if promoteErr != nil {
			return Head{}, promoteErr
		}
		qcBytes, err := qc.MarshalBinary()
		if err != nil {
			return Head{}, fmt.Errorf("blockchain: marshal qc: %w", err)
		}
		operations := []database.DBOperation{
			database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcKeyPrefix, fullQCHash), qcBytes),
		}
		if updateBlockQC {
			operations = append(operations,
				database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcBlockKeyPrefix, qc.BlockHash), qcBytes),
				database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcKeyPrefix, qcHash), qcBytes),
			)
		}
		if promoteHeadQC {
			bestQCHash, err := HashCanonicalQC(bestBlockQC)
			if err != nil {
				return Head{}, err
			}
			bestQCBytes, err := bestBlockQC.MarshalBinary()
			if err != nil {
				return Head{}, fmt.Errorf("blockchain: marshal best qc: %w", err)
			}
			operations = append(operations, database.NewUpdateOperation(database.TableChain, prefixedHashKey(qcKeyPrefix, bestQCHash), bestQCBytes))
			nextHead.QCHash = bestQCHash
			nextHead.UpdatedAtMs = time.Now().UnixMilli()
			headBytes, err := marshalHead(nextHead)
			if err != nil {
				return Head{}, err
			}
			operations = append(operations, database.NewUpdateOperation(database.TableChain, chainHeadKey, headBytes))
		}
		if err := ledger.db.DataTransaction(operations); err != nil {
			return Head{}, err
		}
		if !promoteHeadQC {
			return nextHead, nil
		}
		promoted = true
		ledger.head = nextHead
		ledger.publishHeadLocked()
		savedHead = nextHead
		return nextHead, nil
	}
	nextHead.QCHash = qcHash
	nextHead.UpdatedAtMs = time.Now().UnixMilli()
	promoted = true
	ledger.head = nextHead
	ledger.publishHeadLocked()
	savedHead = nextHead
	return nextHead, nil
}
