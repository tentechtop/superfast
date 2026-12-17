package posnode

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"testing"
	"time"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/structure"
)

func newHS2SyncObserver(t *testing.T, source *posNode, name string) *posNode {
	t.Helper()
	config := source.config
	disabled := false
	config.ValidatorEnabled, config.ConsensusEnabled = &disabled, &disabled
	config.NodeRole, config.NodeRoles, config.NodeCapabilities = "full", nil, nil
	config.PeerSeed = "hs2-cold-sync-test-only-" + name
	config.StakerSeed, config.ValidatorSeed, config.ConsensusSeed = "", "", ""
	config.DataRootPath = t.TempDir()
	config.DataPath = config.DataRootPath
	normalized, err := normalizeNodeConfig(config)
	if err != nil {
		t.Fatal(err)
	}
	observer, err := newPosNode(normalized, slog.New(slog.NewJSONHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(observer.closeRuntimeResources)
	return observer
}

func hs2SyncQuery(node *posNode) hotStuff2SyncRequest {
	head := node.ledger.Head()
	return hotStuff2SyncRequest{ChainID: node.config.ChainID, Identity: node.config.ChainIdentityHash, Genesis: node.config.GenesisHash, Height: head.Height + 1, Parent: head.BlockHash}
}

// Real production wire encoding, history reads, replay and synchronous Pebble
// persistence, with a transport adapter instead of sockets. No commit-proof
// notification is injected to kick-start the observer: status discovery drives
// all requests while the four source drivers remain completely idle.
func TestHotStuff2ColdSourceSyncAcrossTwentyEpochs(t *testing.T) {
	f := newHS2NativeFixture(t)
	f.now = f.now.Add(300 * time.Millisecond)
	for height := uint64(1); height <= 160; height++ {
		f.round(t, height)
	}
	var source *posNode
	for _, node := range f.nodes {
		source = node
		break
	}
	frozen := source.ledger.Head()
	observer := newHS2SyncObserver(t, source, "160-blocks")
	if observer.ledger.Head().Height != 0 {
		t.Fatal("observer must start with an empty genesis-only ledger")
	}
	statusCalls, bodyCalls := 0, 0
	status := func(ctx context.Context, peer string) (statusResponseEnvelope, error) {
		statusCalls++
		wire, err := marshalStatusResponseBinary(source.peerStatusSnapshot())
		if err != nil {
			return statusResponseEnvelope{}, err
		}
		return unmarshalStatusResponseBinary(wire)
	}
	fetch := func(ctx context.Context, peer string, query hotStuff2SyncRequest) (hotStuff2SyncResponse, error) {
		bodyCalls++
		wire, err := marshalHotStuff2SyncRequest(query)
		if err != nil {
			return hotStuff2SyncResponse{}, err
		}
		decoded, err := unmarshalHotStuff2SyncRequest(wire)
		if err != nil {
			return hotStuff2SyncResponse{}, err
		}
		response, err := source.buildHotStuff2SyncResponse(decoded)
		if err != nil {
			return response, err
		}
		wire, err = marshalHotStuff2SyncResponse(response)
		if err != nil {
			return response, err
		}
		return unmarshalHotStuff2SyncResponse(wire)
	}
	apply := func(ctx context.Context, query hotStuff2SyncRequest, response hotStuff2SyncResponse) error {
		return observer.hotStuff2.applySyncResponse(ctx, query, response, f.now)
	}
	for round := 0; observer.ledger.Head().Height < frozen.Height; round++ {
		if round > 8 {
			t.Fatal("cold status-driven sync did not make bounded forward progress")
		}
		advanced, err := observer.hotStuff2SyncPeer(context.Background(), source.peerKeyPair.peerID, status, fetch, apply)
		if err != nil || !advanced {
			t.Fatalf("cold source sync: advanced=%v error=%v", advanced, err)
		}
	}
	if source.ledger.Head() != frozen || statusCalls == 0 || bodyCalls != 160 {
		t.Fatalf("source advanced or historical fetch count mismatch: statuses=%d bodies=%d", statusCalls, bodyCalls)
	}
	if observer.ledger.Head().BlockHash != frozen.BlockHash || observer.ledger.Head().FinalizedHeight != frozen.FinalizedHeight || observer.hotStuff2.app.Inspect().Epoch.Snapshot.EpochID != 20 {
		t.Fatal("cold observer did not authenticate the same finalized epoch boundary")
	}
	for height := uint64(1); height <= frozen.Height; height++ {
		expected, hash, found, err := source.ledger.BlockByHeight(height)
		if err != nil || !found {
			t.Fatal("source lost historical block")
		}
		got, actualHash, found, err := observer.ledger.BlockByHeight(height)
		if err != nil || !found || hash != actualHash || expected.Header.StateRoot != got.Header.StateRoot || expected.Header.ReceiptRoot != got.Header.ReceiptRoot || expected.Header.TxRoot != got.Header.TxRoot {
			t.Fatalf("canonical historical roots differ at height %d: %v", height, err)
		}
	}
	root, err := observer.ledger.State().RootHash()
	expectedRoot, expectedErr := source.ledger.State().RootHash()
	if err != nil || expectedErr != nil || root != expectedRoot {
		t.Fatal("replayed live account state differs from frozen source")
	}
	state := observer.hotStuff2.app.State()
	if state.LastPrepareView != 0 || state.LastCommitView != 0 || observer.hotStuff2.app.Inspect().PendingCount != 0 {
		t.Fatal("observer voted or populated speculative ancestry requests during replay")
	}
	t.Log("160 real finalized blocks replayed across 20 locally derived committees from idle source; every historical hash/state/receipt/tx root and final live state agree; simulated transport, not a network throughput benchmark")

	t.Run("rejected-responses", func(t *testing.T) {
		mutations := map[string]func(*hotStuff2SyncRequest, *hotStuff2SyncResponse){
			"foreign-chain":     func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.ChainID += "-foreign" },
			"empty-identity":    func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Identity = "" },
			"wrong-genesis":     func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Genesis += "-foreign" },
			"response-height":   func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Height++ },
			"requested-height":  func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { q.Height++ },
			"wrong-parent":      func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { q.Parent[0] ^= 1 },
			"foreign-committee": func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Proof.Commit.CommitteeRoot[0] ^= 1 },
			"forged-proof":      func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Proof.Commit.Signature[0] ^= 1 },
			"zero-quorum":       func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Proof.Commit.Bitmap[0] = 0 },
			"forged-leader":     func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Packets[0].Native.LeaderSignature[0] ^= 1 },
			"header-state-root": func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Packets[0].Native.Header.StateRoot[0] ^= 1 },
			"metadata-hash":     func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Packets[0].Proposal.Block.Hash[0] ^= 1 },
			"nil-body":          func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Packets[0].Native = nil },
			"huge-range":        func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Proof.Commit.Height = math.MaxUint64 },
			"outer-proof":       func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Packets[0].Proof = &r.Proof },
			"outer-request":     func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) { r.Packets[0].Request[0] = 1 },
			"justify-parent": func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) {
				r.Packets[0].Proposal.Justify = &r.Proof.Prepare
			},
			"justify-phase": func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) {
				r.Packets[0].Proposal.Justify = &r.Proof.Commit
			},
			"body-transaction-root": func(q *hotStuff2SyncRequest, r *hotStuff2SyncResponse) {
				payer := mustStructureKeyPair("treasury")
				recipient := mustStructureKeyPair("sync-test-only-mutated-body")
				tx, err := blockchain.NewTransferTransaction(payer, recipient.PublicKey, 1_000_000, q.Parent)
				if err != nil {
					t.Fatal(err)
				}
				r.Packets[0].Native.Transactions = []structure.Transaction{tx}
			},
		}
		for name, mutate := range mutations {
			t.Run(name, func(t *testing.T) {
				victim := newHS2SyncObserver(t, source, name)
				query := hs2SyncQuery(victim)
				response, err := source.buildHotStuff2SyncResponse(query)
				if err != nil {
					t.Fatal(err)
				}
				before := victim.ledger.Head()
				mutate(&query, &response)
				if err := victim.hotStuff2.applySyncResponse(context.Background(), query, response, f.now); err == nil {
					t.Fatal("invalid historical response accepted")
				}
				if victim.ledger.Head() != before || victim.hotStuff2.app.Inspect().Failure != nil || victim.hotStuff2.app.Inspect().CandidateCount != 0 {
					t.Fatal("rejected response changed finality/candidates or poisoned honest driver")
				}
				query = hs2SyncQuery(victim)
				response, err = source.buildHotStuff2SyncResponse(query)
				if err != nil {
					t.Fatal(err)
				}
				if err := victim.hotStuff2.applySyncResponse(context.Background(), query, response, f.now); err != nil || victim.ledger.Head().Height != 1 {
					t.Fatalf("honest recovery after rejected response failed: %v", err)
				}
				if err := victim.hotStuff2.applySyncResponse(context.Background(), query, response, f.now); err == nil || victim.ledger.Head().Height != 1 {
					t.Fatal("stale replay changed the committed prefix or was treated as new work")
				}
			})
		}
	})

	t.Run("indirect-finality", func(t *testing.T) {
		victim := newHS2SyncObserver(t, source, "indirect")
		query := hs2SyncQuery(victim)
		_, firstHash, _, _ := source.ledger.BlockByHeight(1)
		second, secondHash, found, err := source.ledger.BlockByHeight(2)
		if err != nil || !found {
			t.Fatal("missing source descendant")
		}
		finality, found, err := source.ledger.HotStuff2FinalityByHash(secondHash)
		if err != nil || !found {
			t.Fatal("missing genuine descendant proof")
		}
		// Store a valid indirect certificate for ancestor 1 using the genuine
		// block-2 quorum, then exercise the production responder, wire and replay.
		finality.Descendants = []consensus.BlockProposal{second}
		key := append([]byte("posnode:hotstuff2:proof:v1/"), firstHash[:]...)
		original, err := source.db.Get(database.TableCheckpoint, key)
		if err != nil {
			t.Fatal(err)
		}
		data, err := json.Marshal(finality)
		if err != nil {
			t.Fatal(err)
		}
		if err := source.db.Update(database.TableCheckpoint, key, data); err != nil {
			t.Fatal(err)
		}
		defer func() {
			if err := source.db.Update(database.TableCheckpoint, key, original); err != nil {
				t.Error(err)
			}
		}()
		response, err := fetch(context.Background(), source.peerKeyPair.peerID, query)
		if err != nil || len(response.Packets) != 2 || response.Proof.Commit.Height != 2 {
			t.Fatalf("indirect responder omitted descendants: %v", err)
		}
		if err := victim.hotStuff2.applySyncResponse(context.Background(), query, response, f.now); err != nil {
			t.Fatal(err)
		}
		if head := victim.ledger.Head(); head.Height != 2 || head.BlockHash != secondHash || head.FinalizedHeight != 2 {
			t.Fatal("genuine indirect finality did not commit both verified ancestors")
		}
	})

	t.Run("relay-anchor-is-never-persisted", func(t *testing.T) {
		victim := newHS2SyncObserver(t, source, "relay-anchor")
		for height := uint64(1); height <= 9; height++ {
			query := hs2SyncQuery(victim)
			response, err := source.buildHotStuff2SyncResponse(query)
			if err != nil {
				t.Fatal(err)
			}
			if height == 9 {
				response.Packets[0].AnchorProof = &consensus.HotStuff2CommitProof{Commit: consensus.HotStuff2QC{Height: math.MaxUint64}}
			}
			if err := victim.hotStuff2.applySyncResponse(context.Background(), query, response, f.now); err != nil {
				t.Fatal(err)
			}
		}
		head := victim.ledger.Head()
		payload, err := victim.db.Get(database.TableCheckpoint, hotStuff2PacketKey(head.BlockHash))
		if err != nil {
			t.Fatal(err)
		}
		stored, err := unmarshalHotStuff2Packet(payload)
		if err != nil || stored.AnchorProof == nil || victim.hotStuff2.app.Inspect().Epoch.AnchorProof == nil || consensus.HotStuff2QCHash(stored.AnchorProof.Commit) != consensus.HotStuff2QCHash(victim.hotStuff2.app.Inspect().Epoch.AnchorProof.Commit) || stored.AnchorProof.Commit.Height != 8 {
			t.Fatal("relay metadata replaced the locally authenticated epoch anchor")
		}
	})

	t.Run("status-is-only-a-hint", func(t *testing.T) {
		for _, field := range []string{"chain", "identity", "genesis", "protocol", "foreign-protocol"} {
			t.Run(field, func(t *testing.T) {
				victim := newHS2SyncObserver(t, source, "status-"+field)
				bad := source.peerStatusSnapshot()
				switch field {
				case "chain":
					bad.ChainID = "foreign"
				case "identity":
					bad.ChainIdentityHash = ""
				case "genesis":
					bad.GenesisHash = ""
				case "protocol":
					bad.Consensus.Protocol = ""
				case "foreign-protocol":
					bad.Consensus.Protocol = "legacy-protocol"
				}
				called := false
				_, err := victim.hotStuff2SyncPeer(context.Background(), source.peerKeyPair.peerID,
					func(context.Context, string) (statusResponseEnvelope, error) {
						wire, err := marshalStatusResponseBinary(bad)
						if err != nil {
							return statusResponseEnvelope{}, err
						}
						return unmarshalStatusResponseBinary(wire)
					},
					func(context.Context, string, hotStuff2SyncRequest) (hotStuff2SyncResponse, error) {
						called = true
						return hotStuff2SyncResponse{}, fmt.Errorf("must not fetch")
					}, apply)
				if err == nil || called || victim.ledger.Head().Height != 0 {
					t.Fatal("unidentified peer caused historical work or ledger advancement")
				}
			})
		}
		victim := newHS2SyncObserver(t, source, "huge-height")
		forgedHint := source.peerStatusSnapshot()
		forgedHint.FinalizedHeight = math.MaxUint64
		beforeCalls := bodyCalls
		advanced, err := victim.hotStuff2SyncPeer(context.Background(), source.peerKeyPair.peerID,
			func(context.Context, string) (statusResponseEnvelope, error) { return forgedHint, nil }, fetch,
			func(ctx context.Context, q hotStuff2SyncRequest, r hotStuff2SyncResponse) error {
				return victim.hotStuff2.applySyncResponse(ctx, q, r, f.now)
			})
		if err != nil || !advanced || victim.ledger.Head().Height != 32 || bodyCalls-beforeCalls != 32 || victim.hotStuff2.app.Inspect().PendingCount != 0 {
			t.Fatalf("untrusted height bypassed bounded local sequential replay: %v", err)
		}
	})
}

func TestHotStuff2SyncWireBounds(t *testing.T) {
	query := hotStuff2SyncRequest{ChainID: "test-chain", Identity: "test-identity", Genesis: "test-genesis", Height: 1}
	wire, err := marshalHotStuff2SyncRequest(query)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := unmarshalHotStuff2SyncRequest(append(wire, 0)); err == nil {
		t.Fatal("request accepted trailing bytes")
	}
	if _, err := unmarshalHotStuff2SyncRequest(make([]byte, 1025)); err == nil {
		t.Fatal("oversized request accepted")
	}
	query.Identity = ""
	if _, err := marshalHotStuff2SyncRequest(query); err == nil {
		t.Fatal("empty identity encoded")
	}
	if _, err := marshalHotStuff2SyncResponse(hotStuff2SyncResponse{}); err == nil {
		t.Fatal("empty historical bundle encoded")
	}
	if _, err := marshalHotStuff2SyncResponse(hotStuff2SyncResponse{Packets: make([]hotStuff2Packet, hotStuff2SyncMaxBodies+1)}); err == nil {
		t.Fatal("unbounded historical bundle encoded")
	}
}
