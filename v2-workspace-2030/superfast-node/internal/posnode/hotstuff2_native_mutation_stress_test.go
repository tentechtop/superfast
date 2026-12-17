package posnode

import (
	"context"
	"fmt"
	"math/rand"
	"testing"
	"time"

	"superfast-node/consensus"
	"superfast-node/structure"
)

// Every attack is re-signed with the real current leader's temporary fixture
// key. Rejecting it therefore requires admission/root/time/ancestry checks,
// rather than merely rejecting an unauthenticated byte mutation. No sockets or
// external accounts are used; the actual driver, execution and Pebble ledgers run.
func TestHotStuff2NativeAdversarialSignedMutationStress(t *testing.T) {
	const seeds = 4
	fields := []string{"state", "accounts", "transactions", "receipts", "rewards", "reward-qcs", "evidence", "protocol", "chain", "epoch", "committee", "previous-qc", "past-time", "future-time", "height", "signed-parent", "envelope-parent", "envelope-hash"}
	for seed := int64(0); seed < seeds; seed++ {
		t.Run(fmt.Sprintf("seed-%d", seed), func(t *testing.T) {
			fields := append([]string(nil), fields...)
			f := newHS2NativeFixture(t)
			f.now = f.now.Add(300 * time.Millisecond)
			rng := rand.New(rand.NewSource(2026101610 + seed))
			var leader *posNode
			for id, node := range f.nodes {
				if node.hotStuff2.app.Leader(1) == id {
					leader = node
					break
				}
			}
			if err := leader.hotStuff2.tick(context.Background(), f.now); err != nil {
				t.Fatal(err)
			}
			if len(f.queue) == 0 {
				t.Fatal("current native leader did not produce a valid base proposal")
			}
			wire := append([]byte(nil), f.queue[0].payload...)
			f.queue = nil
			rng.Shuffle(len(fields), func(i, j int) { fields[i], fields[j] = fields[j], fields[i] })
			for _, field := range fields {
				t.Run(field, func(t *testing.T) {
					packet, err := unmarshalHotStuff2Packet(wire)
					if err != nil {
						t.Fatal(err)
					}
					var bad structure.Hash
					if _, err := rng.Read(bad[:]); err != nil {
						t.Fatal(err)
					}
					switch field {
					case "state":
						packet.Native.Header.StateRoot = bad
					case "accounts":
						packet.Native.Header.AccountRoot = bad
					case "transactions":
						packet.Native.Header.TxRoot = bad
					case "receipts":
						packet.Native.Header.ReceiptRoot = bad
					case "rewards":
						packet.Native.Header.RewardRoot = bad
					case "reward-qcs":
						packet.Native.Header.RewardQCRoot = bad
					case "evidence":
						packet.Native.Header.EvidenceRoot = bad
					case "protocol":
						// Empty is a signable legacy header; H2 admission must
						// still reject it even with a genuine leader signature.
						packet.Native.Header.ConsensusProtocol = ""
					case "chain":
						packet.Native.Header.ChainID = "foreign-chain"
					case "epoch":
						packet.Native.Header.EpochID++
					case "committee":
						packet.Native.Header.EpochSnapshotRoot = bad
					case "previous-qc":
						packet.Native.Header.PreviousQCHash = bad
					case "past-time":
						packet.Native.Header.TimestampUnixMilli = leader.config.GenesisStartMs - 1
					case "future-time":
						packet.Native.Header.TimestampUnixMilli = f.now.Add(hotStuff2MaxFutureTimestampDrift + time.Second).UnixMilli()
					case "height":
						packet.Native.Header.Height += 2
						packet.Proposal.Block.Height = packet.Native.Header.Height
					case "signed-parent":
						packet.Native.Header.ParentHash = bad
						packet.Proposal.Block.Parent = bad
					}
					bytes, err := packet.Native.Header.SignBytes()
					if err != nil {
						t.Fatal(err)
					}
					packet.Native.LeaderSignature, err = leader.consensusKeyPair.Sign(bytes)
					if err != nil {
						t.Fatal(err)
					}
					if err := packet.Native.VerifyLeaderSignature(leader.consensusKeyPair.PublicKey); err != nil {
						t.Fatalf("attack failed to authenticate as actual leader: %v", err)
					}
					packet.Proposal.Block.Hash, err = packet.Native.Hash()
					if err != nil {
						t.Fatal(err)
					}
					if field == "envelope-parent" {
						packet.Proposal.Block.Parent = bad
					}
					if field == "envelope-hash" {
						packet.Proposal.Block.Hash = bad
					}
					packet.From = leader.peerKeyPair.peerID
					for _, node := range f.nodes {
						if node == leader {
							continue
						}
						err := node.hotStuff2.handle(context.Background(), packet, f.now)
						// Missing parent packets may be deferred for authenticated
						// ancestry retrieval. They must never enter candidate/vote state.
						if err == nil && field != "signed-parent" {
							t.Fatal("honest native driver admitted a signed invalid proposal")
						}
						state := node.hotStuff2.app.State()
						if state.LastPrepareView != 0 || state.LastCommitView != 0 || state.Committed != nil || node.hotStuff2.app.Inspect().CandidateCount != 0 || node.ledger.Head().Height != 0 {
							t.Fatal("invalid signed proposal changed votes, candidates or durable finality")
						}
						if node.hotStuff2.app.Inspect().PendingCount > 128 {
							t.Fatal("invalid ancestry requests escaped pending-work limit")
						}
						if node.hotStuff2.app.Inspect().Failure != nil {
							t.Fatalf("malicious peer permanently failed an honest driver: %v", node.hotStuff2.app.Inspect().Failure)
						}
					}
				})
			}
			// Rejection must not poison honest progress. Deliver the original
			// authenticated payload and finalize through both real voting phases.
			for _, node := range f.nodes {
				packet, err := unmarshalHotStuff2Packet(wire)
				if err != nil {
					t.Fatal(err)
				}
				packet.From = leader.peerKeyPair.peerID
				if err := node.hotStuff2.handle(context.Background(), packet, f.now); err != nil {
					t.Fatalf("honest proposal failed after signed attacks: %v", err)
				}
			}
			f.pump(t)
			f.assertFinality(t, 1)
			for _, node := range f.nodes {
				proof, found, err := node.ledger.HotStuff2FinalityByHash(node.ledger.Head().BlockHash)
				if err != nil || !found || consensus.VerifyHotStuff2CommitProof(node.config.ChainID, proof.Snapshot, proof.Proof) != nil {
					t.Fatalf("recovered ledger lacks independently valid finality: %v", err)
				}
			}
		})
	}
	t.Logf("signed mutations=%d, honest driver admission checks=%d, recovered four-ledger finalizations=%d", seeds*len(fields), seeds*len(fields)*3, seeds)
}
