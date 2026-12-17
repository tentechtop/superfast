package posnode

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"io"
	"log/slog"
	"reflect"
	"testing"
	"time"

	"superfast-node/consensus"
	"superfast-node/p2p"
	"superfast-node/programs/stake"
)

// Build the seed once per fuzz process through production block execution,
// signing, both voting phases, synchronous persistence and the sync responder.
// This isolated one-validator codec fixture is not a Byzantine safety test. It
// opens no sockets and has no dependency on a user's node, account or ledger.
func hotStuff2SyncFuzzSeeds(f *testing.F) ([]byte, []byte) {
	f.Helper()
	config := minimalNodeConfigForValidation()
	enabled := true
	config.ValidatorEnabled, config.ConsensusEnabled = &enabled, &enabled
	config.ChainID = "superfast-hs2-sync-wire-fuzz-only"
	config.ConsensusProtocol = consensus.HotStuff2Protocol
	config.GenesisStartMs = time.Now().UnixMilli()
	config.EpochSlots, config.SlotMillis = 8, 400
	config.HotStuff2DelayMillis, config.HotStuff2ViewTimeoutMillis = 50, 1000
	config.Genesis.TreasuryAddress = "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP"
	config.Genesis.InitialSupplyLamports = 10_000_000_000_000_000_000
	config.Genesis.FundedAccounts[0].Lamports = 100_000_000_000
	config.PeerSeed = "hs2-sync-wire-fuzz-only-peer"
	config.StakerSeed = "hs2-sync-wire-fuzz-only-staker"
	config.ValidatorSeed = "hs2-sync-wire-fuzz-only-validator"
	config.ConsensusSeed = "hs2-sync-wire-fuzz-only-consensus"
	config.DataPath = f.TempDir()
	config.DataRootPath = config.DataPath
	config.Genesis.InitialValidators = []genesisValidatorConfig{{StakerSeed: config.StakerSeed, ValidatorSeed: config.ValidatorSeed, ConsensusSeed: config.ConsensusSeed, PeerID: mustRawKeyPair(config.PeerSeed).peerID, StakeLamports: stake.MinimumStakeLamports}}
	normalized, err := normalizeNodeConfig(config)
	if err != nil {
		f.Fatal(err)
	}
	node, err := newPosNode(normalized, slog.New(slog.NewJSONHandler(io.Discard, nil)))
	if err != nil {
		f.Fatal(err)
	}
	defer node.closeRuntimeResources()
	query := hs2SyncQuery(node)
	var pending []hotStuff2Packet
	node.hotStuff2.send = func(_ context.Context, targets []consensus.ValidatorID, packet hotStuff2Packet) error {
		for _, target := range targets {
			if target != consensus.NewValidatorID(node.consensusKeyPair.PublicKey) {
				return fmt.Errorf("unexpected external fuzz fixture target")
			}
			pending = append(pending, packet)
		}
		return nil
	}
	now := time.Now().Add(250 * time.Millisecond)
	if err := node.hotStuff2.tick(context.Background(), now); err != nil {
		f.Fatal(err)
	}
	for deliveries := 0; len(pending) > 0; deliveries++ {
		if deliveries >= 64 {
			f.Fatal("single-node codec seed did not quiesce")
		}
		packet := pending[0]
		pending = pending[1:]
		if err := node.hotStuff2.handle(context.Background(), packet, now); err != nil {
			f.Fatal(err)
		}
	}
	if node.ledger.Head().Height != 1 {
		f.Fatal("real driver did not finalize the codec seed block")
	}
	response, err := node.buildHotStuff2SyncResponse(query)
	if err != nil {
		f.Fatal(err)
	}
	if err := consensus.VerifyHotStuff2CommitProof(node.config.ChainID, node.hotStuff2.app.Inspect().Epoch.Snapshot, response.Proof); err != nil {
		f.Fatalf("seed finality is not cryptographically valid: %v", err)
	}
	requestWire, err := marshalHotStuff2SyncRequest(query)
	if err != nil {
		f.Fatal(err)
	}
	responseWire, err := marshalHotStuff2SyncResponse(response)
	if err != nil {
		f.Fatal(err)
	}
	return requestWire, responseWire
}

func FuzzHotStuff2SyncWireRejectsMalformedMessages(f *testing.F) {
	requestWire, responseWire := hotStuff2SyncFuzzSeeds(f)
	for kind, wire := range [][]byte{requestWire, responseWire} {
		f.Add(uint8(kind), wire)
		for _, length := range []int{0, 1, 3, 4, 7, len(wire) / 2, len(wire) - 1} {
			f.Add(uint8(kind), append([]byte(nil), wire[:length]...))
		}
		// Identity length follows the four-byte magic. Keep the actual input
		// tiny while advertising a hostile container length; do not allocate it.
		badLength := append([]byte(nil), wire[:8]...)
		binary.LittleEndian.PutUint32(badLength[4:], ^uint32(0))
		f.Add(uint8(kind), badLength)
		f.Add(uint8(kind), append(append([]byte(nil), wire...), 0))
	}
	f.Fuzz(func(t *testing.T, kind uint8, data []byte) {
		if len(data) > p2p.DefaultMaxMessageSize {
			return
		}
		if kind&1 == 0 {
			request, err := unmarshalHotStuff2SyncRequest(data)
			if err != nil {
				return
			}
			for _, identity := range []string{request.ChainID, request.Identity, request.Genesis} {
				if len(identity) == 0 || len(identity) > 256 {
					t.Fatal("request decoder escaped its identity-length constraint")
				}
			}
			if request.Height == 0 {
				t.Fatal("request decoder escaped its nonzero-height constraint")
			}
			canonical, err := marshalHotStuff2SyncRequest(request)
			if err != nil {
				t.Fatalf("accepted request cannot encode: %v", err)
			}
			again, err := unmarshalHotStuff2SyncRequest(canonical)
			if err != nil || request != again {
				t.Fatalf("accepted request changes across wire roundtrip: %v", err)
			}
			stable, err := marshalHotStuff2SyncRequest(again)
			if err != nil || !bytes.Equal(canonical, stable) {
				t.Fatalf("request canonical encoding is unstable: %v", err)
			}
			return
		}
		response, err := unmarshalHotStuff2SyncResponse(data)
		if err != nil {
			return
		}
		for _, identity := range []string{response.ChainID, response.Identity, response.Genesis} {
			if len(identity) == 0 || len(identity) > 256 {
				t.Fatal("response decoder escaped its identity-length constraint")
			}
		}
		if len(response.Packets) == 0 || len(response.Packets) > hotStuff2SyncMaxBodies {
			t.Fatal("response decoder escaped its body-count constraint")
		}
		// The driver, rather than the structural decoder, checks response height,
		// committee membership, QC signatures, block kind, ancestry and roots.
		// Structurally readable but unauthenticated values are not fuzz failures.
		canonical, err := marshalHotStuff2SyncResponse(response)
		if err != nil {
			t.Fatalf("accepted response cannot encode: %v", err)
		}
		again, err := unmarshalHotStuff2SyncResponse(canonical)
		if err != nil || !reflect.DeepEqual(response, again) {
			t.Fatalf("accepted response changes across wire roundtrip: %v", err)
		}
		stable, err := marshalHotStuff2SyncResponse(again)
		if err != nil || !bytes.Equal(canonical, stable) {
			t.Fatalf("response canonical encoding is unstable: %v", err)
		}
	})
}
