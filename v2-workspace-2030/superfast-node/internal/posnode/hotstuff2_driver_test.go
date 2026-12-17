package posnode

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"os"
	"sort"
	"strconv"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/crypto"
	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/programs/stake"
	"superfast-node/rpc"
	"superfast-node/structure"
	"superfast-node/vm"
)

type hs2Delivery struct {
	at      time.Time
	to      consensus.ValidatorID
	from    string
	payload []byte
}
type hs2NativeFixture struct {
	nodes   map[consensus.ValidatorID]*posNode
	queue   []hs2Delivery
	now     time.Time
	first   time.Time
	packets int
	drop    func(hotStuff2Packet, consensus.ValidatorID) bool
}

func newHS2NativeFixture(t testing.TB) *hs2NativeFixture {
	t.Helper()
	fixture := &hs2NativeFixture{nodes: make(map[consensus.ValidatorID]*posNode), now: time.Now()}
	fixture.first = fixture.now
	base := minimalNodeConfigForValidation()
	enabled := true
	base.ValidatorEnabled = &enabled
	base.ConsensusEnabled = &enabled
	base.ChainID = "superfast-hs2-native-offline"
	base.ConsensusProtocol = consensus.HotStuff2Protocol
	base.Genesis.TreasuryAddress = "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP"
	base.GenesisStartMs = fixture.now.UnixMilli()
	base.EpochSlots = 8
	base.SlotMillis = 400
	base.HotStuff2DelayMillis = 50
	base.HotStuff2ViewTimeoutMillis = 1000
	base.Genesis.InitialSupplyLamports = 10_000_000_000_000_000_000
	base.Genesis.FundedAccounts[0].Lamports = 100_000_000_000
	for index := 0; index < 4; index++ {
		prefix := fmt.Sprintf("superfast-hs2-offline-%d", index)
		base.Genesis.InitialValidators = append(base.Genesis.InitialValidators, genesisValidatorConfig{StakerSeed: prefix + "-staker", ValidatorSeed: prefix + "-validator", ConsensusSeed: prefix + "-consensus", PeerID: mustRawKeyPair(prefix + "-peer").peerID, StakeLamports: stake.MinimumStakeLamports})
	}
	for index := 0; index < 4; index++ {
		prefix := fmt.Sprintf("superfast-hs2-offline-%d", index)
		config := base
		config.NodeName = prefix
		config.DataPath = t.TempDir()
		config.PeerSeed = prefix + "-peer"
		config.StakerSeed = prefix + "-staker"
		config.ValidatorSeed = prefix + "-validator"
		config.ConsensusSeed = prefix + "-consensus"
		normalized, err := normalizeNodeConfig(config)
		if err != nil {
			t.Fatal(err)
		}
		node, err := newPosNode(normalized, slog.New(slog.NewJSONHandler(io.Discard, nil)))
		if err != nil {
			t.Fatal(err)
		}
		id := consensus.NewValidatorID(node.consensusKeyPair.PublicKey)
		fixture.nodes[id] = node
	}
	t.Cleanup(func() {
		for _, node := range fixture.nodes {
			node.closeRuntimeResources()
		}
	})
	fixture.now = time.Now()
	// Start every logical consensus clock together after circuit/key/database
	// setup. Slow race instrumentation must not consume a simulated view before
	// the model delivers its first packet. No production timeout is extended.
	for _, node := range fixture.nodes {
		driver, err := newHotStuff2Driver(node, fixture.now)
		if err != nil {
			t.Fatal(err)
		}
		node.hotStuff2 = driver
	}
	fixture.connect()
	return fixture
}

func (fixture *hs2NativeFixture) connect() {
	for _, node := range fixture.nodes {
		localNode := node
		node.hotStuff2.send = func(_ context.Context, targets []consensus.ValidatorID, packet hotStuff2Packet) error {
			payload, err := marshalHotStuff2Packet(packet)
			if err != nil {
				return err
			}
			for _, target := range targets {
				if fixture.drop != nil && fixture.drop(packet, target) {
					continue
				}
				if _, exists := fixture.nodes[target]; !exists {
					return fmt.Errorf("unknown offline target %s", target)
				}
				fixture.queue = append(fixture.queue, hs2Delivery{at: fixture.now.Add(50 * time.Millisecond), to: target, from: localNode.peerKeyPair.peerID, payload: append([]byte(nil), payload...)})
				fixture.packets++
			}
			return nil
		}
		node.hotStuff2.sendPeer = func(ctx context.Context, peer string, packet hotStuff2Packet) error {
			for id, target := range fixture.nodes {
				if target.peerKeyPair.peerID == peer {
					return localNode.hotStuff2.send(ctx, []consensus.ValidatorID{id}, packet)
				}
			}
			return fmt.Errorf("unknown offline peer %s", peer)
		}
	}
}

func (fixture *hs2NativeFixture) round(t testing.TB, height uint64) time.Duration {
	t.Helper()
	fixture.now = fixture.now.Add(200 * time.Millisecond)
	started := fixture.now
	var leader *posNode
	for _, node := range fixture.nodes {
		view := node.hotStuff2.app.State().View
		if node.hotStuff2.app.Leader(view) == consensus.NewValidatorID(node.consensusKeyPair.PublicKey) {
			leader = node
			break
		}
	}
	if leader == nil {
		t.Fatal("no HS2 leader")
	}
	if err := leader.hotStuff2.tick(context.Background(), fixture.now); err != nil {
		t.Fatalf("produce HS2 block: %v", err)
	}
	fixture.pump(t)
	fixture.assertFinality(t, height)
	return fixture.now.Sub(started)
}

func (fixture *hs2NativeFixture) pump(t testing.TB) {
	t.Helper()
	steps := 0
	for {
		internal := false
		for _, node := range fixture.nodes {
			if packet, ok := node.hotStuff2.app.Poll(); ok {
				internal = true
				if err := node.hotStuff2.handle(context.Background(), packet, fixture.now); err != nil {
					t.Fatalf("internal pending %s: %v", packet.Kind, err)
				}
			}
		}
		if len(fixture.queue) == 0 {
			if internal {
				continue
			}
			break
		}
		if steps > 1000 {
			t.Fatal("offline HS2 delivery did not converge")
		}
		steps++
		sort.SliceStable(fixture.queue, func(i, j int) bool { return fixture.queue[i].at.Before(fixture.queue[j].at) })
		delivery := fixture.queue[0]
		fixture.queue = fixture.queue[1:]
		fixture.now = delivery.at
		packet, err := unmarshalHotStuff2Packet(delivery.payload)
		if err != nil {
			t.Fatal(err)
		}
		packet.From = delivery.from
		if err := fixture.nodes[delivery.to].hotStuff2.handle(context.Background(), packet, fixture.now); err != nil {
			t.Fatalf("deliver %s to %s: %v", packet.Kind, delivery.to, err)
		}
	}
}

func TestHotStuff2NativeObserverCatchesUpAcrossTwoEpochs(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	for height := uint64(1); height <= 20; height++ {
		fixture.round(t, height)
	}
	var source *posNode
	for _, node := range fixture.nodes {
		source = node
		break
	}
	config := source.config
	disabled := false
	config.ValidatorEnabled = &disabled
	config.ConsensusEnabled = &disabled
	config.NodeRole = "full"
	config.NodeRoles = nil
	config.NodeCapabilities = nil
	config.PeerSeed = "hs2-late-observer"
	config.StakerSeed = ""
	config.ValidatorSeed = ""
	config.ConsensusSeed = ""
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
	fixture.nodes[consensus.NewValidatorID(observer.consensusKeyPair.PublicKey)] = observer
	fixture.connect()
	proof := source.hotStuff2.app.State().Committed
	packet := hotStuff2Packet{Kind: "commit-proof", Proof: proof, AnchorProof: source.hotStuff2.app.Inspect().Epoch.AnchorProof, From: source.peerKeyPair.peerID}
	if err := observer.hotStuff2.handle(context.Background(), packet, fixture.now); err != nil {
		t.Fatal(err)
	}
	fixture.pump(t)
	fixture.assertFinality(t, 20)
	if observer.hotStuff2.app.State().LastCommitView != 0 {
		t.Fatal("observer signed a consensus vote")
	}
}

func (fixture *hs2NativeFixture) assertFinality(t testing.TB, height uint64) {
	t.Helper()
	var hash string
	var root string
	for _, node := range fixture.nodes {
		head := node.ledger.Head()
		if head.Height != height || head.FinalizedHeight != height || head.FinalizedHash != head.BlockHash {
			t.Fatalf("same-block finality not reached: %+v", head)
		}
		if node.ledger.FinalityDepth() != 0 {
			t.Fatal("legacy depth remained active")
		}
		if hash == "" {
			hash = head.BlockHash.String()
			root = head.StateRoot.String()
		} else if hash != head.BlockHash.String() || root != head.StateRoot.String() {
			t.Fatal("native ledgers diverged")
		}
	}
}

func TestHotStuff2NativeLostVote2RecoversAtEpochBoundary(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	for height := uint64(1); height < 8; height++ {
		fixture.round(t, height)
	}
	fixture.drop = func(packet hotStuff2Packet, _ consensus.ValidatorID) bool { return packet.Kind == "vote2" }
	fixture.now = fixture.now.Add(200 * time.Millisecond)
	for _, node := range fixture.nodes {
		if node.hotStuff2.app.Leader(8) == consensus.NewValidatorID(node.consensusKeyPair.PublicKey) {
			if err := node.hotStuff2.tick(context.Background(), fixture.now); err != nil {
				t.Fatal(err)
			}
			break
		}
	}
	fixture.pump(t)
	fixture.assertFinality(t, 7)
	fixture.drop = nil
	fixture.now = fixture.now.Add(2 * time.Second)
	for _, node := range fixture.nodes {
		if err := node.hotStuff2.tick(context.Background(), fixture.now); err != nil {
			t.Fatal(err)
		}
	}
	fixture.pump(t)
	fixture.assertFinality(t, 8)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	fixture.round(t, 9)
}

func TestHotStuff2NativeFourLedgersFinalizeAndCrossEpochOffline(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	wall := time.Now()
	var maximum time.Duration
	for height := uint64(1); height <= 10; height++ {
		elapsed := fixture.round(t, height)
		if elapsed > maximum {
			maximum = elapsed
		}
		if elapsed >= time.Second {
			t.Fatalf("offline 50ms-link model missed one-second target: %s", elapsed)
		}
	}
	for _, node := range fixture.nodes {
		if node.hotStuff2.app.Inspect().Epoch.Snapshot.EpochID != 1 {
			t.Fatal("committee did not change at finalized height boundary")
		}
	}
	t.Logf("4 real native ledgers, 10 blocks, epoch handoff, Borsh packets, BLS verification and database commits: max modeled proposal-to-all-finality=%s; local CPU/IO wall time=%s; packets=%d; no listeners or node processes started", maximum, time.Since(wall), fixture.packets)
}

func TestHotStuff2NativeRestartRecoversLocksAndEpochRewardProofs(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	for height := uint64(1); height <= 9; height++ {
		fixture.round(t, height)
	}
	for id, node := range fixture.nodes {
		config := node.config
		node.closeRuntimeResources()
		restarted, err := newPosNode(config, slog.New(slog.NewJSONHandler(io.Discard, nil)))
		if err != nil {
			t.Fatal(err)
		}
		fixture.nodes[id] = restarted
		if restarted.hotStuff2.app.State().Committed == nil || restarted.hotStuff2.app.State().Committed.Commit.Height != 9 {
			t.Fatal("lost finalized safety state on restart")
		}
	}
	// Reopened nodes must share the fixture's logical clock, as at initial
	// construction. Faster execution can leave the modeled parent timestamp
	// ahead of wall time; resetting only fixture.now rewinds the model while
	// each restored engine starts a different wall-clock deadline.
	if wall := time.Now(); wall.After(fixture.now) {
		fixture.now = wall
	}
	for _, node := range fixture.nodes {
		driver, err := newHotStuff2Driver(node, fixture.now)
		if err != nil {
			t.Fatal(err)
		}
		node.hotStuff2 = driver
	}
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	fixture.connect()
	fixture.round(t, 10)
	for _, node := range fixture.nodes {
		status, err := node.GetConsensusStatus(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		value := status.(consensusStatusJSON)
		if !value.Available || value.EpochID != 1 || value.Protocol != consensus.HotStuff2Protocol || value.FinalityLatency == nil || value.FinalityLatency.FixedBlockInterval {
			t.Fatalf("incorrect H2 status after restart: %+v", value)
		}
	}
}

func TestHotStuff2NativeSolidityTransactionsFinalizeOnFourLedgers(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	payer := mustStructureKeyPair("treasury")
	program := mustStructureKeyPair("hs2-evm-program-offline")
	state := mustStructureKeyPair("hs2-evm-state-offline")
	data, err := os.ReadFile("../../vm/testdata/solidity.json")
	if err != nil {
		t.Fatal(err)
	}
	var compiled struct {
		Contracts map[string]struct {
			EVM struct{ Bytecode struct{ Object string } }
		}
	}
	if err := json.Unmarshal(data, &compiled); err != nil {
		t.Fatal(err)
	}
	code, err := hex.DecodeString(compiled.Contracts["Counter"].EVM.Bytecode.Object)
	if err != nil {
		t.Fatal(err)
	}
	argument := make([]byte, 32)
	argument[31] = 42
	envelope, err := vm.EncodeEVMBytecode(append(code, argument...), vm.Address(payer.PublicKey))
	if err != nil {
		t.Fatal(err)
	}
	var sample *posNode
	for _, node := range fixture.nodes {
		sample = node
		break
	}
	headHash := func() structure.Hash { return sample.ledger.Head().BlockHash }
	include := func(height uint64, tx structure.Transaction) {
		t.Helper()
		id, err := tx.TxIDString()
		if err != nil {
			t.Fatal(err)
		}
		for _, node := range fixture.nodes {
			seedPendingTransactions(t, node, tx)

		}
		wall := time.Now()
		modeled := fixture.round(t, height)
		for _, node := range fixture.nodes {
			outcome, found, err := node.ledger.TransactionOutcome(id)
			if err != nil || !found || outcome.Status != structure.TransactionStatusConfirmed {
				t.Fatalf("EVM transaction was not finalized: %v %+v found=%t", err, outcome, found)
			}
		}
		t.Logf("Solidity native transaction height=%d: model network=%s, local full build/execute/BLS/durable commits=%s, conservative combined=%s", height, modeled, time.Since(wall), modeled+time.Since(wall))
	}
	deploy, err := blockchain.NewDeployContractTransaction(payer, program, envelope, 0, headHash())
	if err != nil {
		t.Fatal(err)
	}
	include(1, deploy)
	create, err := blockchain.NewCreateContractAccountTransaction(payer, state, program.PublicKey, 128*1024, 0, headHash())
	if err != nil {
		t.Fatal(err)
	}
	include(2, create)
	invoke := func(operation uint8, calldata []byte) structure.Transaction {
		t.Helper()
		payload, err := (structure.EVMInstruction{Operation: operation, GasLimit: 1_000_000, Data: calldata}).MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		tx, err := blockchain.NewInvokeContractTransaction(payer, program.PublicKey, []structure.AccountMeta{{PublicKey: state.PublicKey, IsWritable: true}, {PublicKey: payer.PublicKey, IsSigner: true, IsWritable: true}}, payload, nil, headHash())
		if err != nil {
			t.Fatal(err)
		}
		return tx
	}
	include(3, invoke(structure.EVMOperationCreate, nil))
	word := make([]byte, 32)
	word[31] = 99
	setTransaction := invoke(structure.EVMOperationCall, append(crypto.Keccak256([]byte("set(uint256)"))[:4], word...))
	include(4, setTransaction)
	setID, _ := setTransaction.TxIDString()
	query := invoke(structure.EVMOperationCall, crypto.Keccak256([]byte("value()"))[:4])
	for _, node := range fixture.nodes {
		result, err := node.executePreflightTransaction(context.Background(), query, node.ledger.Head(), node.ledger.State(), node.blockhashQueue, nil)
		if err != nil || result.Execution.ReturnData == nil || new(big.Int).SetBytes(result.Execution.ReturnData.Data).Uint64() != 99 {
			t.Fatalf("finalized Solidity state or ABI return diverged: %v %+v", err, result)
		}
	}
	for id, node := range fixture.nodes {
		verify := func(node *posNode) {
			detail, err := node.GetTransaction(context.Background(), setID)
			if err != nil {
				t.Fatal(err)
			}
			proposal, hash, found, err := node.ledger.TransactionByID(setID)
			if err != nil || !found {
				t.Fatal("missing finalized receipt", err)
			}
			receipt, err := rpc.VerifyExecutionReceipt(detail.ExecutionReceipt, proposal.Header.ReceiptRoot, setID, node.config.ChainID)
			if err != nil || len(receipt.EVMEvents) != 1 || receipt.EVMEvents[0].Program != program.PublicKey || receipt.EVMEvents[0].Realm != state.PublicKey || len(receipt.EVMEvents[0].Data) != 32 || receipt.EVMEvents[0].Data[31] != 99 {
				t.Fatalf("historical event not authenticated: %v %+v", err, receipt)
			}
			dto := *detail.ExecutionReceipt
			dto.EVMEvents = append([]rpc.EVMEventResult(nil), dto.EVMEvents...)
			dto.EVMEvents[0].Realm = "forged-realm"
			if _, err := rpc.VerifyExecutionReceipt(&dto, proposal.Header.ReceiptRoot, setID, node.config.ChainID); err == nil {
				t.Fatal("accepted forged RPC event domain")
			}
			_ = hash
		}
		verify(node)
		config := node.config
		node.closeRuntimeResources()
		restarted, err := newPosNode(config, slog.New(slog.NewJSONHandler(io.Discard, nil)))
		if err != nil {
			t.Fatal(err)
		}
		fixture.nodes[id] = restarted
		verify(restarted)
	}
	// Local persisted receipt corruption cannot masquerade as a valid history.
	for _, node := range fixture.nodes {
		_, hash, _, _ := node.ledger.TransactionByID(setID)
		data, err := node.db.Get(database.TableBlock, hash[:])
		if err != nil {
			t.Fatal(err)
		}
		var stored map[string]json.RawMessage
		if err := json.Unmarshal(data, &stored); err != nil {
			t.Fatal(err)
		}
		var outcomes []structure.TransactionOutcome
		if err := json.Unmarshal(stored["transaction_outcomes"], &outcomes); err != nil {
			t.Fatal(err)
		}
		if len(outcomes) == 0 {
			t.Fatal("missing stored receipts")
		}
		outcomes[0].Receipt.EVMEvents[0].Data[31] ^= 1
		stored["transaction_outcomes"], _ = json.Marshal(outcomes)
		data, _ = json.Marshal(stored)
		if err := node.db.Put(database.TableBlock, hash[:], data); err != nil {
			t.Fatal(err)
		}
		if _, err := node.ledger.BlockOutcomesByHash(hash); err == nil {
			t.Fatal("accepted corrupted historical receipt")
		}
		break
	}

}

func TestHotStuff2WireRejectsUnknownVersionAndTrailingData(t *testing.T) {
	data, err := marshalHotStuff2Packet(hotStuff2Packet{Kind: "request"})
	if err != nil {
		t.Fatal(err)
	}
	bad := append([]byte(nil), data...)
	bad[4] = 99
	if _, err := unmarshalHotStuff2Packet(bad); err == nil {
		t.Fatal("unknown HS2 wire version accepted")
	}
	if _, err := unmarshalHotStuff2Packet(append(data, 1)); err == nil {
		t.Fatal("trailing HS2 payload accepted")
	}
}

func TestHotStuff2NativeLedgerRejectsLegacyFinalityBypasses(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	fixture.round(t, 1)
	for _, node := range fixture.nodes {
		head := node.ledger.Head()
		if _, err := node.ledger.ReorganizeTo(head.BlockHash); err == nil {
			t.Fatal("legacy fork selection remained enabled")
		}
		if _, err := node.ledger.SaveQC(consensus.QuorumCertificate{}); err == nil {
			t.Fatal("legacy QC store remained enabled")
		}
		if _, err := node.ledger.ImportFinalizedSnapshot(blockchain.ImportSnapshotRequest{}); err == nil {
			t.Fatal("legacy snapshot import remained enabled")
		}
		if node.ledger.Head() != head {
			t.Fatal("rejected legacy operation mutated the finalized ledger")
		}
	}
}

func TestHotStuff2NativeBootstrapAndPairedAdoptionRetainProtocol(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	for id, source := range fixture.nodes {
		manifest, err := bootstrapManifestFromConfig(source.config, true, 4, 4)
		if err != nil {
			t.Fatal(err)
		}
		if manifest.NetworkParameters.Version != 2 {
			t.Fatal("new consensus exported as legacy bootstrap parameters")
		}
		joining := minimalNodeConfigForValidation()
		joining.DataPath = t.TempDir()
		joined, err := applyBootstrapManifest(joining, manifest)
		if err != nil {
			t.Fatal(err)
		}
		if joined.ConsensusProtocol != consensus.HotStuff2Protocol || joined.ChainIdentityHash != source.config.ChainIdentityHash {
			t.Fatal("bootstrap dropped consensus parameters")
		}
		adopted := &posNode{logger: source.logger}
		if err := adopted.adoptPairedValidatorRuntime(source); err != nil {
			t.Fatal(err)
		}
		if adopted.hotStuff2 == nil || adopted.hotStuff2.binding.node != adopted {
			t.Fatal("paired runtime lost consensus driver ownership")
		}
		fixture.nodes[id] = adopted
		break
	}
	fixture.connect()
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	fixture.round(t, 1)
}

func TestHotStuff2ConfigPinsPublishedGenesisAndIsolatesLegacyNetwork(t *testing.T) {
	base := minimalNodeConfigForValidation()
	base.DataPath = t.TempDir()
	base.GenesisStartMs = 1800000000000
	legacy, err := normalizeNodeConfig(base)
	if err != nil {
		t.Fatal(err)
	}
	base.ConsensusProtocol = consensus.HotStuff2Protocol
	upgraded, err := normalizeNodeConfig(base)
	if err != nil {
		t.Fatal(err)
	}
	if upgraded.Genesis.TreasuryAddress != "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP" || upgraded.Genesis.InitialSupplyLamports != 10_000_000_000_000_000_000 {
		t.Fatal("new protocol selected historical genesis defaults")
	}
	if legacy.DataPath == upgraded.DataPath || legacy.P2PNetworkID == upgraded.P2PNetworkID {
		t.Fatal("protocol upgrade reused legacy ledger or peer network")
	}
	base.Genesis.TreasuryAddress = mustStructureKeyPair("wrong-genesis-for-upgrade-test").PublicKey.String()
	if _, err := normalizeNodeConfig(base); err == nil {
		t.Fatal("replacement genesis wallet accepted")
	}
}

func TestHotStuff2NativeLatencyProfileOffline(t *testing.T) {
	blocks := 32
	if value := os.Getenv("SUPERFAST_PROFILE_BLOCKS"); value != "" {
		var err error
		blocks, err = strconv.Atoi(value)
		if err != nil || blocks < 2 || blocks > 1024 || blocks%2 != 0 {
			t.Fatal("SUPERFAST_PROFILE_BLOCKS must be an even integer from 2 to 1024")
		}
	}
	emptyBlocks := uint64(blocks / 2)
	fixture := newHS2NativeFixture(t)
	fixture.now = fixture.now.Add(300 * time.Millisecond)
	payer := mustStructureKeyPair("treasury")
	var samples []time.Duration
	var violations int
	for height := uint64(1); height <= uint64(blocks); height++ {
		if height > emptyBlocks {
			var headHash structure.Hash
			for _, node := range fixture.nodes {
				headHash = node.ledger.Head().BlockHash
				break
			}
			for index := 0; index < 64; index++ {
				destination := mustStructureKeyPair(fmt.Sprintf("hs2-load-%d-%d", height, index))
				tx, err := blockchain.NewTransferTransaction(payer, destination.PublicKey, 1_000_000, headHash)
				if err != nil {
					t.Fatal(err)
				}
				_, err = tx.TxIDString()
				if err != nil {
					t.Fatal(err)
				}
				for _, node := range fixture.nodes {
					seedPendingTransactions(t, node, tx)

				}
			}
		}
		started := time.Now()
		modeled := fixture.round(t, height)
		combined := modeled + time.Since(started)
		samples = append(samples, combined)
		if combined > time.Second {
			violations++
		}
		if height > emptyBlocks {
			for _, node := range fixture.nodes {
				proposal, _, found, err := node.ledger.BlockByHeight(height)
				if err != nil || !found || len(proposal.Transactions) != 64 {
					t.Fatalf("load profile failed to include 64 transfers: %v", err)
				}
			}
		}
	}
	sort.Slice(samples, func(i, j int) bool { return samples[i] < samples[j] })
	percentile := func(p int) time.Duration { return samples[(len(samples)*p+99)/100-1] }
	t.Logf("%d blocks (%d empty + %d x 64 signed transfers), four durable ledgers, 50ms one-way model + all serial local build/execution/signature/commit CPU and IO: p50=%s p95=%s p99=%s max=%s over1s=%d/%d; modeled, not a live network SLO", blocks, emptyBlocks, emptyBlocks, percentile(50), percentile(95), percentile(99), samples[len(samples)-1], violations, len(samples))
	if os.Getenv("SUPERFAST_ENFORCE_1S") == "1" && violations > 0 {
		t.Fatalf("offline one-second acceptance failed: %d/%d blocks over budget", violations, len(samples))
	}
}
