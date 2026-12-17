package posnode

import (
	"context"
	"fmt"
	"math/rand"
	"sort"
	"testing"
	"time"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/programs/stake"
	"superfast-node/structure"
)

// This transport runs the actual driver, native execution and durable ledgers.
// Its clock and wire are simulated; it opens no network listeners. Fault tests
// exercise safety and eventual progress, independently of the latency profile.
type hs2FaultNetwork struct {
	fixture    *hs2NativeFixture
	ids        []consensus.ValidatorID
	random     *rand.Rand
	offline    map[consensus.ValidatorID]bool
	partition  bool
	jitter     bool
	loss       int
	duplicates int
	canonical  map[uint64]structure.Hash
	checked    map[consensus.ValidatorID]uint64
	errors     map[string]int
	delivered  int
}

func newHS2FaultNetwork(t *testing.T, seed int64) *hs2FaultNetwork {
	t.Helper()
	network := &hs2FaultNetwork{fixture: newHS2NativeFixture(t), random: rand.New(rand.NewSource(seed)), offline: make(map[consensus.ValidatorID]bool), canonical: make(map[uint64]structure.Hash), checked: make(map[consensus.ValidatorID]uint64), errors: make(map[string]int)}
	for id := range network.fixture.nodes {
		network.ids = append(network.ids, id)
	}
	sort.Slice(network.ids, func(i, j int) bool { return network.ids[i] < network.ids[j] })
	for _, id := range network.ids {
		localID := id
		node := network.fixture.nodes[id]
		node.hotStuff2.send = func(_ context.Context, targets []consensus.ValidatorID, packet hotStuff2Packet) error {
			payload, err := marshalHotStuff2Packet(packet)
			if err != nil {
				return err
			}
			for _, target := range targets {
				if !network.connected(localID, target) || network.random.Intn(100) < network.loss {
					continue
				}
				delay := 50 * time.Millisecond
				if network.jitter {
					delay = time.Duration(10+network.random.Intn(111)) * time.Millisecond
				}
				delivery := hs2Delivery{at: network.fixture.now.Add(delay), to: target, from: node.peerKeyPair.peerID, payload: append([]byte(nil), payload...)}
				network.fixture.queue = append(network.fixture.queue, delivery)
				if network.random.Intn(100) < network.duplicates {
					delivery.at = delivery.at.Add(time.Duration(1+network.random.Intn(100)) * time.Millisecond)
					network.fixture.queue = append(network.fixture.queue, delivery)
				}
			}
			return nil
		}
		node.hotStuff2.sendPeer = func(ctx context.Context, peer string, packet hotStuff2Packet) error {
			for _, target := range network.ids {
				if network.fixture.nodes[target].peerKeyPair.peerID == peer {
					return node.hotStuff2.send(ctx, []consensus.ValidatorID{target}, packet)
				}
			}
			return fmt.Errorf("unknown fault-test peer")
		}
	}
	return network
}

func (network *hs2FaultNetwork) connected(from, to consensus.ValidatorID) bool {
	if network.offline[from] || network.offline[to] {
		return false
	}
	if network.partition {
		return (from == network.ids[0] || from == network.ids[1]) == (to == network.ids[0] || to == network.ids[1])
	}
	return true
}

func (network *hs2FaultNetwork) checkSafety(t *testing.T) {
	t.Helper()
	for _, id := range network.ids {
		node := network.fixture.nodes[id]
		head := node.ledger.Head()
		if head.Height < network.checked[id] || head.FinalizedHeight != head.Height || head.FinalizedHash != head.BlockHash {
			t.Fatalf("finality rolled back or head is not final: %+v", head)
		}
		for height := network.checked[id] + 1; height <= head.Height; height++ {
			proposal, hash, found, err := node.ledger.BlockByHeight(height)
			if err != nil || !found {
				t.Fatalf("finalized block %d unavailable: %v", height, err)
			}
			if prior, exists := network.canonical[height]; exists && prior != hash {
				t.Fatalf("conflicting finality at height %d: %s vs %s", height, prior, hash)
			}
			network.canonical[height] = hash
			proof, found, err := node.ledger.HotStuff2FinalityByHash(hash)
			if err != nil || !found {
				t.Fatalf("finalized block %d lacks durable proof: %v", height, err)
			}
			if err := consensus.VerifyHotStuff2CommitProof(node.config.ChainID, proof.Snapshot, proof.Proof); err != nil {
				t.Fatalf("invalid durable finality at %d: %v", height, err)
			}
			if height == head.Height && proposal.Header.StateRoot != head.StateRoot {
				t.Fatal("finalized state root differs from signed proposal")
			}
		}
		network.checked[id] = head.Height
	}
}

func (network *hs2FaultNetwork) step(t *testing.T) {
	t.Helper()
	network.fixture.now = network.fixture.now.Add(25 * time.Millisecond)
	for _, id := range network.ids {
		if network.offline[id] {
			continue
		}
		if err := network.fixture.nodes[id].hotStuff2.tick(context.Background(), network.fixture.now); err != nil {
			network.errors["tick: "+err.Error()]++
		}
	}
	for work := 0; work < 10000; work++ {
		processed := false
		for _, id := range network.ids {
			if network.offline[id] {
				continue
			}
			if packet, ok := network.fixture.nodes[id].hotStuff2.app.Poll(); ok {
				processed = true
				if err := network.fixture.nodes[id].hotStuff2.handle(context.Background(), packet, network.fixture.now); err != nil {
					network.errors[packet.Kind+": "+err.Error()]++
				}
			}
		}
		sort.SliceStable(network.fixture.queue, func(i, j int) bool { return network.fixture.queue[i].at.Before(network.fixture.queue[j].at) })
		if len(network.fixture.queue) > 0 && !network.fixture.queue[0].at.After(network.fixture.now) {
			delivery := network.fixture.queue[0]
			network.fixture.queue = network.fixture.queue[1:]
			processed = true
			from := consensus.ValidatorID("")
			for _, id := range network.ids {
				if network.fixture.nodes[id].peerKeyPair.peerID == delivery.from {
					from = id
					break
				}
			}
			if network.connected(from, delivery.to) {
				packet, err := unmarshalHotStuff2Packet(delivery.payload)
				if err != nil {
					t.Fatal(err)
				}
				packet.From = delivery.from
				if err := network.fixture.nodes[delivery.to].hotStuff2.handle(context.Background(), packet, network.fixture.now); err != nil {
					network.errors[packet.Kind+": "+err.Error()]++
				}
				network.delivered++
			}
		}
		if !processed {
			network.checkSafety(t)
			return
		}
	}
	t.Fatal("fault transport did not quiesce within a simulated tick")
}

func (network *hs2FaultNetwork) advanceTo(t *testing.T, height uint64, maxTicks int) {
	t.Helper()
	for tick := 0; tick < maxTicks; tick++ {
		network.step(t)
		done := true
		for _, id := range network.ids {
			if !network.offline[id] && network.fixture.nodes[id].ledger.Head().Height < height {
				done = false
			}
		}
		if done {
			t.Logf("reached height %d after %d simulated ticks, delivered=%d, rejected/deferred=%v", height, tick+1, network.delivered, network.errors)
			return
		}
	}
	states := make(map[consensus.ValidatorID]string)
	for _, id := range network.ids {
		node := network.fixture.nodes[id]
		states[id] = fmt.Sprintf("height=%d view=%d pending=%d", node.ledger.Head().Height, node.hotStuff2.app.State().View, node.hotStuff2.app.Inspect().PendingCount)
	}
	t.Fatalf("no eventual progress to %d: nodes=%v errors=%v", height, states, network.errors)
}

func TestHotStuff2NativeAdversarialReorderedLossyTransport(t *testing.T) {
	for _, seed := range []int64{7, 91, 20261016} {
		t.Run(fmt.Sprint(seed), func(t *testing.T) {
			network := newHS2FaultNetwork(t, seed)
			network.jitter, network.loss, network.duplicates = true, 8, 20
			network.advanceTo(t, 12, 2400)
		})
	}
}

func TestHotStuff2NativeAdversarialCollectorOffline(t *testing.T) {
	network := newHS2FaultNetwork(t, 17)
	var first *posNode
	for _, node := range network.fixture.nodes {
		first = node
		break
	}
	network.offline[first.hotStuff2.app.Leader(2)] = true
	network.jitter, network.duplicates = true, 15
	network.advanceTo(t, 4, 2400)
}

func TestHotStuff2NativeAdversarialPartitionCannotFinalizeAndHeals(t *testing.T) {
	network := newHS2FaultNetwork(t, 31)
	network.partition = true
	for tick := 0; tick < 200; tick++ {
		network.step(t)
	}
	for _, id := range network.ids {
		if head := network.fixture.nodes[id].ledger.Head(); head.Height != 0 {
			t.Fatalf("two of four equal-stake validators finalized without quorum: %+v", head)
		}
	}
	network.partition, network.jitter, network.duplicates = false, true, 20
	network.advanceTo(t, 12, 2400)
}

func TestHotStuff2NativeAdversarialLeaderCannotCertifyInvalidRoots(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	var leader *posNode
	for id, node := range fixture.nodes {
		if node.hotStuff2.app.Leader(1) == id {
			leader = node
			break
		}
	}
	if err := leader.hotStuff2.tick(context.Background(), fixture.now); err != nil {
		t.Fatal(err)
	}
	if len(fixture.queue) == 0 {
		t.Fatal("leader did not produce a proposal")
	}
	wire := append([]byte(nil), fixture.queue[0].payload...)
	fixture.queue = nil
	t.Run("unsolicited-history-body", func(t *testing.T) {
		packet, err := unmarshalHotStuff2Packet(wire)
		if err != nil {
			t.Fatal(err)
		}
		packet.Kind = "block"
		for _, node := range fixture.nodes {
			if node == leader {
				continue
			}
			if err := node.hotStuff2.handle(context.Background(), packet, fixture.now); err == nil {
				t.Fatal("unrequested body bypassed online proposal admission")
			}
			if node.hotStuff2.app.Inspect().CandidateCount != 0 {
				t.Fatal("unrequested body was persisted")
			}
		}
	})
	for _, field := range []string{"state", "accounts", "transactions", "receipts", "rewards"} {
		t.Run(field, func(t *testing.T) {
			packet, err := unmarshalHotStuff2Packet(wire)
			if err != nil {
				t.Fatal(err)
			}
			bad := mustHash("invalid-signed-" + field)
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
			}
			bytes, err := packet.Native.Header.SignBytes()
			if err != nil {
				t.Fatal(err)
			}
			packet.Native.LeaderSignature, err = leader.consensusKeyPair.Sign(bytes)
			if err != nil {
				t.Fatal(err)
			}
			packet.Proposal.Block.Hash, err = packet.Native.Hash()
			if err != nil {
				t.Fatal(err)
			}
			packet.From = leader.peerKeyPair.peerID
			for _, node := range fixture.nodes {
				if node == leader {
					continue
				}
				if err := node.hotStuff2.handle(context.Background(), packet, fixture.now); err == nil {
					t.Fatal("honest verifier accepted invalid roots signed by the actual leader")
				}
				if state := node.hotStuff2.app.State(); state.LastPrepareView != 0 || state.LastCommitView != 0 {
					t.Fatal("honest validator voted before successful native execution and root verification")
				}
				if node.hotStuff2.app.Inspect().CandidateCount != 0 || node.ledger.Head().Height != 0 {
					t.Fatal("invalid production changed candidate or finalized ledger")
				}
			}
		})
	}
}

func TestHotStuff2NativeRegistrationAndCommitteeChangeWithUnavailableNewcomer(t *testing.T) {
	network := newHS2FaultNetwork(t, 43)
	identity := mustStructureKeyPair("registered-unavailable-consensus")
	newcomer := consensus.NewValidatorID(identity.PublicKey)
	network.offline[newcomer] = true
	blsKey, err := consensus.BLSKeyPairFromSeed([]byte("registered-unavailable-bls"))
	if err != nil {
		t.Fatal(err)
	}
	var node *posNode
	for _, value := range network.fixture.nodes {
		node = value
		break
	}
	tx, err := blockchain.NewRegisterValidatorTransactionWithBLS(mustStructureKeyPair("treasury"), mustStructureKeyPair("registered-unavailable-account").PublicKey, identity.PublicKey, blsKey.PublicKey, "registered-unavailable-peer", stake.MinimumStakeLamports, node.ledger.Head().BlockHash)
	if err != nil {
		t.Fatal(err)
	}
	for _, value := range network.fixture.nodes {
		if err := value.preflightTransaction(context.Background(), tx, value.ledger.Head()); err != nil {
			t.Fatalf("valid registration preflight: %v", err)
		}
		if err := value.addTransaction(tx); err != nil {
			t.Fatalf("valid registration admission: %v", err)
		}
	}
	network.advanceTo(t, 14, 2400)
	for _, value := range network.fixture.nodes {
		if len(value.hotStuff2.app.Inspect().Epoch.Snapshot.Validators) != 5 {
			t.Fatal("finalized registration was not activated at the next epoch")
		}
		if _, exists := value.hotStuff2.app.Inspect().Epoch.Snapshot.ValidatorByID(newcomer); !exists {
			t.Fatal("registered consensus identity missing from authenticated committee")
		}
	}
}

func FuzzHotStuff2WireRejectsMalformedMessages(f *testing.F) {
	for _, packet := range []hotStuff2Packet{
		{Kind: "request", Request: structure.Hash{1}},
		{Kind: "vote", Vote: &consensus.HotStuff2Vote{Certificate: consensus.HotStuff2QC{Phase: consensus.HotStuff2Prepare, View: 1, Height: 1}, VoterID: "synthetic"}},
		{Kind: "commit-proof", Proof: &consensus.HotStuff2CommitProof{}},
	} {
		data, err := marshalHotStuff2Packet(packet)
		if err != nil {
			f.Fatal(err)
		}
		f.Add(data)
	}
	f.Add([]byte{0x46, 0x53, 0x48, 0x32, 1, 0, 0, 1, 255, 255, 255, 255})
	f.Fuzz(func(t *testing.T, data []byte) {
		packet, err := unmarshalHotStuff2Packet(data)
		if err != nil {
			return
		}
		encoded, err := marshalHotStuff2Packet(packet)
		if err != nil {
			t.Fatalf("accepted a wire message that cannot be encoded: %v", err)
		}
		if _, err := unmarshalHotStuff2Packet(encoded); err != nil {
			t.Fatalf("accepted message cannot round-trip: %v", err)
		}
	})
}
