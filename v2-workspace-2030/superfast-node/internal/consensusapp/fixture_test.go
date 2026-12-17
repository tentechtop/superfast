package consensusapp

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/cloudflare/circl/sign/bls"
	"superfast-node/consensus"
	"superfast-node/structure"
)

func mustStructureKeyPair(seed string) structure.SuperfastKeyPair {
	digest := sha256.Sum256([]byte(seed))
	pair, err := structure.KeyPairFromSeed(digest[:])
	if err != nil {
		panic(err)
	}
	return pair
}
func mustBLSKeyPair(seed string) consensus.BLSKeyPair {
	digest := sha256.Sum256([]byte(seed))
	pair, err := consensus.BLSKeyPairFromSeed(digest[:])
	if err != nil {
		panic(err)
	}
	return pair
}
func mustHash(seed string) structure.Hash { return structure.Hash(sha256.Sum256([]byte(seed))) }

type testCodec struct{}

func (testCodec) Encode(packet Packet) ([]byte, error) { return json.Marshal(packet) }
func (testCodec) Decode(data []byte) (Packet, error) {
	var packet Packet
	err := json.Unmarshal(data, &packet)
	return packet, err
}

type testTransport struct {
	send func(context.Context, []consensus.ValidatorID, Packet) error
	peer func(context.Context, string, Packet) error
}

func (transport *testTransport) Send(ctx context.Context, _ consensus.EpochSnapshot, ids []consensus.ValidatorID, packet Packet) error {
	if transport.send != nil {
		return transport.send(ctx, ids, packet)
	}
	return nil
}
func (transport *testTransport) SendPeer(ctx context.Context, peer string, packet Packet) error {
	if transport.peer != nil {
		return transport.peer(ctx, peer, packet)
	}
	return nil
}

type testObserver struct {
	epoch     consensus.EpochSnapshot
	schedules map[uint64]consensus.LeaderSchedule
	failures  []error
}

func newTestObserver() *testObserver {
	return &testObserver{schedules: make(map[uint64]consensus.LeaderSchedule)}
}
func (observer *testObserver) PublishSchedule(snapshot consensus.EpochSnapshot, schedule consensus.LeaderSchedule) {
	observer.epoch = snapshot
	observer.schedules[snapshot.EpochID] = schedule
}
func (observer *testObserver) Committed(Head, Candidate)                             {}
func (observer *testObserver) Failed(err error)                                      { observer.failures = append(observer.failures, err) }
func (observer *testObserver) Log(context.Context, slog.Level, string, ...slog.Attr) {}

type testSigner struct {
	pair consensus.BLSKeyPair
	sign func([]byte) ([]byte, error)
}

func (signer *testSigner) PublicKey() []byte { return append([]byte(nil), signer.pair.PublicKey...) }
func (signer *testSigner) Sign(message []byte) ([]byte, error) {
	if signer.sign != nil {
		return signer.sign(message)
	}
	key := new(bls.PrivateKey[bls.KeyG2SigG1])
	if err := key.UnmarshalBinary(signer.pair.PrivateKey); err != nil {
		return nil, err
	}
	return bls.Sign(key, message), nil
}

type testPorts struct {
	processed     func([]string) (map[string]struct{}, error)
	headRead      func()
	head          Head
	validators    consensus.ValidatorSet
	safety        *consensus.HotStuff2State
	packets       map[structure.Hash]Packet
	proposals     map[uint64]Packet
	saveSafety    func(consensus.HotStuff2State) error
	loadSafety    func() (consensus.HotStuff2State, bool, error)
	saveCandidate func(Candidate, Packet) error
	build         func(context.Context, BuildRequest) (consensus.BlockProductionResult, error)
	verify        func(context.Context, VerifyRequest) (consensus.BlockVerificationResult, error)
}

func (port *testPorts) ProcessedTransactions(ids []string) (map[string]struct{}, error) {
	if port.processed != nil {
		return port.processed(ids)
	}
	return map[string]struct{}{}, nil
}

func (port *testPorts) Head() Head {
	if port.headRead != nil {
		port.headRead()
	}
	return port.head
}
func (port *testPorts) Genesis() (consensus.ChainState, Head, error) {
	return consensus.ChainState{}, port.head, nil
}
func (port *testPorts) Candidate(structure.Hash) (Candidate, bool, error) {
	return Candidate{}, false, nil
}
func (port *testPorts) AtHeight(uint64) (Candidate, structure.Hash, bool, error) {
	return Candidate{}, structure.Hash{}, false, nil
}
func (port *testPorts) Finality(structure.Hash) (Finality, bool, error) {
	return Finality{}, false, nil
}
func (port *testPorts) Derive(consensus.ChainState, uint64, consensus.EpochSnapshot) (consensus.ValidatorSet, error) {
	return port.validators, nil
}
func (port *testPorts) SaveEpoch(Epoch) error { return nil }
func (port *testPorts) LoadSafety() (consensus.HotStuff2State, bool, error) {
	if port.loadSafety != nil {
		return port.loadSafety()
	}
	if port.safety != nil {
		return *port.safety, true, nil
	}
	return consensus.HotStuff2State{}, false, nil
}
func (port *testPorts) SaveSafety(state consensus.HotStuff2State) error {
	if port.saveSafety != nil {
		return port.saveSafety(state)
	}
	port.safety = &state
	return nil
}
func (port *testPorts) SaveCandidate(candidate Candidate, packet Packet) error {
	if port.saveCandidate != nil {
		return port.saveCandidate(candidate, packet)
	}
	return nil
}
func (port *testPorts) LoadPacket(hash structure.Hash) (Packet, bool, error) {
	packet, exists := port.packets[hash]
	return packet, exists, nil
}
func (port *testPorts) LoadProposal(view uint64) (Packet, bool, error) {
	packet, exists := port.proposals[view]
	return packet, exists, nil
}
func (port *testPorts) SaveProposal(view uint64, packet Packet) error {
	if port.proposals == nil {
		port.proposals = make(map[uint64]Packet)
	}
	port.proposals[view] = packet
	return nil
}
func (port *testPorts) Commit(Candidate, Finality) (Head, error) {
	return Head{}, errors.New("unexpected commit")
}
func (port *testPorts) Select(int64, uint64) []structure.Transaction { return nil }
func (port *testPorts) Build(ctx context.Context, request BuildRequest) (consensus.BlockProductionResult, error) {
	if port.build != nil {
		return port.build(ctx, request)
	}
	return consensus.BlockProductionResult{}, errors.New("unexpected block build")
}
func (port *testPorts) Verify(ctx context.Context, request VerifyRequest) (consensus.BlockVerificationResult, error) {
	if port.verify != nil {
		return port.verify(ctx, request)
	}
	return consensus.BlockVerificationResult{}, errors.New("unexpected block verification")
}

func newApplicationFixture(t *testing.T, observer bool) (*Service, *testPorts, *testSigner, *testObserver, time.Time) {
	t.Helper()
	pair := mustStructureKeyPair("isolated-application-validator")
	blsPair := mustBLSKeyPair("isolated-application-bls")
	set, err := consensus.NewValidatorSet([]consensus.ValidatorState{{ValidatorID: consensus.NewValidatorID(pair.PublicKey), AccountAddress: pair.PublicKey, ConsensusPublicKey: pair.PublicKey, BLSPublicKey: blsPair.PublicKey, StakeLamports: 100, Status: consensus.ValidatorStatusActive, P2PPeerID: "isolated-application-peer"}})
	if err != nil {
		t.Fatal(err)
	}
	port := &testPorts{head: Head{BlockHash: mustHash("isolated-application-genesis")}, validators: set}
	signer := &testSigner{pair: blsPair}
	observed := newTestObserver()
	now := time.Unix(1800000000, 0)
	service, err := New(Config{ChainID: "isolated-application", Identity: "identity", Genesis: "genesis", GenesisStartMillis: now.UnixMilli(), EpochSlots: 8, LocalID: consensus.NewValidatorID(pair.PublicKey), Observer: observer, NetworkDelayBound: 50 * time.Millisecond, ViewTimeout: time.Second, MaxWireBytes: 4 * 1024 * 1024}, Ports{History: port, Journal: port, Committer: port, Committee: port, Signer: signer, Transactions: port, Execution: port, Codec: testCodec{}, Transport: &testTransport{}, Observer: observed}, now)
	if err != nil {
		t.Fatal(err)
	}
	return service, port, signer, observed, now
}
