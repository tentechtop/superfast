package consensusapp

import (
	"context"
	"fmt"
	"superfast-node/consensus"
	"time"
)

// Called only by the driver. The response's certificate is checked against the
// locally authenticated committee before any body execution or candidate write.
func (driver *Service) applySync(ctx context.Context, query SyncRequest, response SyncResponse, now time.Time) error {
	driver.mu.Lock()
	defer driver.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	if driver.failed != nil {
		return driver.failed
	}
	if err := driver.syncIdentity(response.ChainID, response.Identity, response.Genesis); err != nil {
		return err
	}
	if err := driver.syncIdentity(query.ChainID, query.Identity, query.Genesis); err != nil {
		return err
	}
	head := driver.ports.History.Head()
	if head.Height == ^uint64(0) || query.Height != head.Height+1 || query.Parent != head.BlockHash || head.Height != head.FinalizedHeight || response.Height != query.Height {
		return fmt.Errorf("hotstuff2 sync: stale or mismatched request prefix")
	}
	if len(response.Packets) == 0 || len(response.Packets) > MaxSyncBodies || response.Proof.Commit.Height < query.Height || response.Proof.Commit.Height-query.Height != uint64(len(response.Packets)-1) {
		return fmt.Errorf("hotstuff2 sync: invalid certified body range")
	}
	if err := driver.engine.VerifyCommitProof(response.Proof); err != nil {
		return fmt.Errorf("hotstuff2 sync: unverified finality: %w", err)
	}
	parent := query.Parent
	for index, packet := range response.Packets {
		if err := ctx.Err(); err != nil {
			return err
		}
		if packet.Kind != "block" || packet.Native == nil || packet.Proposal == nil || packet.Vote != nil || packet.Certificate != nil || packet.Proof != nil || !packet.Request.IsZero() {
			return fmt.Errorf("hotstuff2 sync: invalid historical packet")
		}
		proposal := packet.Native
		metadata := packet.Proposal.Block
		hash, err := proposal.Hash()
		if err != nil || proposal.Header.ConsensusProtocol != consensus.HotStuff2Protocol || proposal.Header.ChainID != driver.config.ChainID || proposal.Header.Height != query.Height+uint64(index) || proposal.Header.ParentHash != parent || proposal.Header.EpochID != driver.epoch.Snapshot.EpochID || proposal.Header.EpochSnapshotRoot != driver.epoch.Snapshot.SnapshotStateRoot || metadata.Hash != hash || metadata.Parent != parent || metadata.Height != proposal.Header.Height || metadata.View != proposal.Header.Slot || metadata.Leader != proposal.Header.LeaderID {
			return fmt.Errorf("hotstuff2 sync: historical block binding mismatch")
		}
		leader, exists := driver.epoch.Snapshot.ValidatorByID(metadata.Leader)
		if !exists || metadata.Leader != driver.engine.Leader(metadata.View) {
			return fmt.Errorf("hotstuff2 sync: historical leader mismatch")
		}
		if err := proposal.VerifyLeaderSignature(leader.ConsensusPublicKey); err != nil {
			return err
		}
		if packet.Proposal.Justify != nil {
			justify := packet.Proposal.Justify
			if justify.Phase != consensus.HotStuff2Prepare || justify.BlockHash != metadata.Parent || justify.Height == ^uint64(0) || justify.Height+1 != metadata.Height || justify.View >= metadata.View {
				return fmt.Errorf("hotstuff2 sync: invalid prepared parent binding")
			}
			if err := driver.engine.VerifyQC(*packet.Proposal.Justify); err != nil {
				return err
			}
		} else if metadata.Parent != driver.epoch.AnchorHash || metadata.Height != driver.epoch.AnchorHeight+1 {
			return fmt.Errorf("hotstuff2 sync: missing prepared parent")
		}
		if packet.Proposal.Committed != nil {
			if err := driver.engine.VerifyCommitProof(*packet.Proposal.Committed); err != nil {
				return err
			}
		}
		parent = hash
	}
	last := response.Packets[len(response.Packets)-1].Native.Header
	if parent != response.Proof.Commit.BlockHash || last.Height != response.Proof.Commit.Height || last.Slot != response.Proof.Commit.View {
		return fmt.Errorf("hotstuff2 sync: finality does not bind returned ancestry")
	}
	for _, packet := range response.Packets {
		if err := ctx.Err(); err != nil {
			return err
		}
		// Carried proofs were checked above. Delay committing until every body
		// in the certified branch has been executed and its roots verified.
		copy := *packet.Proposal
		copy.Committed = nil
		packet.Proposal = &copy
		packet.AnchorProof = driver.epoch.AnchorProof
		if _, err := driver.acceptNative(ctx, packet, now); err != nil {
			return err
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if _, err := driver.engine.OnCommitProof(response.Proof, now); err != nil {
		return err
	}
	driver.updateSchedule()
	if err := driver.installEpoch(now); err != nil {
		return driver.fail(err)
	}
	return nil
}
