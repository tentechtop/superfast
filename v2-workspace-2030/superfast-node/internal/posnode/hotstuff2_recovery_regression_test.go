package posnode

import (
	"context"
	"encoding/binary"
	"strings"
	"testing"
	"time"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/structure"
)

// Review regression: creates objects and temporary databases, never listeners.
func TestHotStuff2NativeCarriedCommitProofAuthenticatesRecentBlockhash(t *testing.T) {
	f := newHS2NativeFixture(t)
	f.now = f.now.Add(500 * time.Millisecond)
	var leader, next, victim *posNode
	for _, n := range f.nodes {
		id := consensus.NewValidatorID(n.consensusKeyPair.PublicKey)
		if id == n.hotStuff2.app.Leader(1) {
			leader = n
		}
		if id == n.hotStuff2.app.Leader(2) {
			next = n
		}
	}
	for _, n := range f.nodes {
		if n != next {
			victim = n
			break
		}
	}
	victimID := consensus.NewValidatorID(victim.consensusKeyPair.PublicKey)
	f.drop = func(p hotStuff2Packet, id consensus.ValidatorID) bool {
		return p.Kind == "commit-proof" && id == victimID
	}
	if err := leader.hotStuff2.tick(context.Background(), f.now); err != nil {
		t.Fatal(err)
	}
	f.pump(t)
	if victim.ledger.Head().Height != 0 || next.ledger.Head().Height != 1 {
		t.Fatal("failed to isolate missing commit broadcast")
	}
	payer := mustStructureKeyPair("treasury")
	destination := mustStructureKeyPair("review-proof-order-destination")
	tx, err := blockchain.NewTransferTransaction(payer, destination.PublicKey, 1_000_000, next.ledger.Head().BlockHash)
	if err != nil {
		t.Fatal(err)
	}
	seedPendingTransactions(t, next, tx)
	f.now = f.now.Add(200 * time.Millisecond)
	if err := next.hotStuff2.tick(context.Background(), f.now); err != nil {
		t.Fatal(err)
	}
	var proposal hotStuff2Packet
	for _, delivery := range f.queue {
		p, err := unmarshalHotStuff2Packet(delivery.payload)
		if err != nil {
			t.Fatal(err)
		}
		if p.Kind == "proposal" && delivery.to == victimID {
			proposal = p
			break
		}
	}
	if proposal.Native == nil || len(proposal.Native.Transactions) != 1 || proposal.Proposal.Committed == nil {
		t.Fatal("expected live proposal with native tx and carried commit proof")
	}
	if err := victim.hotStuff2.handle(context.Background(), proposal, f.now); err != nil {
		t.Fatalf("valid carried proof must authenticate recent blockhash before execution: %v", err)
	}
	if victim.ledger.Head().Height != 1 || victim.hotStuff2.app.State().LastPrepareView != 2 {
		t.Fatal("carried proof or valid next vote was not applied")
	}
}

func TestHotStuff2MissingPayloadRequestsRequireAuthenticationAndRemainBounded(t *testing.T) {
	f := newHS2NativeFixture(t)
	var node *posNode
	for _, n := range f.nodes {
		node = n
		break
	}
	driver := node.hotStuff2
	driver.send = func(context.Context, []consensus.ValidatorID, hotStuff2Packet) error { return nil }
	driver.sendPeer = func(context.Context, string, hotStuff2Packet) error { return nil }
	for i := uint64(1); i <= 256; i++ {
		var hash structure.Hash
		binary.LittleEndian.PutUint64(hash[:], i)
		vote := consensus.HotStuff2Vote{Certificate: consensus.HotStuff2QC{Phase: consensus.HotStuff2Prepare, View: 1, Height: 1, BlockHash: hash, CommitteeRoot: driver.app.Inspect().Epoch.Snapshot.SnapshotStateRoot}, VoterID: driver.app.Inspect().Epoch.Snapshot.Validators[0].ValidatorID}
		if err := driver.handle(context.Background(), hotStuff2Packet{Kind: "vote", Vote: &vote, From: "untrusted-peer"}, f.now); err == nil {
			t.Fatal("unsigned missing-payload vote was accepted")
		}
	}
	if driver.app.Inspect().PendingCount != 0 {
		t.Fatalf("unsigned packets consumed %d pending entries", driver.app.Inspect().PendingCount)
	}

	// Future-committee discovery cannot authenticate a committee until its
	// ancestry is fetched. Bound and deduplicate that work without freezing it.
	var newest hotStuff2Packet
	for i := uint64(1); i <= 256; i++ {
		var hash, root structure.Hash
		binary.LittleEndian.PutUint64(hash[:], i)
		root[0] = 77
		proof := consensus.HotStuff2CommitProof{Commit: consensus.HotStuff2QC{View: i, Height: i, BlockHash: hash, CommitteeRoot: root}}
		newest = hotStuff2Packet{Kind: "commit-proof", Proof: &proof, AnchorProof: &proof, From: "future-peer"}
		if err := driver.handle(context.Background(), newest, f.now); err != nil {
			t.Fatal(err)
		}
	}
	if driver.app.Inspect().PendingCount != 128 {
		t.Fatalf("ancestry work is not bounded: %d", driver.app.Inspect().PendingCount)
	}
	for i := 0; i < 10; i++ {
		if err := driver.handle(context.Background(), newest, f.now); err != nil {
			t.Fatal(err)
		}
	}
	if driver.app.Inspect().PendingCount != 128 || driver.app.Inspect().LastPendingProofView != 256 {
		t.Fatal("pending retransmission duplicated or blocked newer discovery")
	}
}

func TestHotStuff2NativeTimestampBoundRunsBeforeVoting(t *testing.T) {
	f := newHS2NativeFixture(t)
	f.now = f.now.Add(500 * time.Millisecond)
	f.round(t, 1)
	var leader, victim *posNode
	for _, node := range f.nodes {
		if consensus.NewValidatorID(node.consensusKeyPair.PublicKey) == node.hotStuff2.app.Leader(2) {
			leader = node
		} else {
			victim = node
		}
	}
	f.now = f.now.Add(200 * time.Millisecond)
	if err := leader.hotStuff2.tick(context.Background(), f.now); err != nil {
		t.Fatal(err)
	}
	var encoded []byte
	for _, delivery := range f.queue {
		p, err := unmarshalHotStuff2Packet(delivery.payload)
		if err != nil {
			t.Fatal(err)
		}
		if p.Kind == "proposal" {
			encoded = delivery.payload
			break
		}
	}
	if encoded == nil {
		t.Fatal("missing next proposal")
	}
	parent, _, found, err := victim.ledger.BlockByHeight(1)
	if err != nil || !found {
		t.Fatal("missing finalized parent")
	}
	cases := []struct {
		name      string
		timestamp int64
		errorText string
	}{
		{"negative", -1, "negative"},
		{"before_parent", parent.Header.TimestampUnixMilli - 1, "precedes parent"},
		{"future", f.now.Add(time.Hour).UnixMilli(), "allowed clock drift"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			p, err := unmarshalHotStuff2Packet(encoded)
			if err != nil {
				t.Fatal(err)
			}
			p.Native.Header.TimestampUnixMilli = tc.timestamp
			signBytes, err := p.Native.Header.SignBytes()
			if err != nil {
				t.Fatal(err)
			}
			p.Native.LeaderSignature, err = leader.consensusKeyPair.Sign(signBytes)
			if err != nil {
				t.Fatal(err)
			}
			p.Proposal.Block.Hash, err = p.Native.Hash()
			if err != nil {
				t.Fatal(err)
			}
			err = victim.hotStuff2.handle(context.Background(), p, f.now)
			if err == nil || !strings.Contains(err.Error(), tc.errorText) {
				t.Fatalf("invalid signed timestamp accepted or wrong rejection: %v", err)
			}
			if victim.hotStuff2.app.State().LastPrepareView != 1 {
				t.Fatal("invalid timestamp escaped as a signed vote")
			}
		})
	}
}

func TestHotStuff2RejectedViewsAndConflictingProposalsDoNotStoreCandidates(t *testing.T) {
	f := newHS2NativeFixture(t)
	f.now = f.now.Add(500 * time.Millisecond)
	var leader, victim *posNode
	for _, node := range f.nodes {
		if consensus.NewValidatorID(node.consensusKeyPair.PublicKey) == node.hotStuff2.app.Leader(1) {
			leader = node
		} else {
			victim = node
		}
	}
	if err := leader.hotStuff2.tick(context.Background(), f.now); err != nil {
		t.Fatal(err)
	}
	var encoded []byte
	for _, delivery := range f.queue {
		p, err := unmarshalHotStuff2Packet(delivery.payload)
		if err != nil {
			t.Fatal(err)
		}
		if p.Kind == "proposal" {
			encoded = delivery.payload
			break
		}
	}
	original, err := unmarshalHotStuff2Packet(encoded)
	if err != nil {
		t.Fatal(err)
	}
	if err := victim.hotStuff2.handle(context.Background(), original, f.now); err != nil {
		t.Fatal(err)
	}
	assertRejected := func(label string, now time.Time, delta int64, wantError bool) {
		t.Helper()
		packet, err := unmarshalHotStuff2Packet(encoded)
		if err != nil {
			t.Fatal(err)
		}
		packet.Native.Header.TimestampUnixMilli += delta
		signBytes, err := packet.Native.Header.SignBytes()
		if err != nil {
			t.Fatal(err)
		}
		packet.Native.LeaderSignature, err = leader.consensusKeyPair.Sign(signBytes)
		if err != nil {
			t.Fatal(err)
		}
		packet.Proposal.Block.Hash, err = packet.Native.Hash()
		if err != nil {
			t.Fatal(err)
		}
		before := victim.hotStuff2.app.Inspect().CandidateCount
		if err := victim.hotStuff2.handle(context.Background(), packet, now); (err != nil) != wantError {
			t.Fatalf("%s error=%v, wantError=%t", label, err, wantError)
		}
		if victim.hotStuff2.app.Inspect().CandidateCount != before {
			t.Fatalf("%s rejected proposal grew in-memory candidates", label)
		}
		_, found, err := victim.ledger.BlockByHash(packet.Proposal.Block.Hash)
		if err != nil || found {
			t.Fatalf("%s rejected proposal was persisted: found=%t error=%v", label, found, err)
		}
	}
	assertRejected("conflicting-current-view", f.now, 1, true)
	if err := victim.hotStuff2.tick(context.Background(), f.now.Add(2*time.Second)); err != nil {
		t.Fatal(err)
	}
	assertRejected("expired-view", f.now.Add(2*time.Second), 2, false)
}
