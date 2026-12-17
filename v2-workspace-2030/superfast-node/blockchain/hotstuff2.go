package blockchain

import (
	"encoding/json"
	"fmt"

	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

var HotStuff2SafetyStateKey = []byte("posnode:hotstuff2:safety:v1")

func (ledger *Ledger) EnableHotStuff2Finality() error {
	ledger.mutex.Lock()
	defer ledger.mutex.Unlock()
	if ledger.head.Height > 0 {
		if ledger.db == nil {
			return fmt.Errorf("blockchain: HotStuff-2 cannot replace an unverified existing ledger")
		}
		data, err := ledger.db.Get(database.TableCheckpoint, hotStuff2ProofKey(ledger.head.BlockHash))
		if err != nil {
			return err
		}
		if len(data) == 0 {
			return fmt.Errorf("blockchain: existing ledger has no HotStuff-2 proof; use an isolated network")
		}
	}
	ledger.hotStuff2Finality = true
	ledger.publishHeadLocked()
	return nil
}

func (ledger *Ledger) BlockOutcomesByHash(hash structure.Hash) ([]structure.TransactionOutcome, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.db == nil {
		return nil, nil
	}
	data, err := ledger.db.Get(database.TableBlock, hash[:])
	if err != nil || len(data) == 0 {
		return nil, err
	}
	return verifiedStoredOutcomes(data, hash)
}

// Snapshot must come from the locally authenticated epoch transition, never
// directly from a peer. Descendants prove indirect commits of an ancestor.
type HotStuff2Finality struct {
	Proof       consensus.HotStuff2CommitProof
	Snapshot    consensus.EpochSnapshot
	Descendants []consensus.BlockProposal
	SafetyState *consensus.HotStuff2State `json:",omitempty"`
}

func (ledger *Ledger) CommitHotStuff2Block(request CommitBlockRequest, finality HotStuff2Finality) (Head, error) {
	if len(request.Proposal.Transactions) > 0 {
		if len(request.TransactionOutcomes) != len(request.Proposal.Transactions) {
			return Head{}, fmt.Errorf("%w: missing authenticated receipts", ErrInvalidCommit)
		}
		for _, o := range request.TransactionOutcomes {
			if o.Receipt == nil || o.Receipt.ChainID != request.Proposal.Header.ChainID {
				return Head{}, fmt.Errorf("%w: receipt chain mismatch", ErrInvalidCommit)
			}
		}
		root, err := structure.ReceiptRoot(request.TransactionOutcomes)
		if err != nil || root != request.Proposal.Header.ReceiptRoot {
			return Head{}, fmt.Errorf("%w: receipt root mismatch: %v", ErrInvalidCommit, err)
		}
	}
	ledger.mutex.RLock()
	enabled := ledger.hotStuff2Finality
	ledger.mutex.RUnlock()
	if !enabled {
		return Head{}, fmt.Errorf("%w: HotStuff-2 ledger mode is not enabled", ErrInvalidCommit)
	}
	if request.QC != nil {
		return Head{}, fmt.Errorf("%w: legacy QC in HotStuff-2 commit", ErrInvalidCommit)
	}
	if request.Proposal.Header.ChainID != ledger.Head().ChainID {
		return Head{}, fmt.Errorf("%w: HotStuff-2 chain mismatch", ErrInvalidCommit)
	}
	request.hotStuff2 = &finality
	return ledger.CommitBlock(request)
}

func verifyHotStuff2Finality(proposal consensus.BlockProposal, finality HotStuff2Finality) error {
	return verifyHotStuff2FinalityWithVerifier(proposal, finality, nil)
}

func (ledger *Ledger) HotStuff2ProofVerifier() *consensus.HotStuff2ProofVerifier {
	return &ledger.proofVerifier
}

func verifyHotStuff2FinalityWithVerifier(proposal consensus.BlockProposal, finality HotStuff2Finality, verifier *consensus.HotStuff2ProofVerifier) error {
	if proposal.Header.ConsensusProtocol != consensus.HotStuff2Protocol || proposal.Header.EpochSnapshotRoot != finality.Snapshot.SnapshotStateRoot || proposal.Header.EpochID != finality.Snapshot.EpochID {
		return fmt.Errorf("%w: HotStuff-2 epoch or protocol mismatch", ErrInvalidCommit)
	}
	verify := consensus.VerifyHotStuff2CommitProof
	if verifier != nil {
		verify = verifier.Verify
	}
	if err := verify(proposal.Header.ChainID, finality.Snapshot, finality.Proof); err != nil {
		return fmt.Errorf("%w: %v", ErrInvalidCommit, err)
	}
	current := proposal
	for index := 0; ; index++ {
		leader, exists := finality.Snapshot.ValidatorByID(current.Header.LeaderID)
		if !exists || current.Header.ChainID != proposal.Header.ChainID || current.Header.EpochID != proposal.Header.EpochID || current.Header.EpochSnapshotRoot != proposal.Header.EpochSnapshotRoot || current.Header.ConsensusProtocol != consensus.HotStuff2Protocol {
			return fmt.Errorf("%w: invalid HotStuff-2 ancestry", ErrInvalidCommit)
		}
		if err := current.VerifyLeaderSignature(leader.ConsensusPublicKey); err != nil {
			return err
		}
		hash, err := current.Hash()
		if err != nil {
			return err
		}
		if index == len(finality.Descendants) {
			if hash != finality.Proof.Commit.BlockHash || current.Header.Height != finality.Proof.Commit.Height || current.Header.Slot != finality.Proof.Commit.View {
				return fmt.Errorf("%w: HotStuff-2 certificate does not certify this branch", ErrInvalidCommit)
			}
			break
		}
		next := finality.Descendants[index]
		if next.Header.ParentHash != hash || next.Header.Height != current.Header.Height+1 || next.Header.Slot <= current.Header.Slot {
			return fmt.Errorf("%w: broken HotStuff-2 ancestry", ErrInvalidCommit)
		}
		current = next
	}
	if finality.SafetyState != nil && (finality.SafetyState.Committed == nil || consensus.HotStuff2QCHash(finality.SafetyState.Committed.Commit) != consensus.HotStuff2QCHash(finality.Proof.Commit)) {
		return fmt.Errorf("%w: safety journal and commit proof disagree", ErrInvalidCommit)
	}
	return nil
}

func hotStuff2ProofKey(hash structure.Hash) []byte {
	return append([]byte("posnode:hotstuff2:proof:v1/"), hash[:]...)
}

func (ledger *Ledger) HotStuff2FinalityByHash(hash structure.Hash) (HotStuff2Finality, bool, error) {
	ledger.mutex.RLock()
	defer ledger.mutex.RUnlock()
	if ledger.db == nil {
		return HotStuff2Finality{}, false, nil
	}
	data, err := ledger.db.Get(database.TableCheckpoint, hotStuff2ProofKey(hash))
	if err != nil || len(data) == 0 {
		return HotStuff2Finality{}, false, err
	}
	var finality HotStuff2Finality
	if err := json.Unmarshal(data, &finality); err != nil {
		return HotStuff2Finality{}, false, err
	}
	return finality, true, nil
}
