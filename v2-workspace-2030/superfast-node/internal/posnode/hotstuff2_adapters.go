package posnode

import (
	"context"
	"encoding/json"
	"log/slog"

	"github.com/cloudflare/circl/sign/bls"
	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/internal/consensusapp"
	"superfast-node/p2p"
	"superfast-node/structure"
)

// These are explicit adapters, not application state. Rebinding changes only
// resource ownership when an isolated bootstrap runtime is adopted by a node.
type hotStuff2Bindings struct {
	node   *posNode
	driver *hotStuff2Driver
}
type hotStuff2WireCodec struct{}

func (hotStuff2WireCodec) Encode(packet consensusapp.Packet) ([]byte, error) {
	return marshalHotStuff2Packet(packet)
}
func (hotStuff2WireCodec) Decode(data []byte) (consensusapp.Packet, error) {
	return unmarshalHotStuff2Packet(data)
}

type hotStuff2Signer struct {
	key    *bls.PrivateKey[bls.KeyG2SigG1]
	public []byte
}

func newHotStuff2Signer(pair consensus.BLSKeyPair) (consensusapp.Signer, error) {
	if len(pair.PrivateKey) == 0 {
		return nil, nil
	}
	key := new(bls.PrivateKey[bls.KeyG2SigG1])
	if err := key.UnmarshalBinary(pair.PrivateKey); err != nil {
		return nil, err
	}
	derived, err := consensus.BLSKeyPairFromPrivateKey(pair.PrivateKey)
	if err != nil {
		return nil, err
	}
	return &hotStuff2Signer{key: key, public: append([]byte(nil), derived.PublicKey...)}, nil
}
func (signer *hotStuff2Signer) PublicKey() []byte { return append([]byte(nil), signer.public...) }
func (signer *hotStuff2Signer) Sign(message []byte) ([]byte, error) {
	return bls.Sign(signer.key, message), nil
}

func applicationHead(head blockchain.Head) consensusapp.Head {
	return consensusapp.Head{Height: head.Height, Slot: head.Slot, FinalizedHeight: head.FinalizedHeight, BlockHash: head.BlockHash}
}
func (binding *hotStuff2Bindings) Head() consensusapp.Head {
	return applicationHead(binding.node.ledger.Head())
}
func (binding *hotStuff2Bindings) ProcessedTransactions(ids []string) (map[string]struct{}, error) {
	committed, err := binding.node.ledger.HasCommittedTransactions(ids)
	if err != nil {
		return nil, err
	}
	result := make(map[string]struct{})
	for i, yes := range committed {
		if yes {
			result[ids[i]] = struct{}{}
		}
	}
	return result, nil
}
func (binding *hotStuff2Bindings) Genesis() (consensus.ChainState, consensusapp.Head, error) {
	config, err := buildBlockchainGenesisConfig(binding.node.config)
	if err != nil {
		return consensus.ChainState{}, consensusapp.Head{}, err
	}
	state, head, err := blockchain.BuildGenesisState(config)
	return state, applicationHead(head), err
}
func (binding *hotStuff2Bindings) Candidate(hash structure.Hash) (consensusapp.Candidate, bool, error) {
	proposal, found, err := binding.node.ledger.BlockByHash(hash)
	if err != nil || !found {
		return consensusapp.Candidate{}, found, err
	}
	state, err := binding.node.ledger.StateAtBlockHash(hash)
	if err != nil {
		return consensusapp.Candidate{}, false, err
	}
	outcomes, err := binding.node.ledger.BlockOutcomesByHash(hash)
	if err != nil {
		return consensusapp.Candidate{}, false, err
	}
	return consensusapp.Candidate{Proposal: proposal, State: state, Outcomes: outcomes}, true, nil
}
func (binding *hotStuff2Bindings) AtHeight(height uint64) (consensusapp.Candidate, structure.Hash, bool, error) {
	_, hash, found, err := binding.node.ledger.BlockByHeight(height)
	if err != nil || !found {
		return consensusapp.Candidate{}, hash, found, err
	}
	candidate, found, err := binding.Candidate(hash)
	return candidate, hash, found, err
}
func (binding *hotStuff2Bindings) Finality(hash structure.Hash) (consensusapp.Finality, bool, error) {
	value, found, err := binding.node.ledger.HotStuff2FinalityByHash(hash)
	return consensusapp.Finality{Proof: value.Proof, Snapshot: value.Snapshot, Descendants: value.Descendants, SafetyState: value.SafetyState}, found, err
}
func (binding *hotStuff2Bindings) Derive(state consensus.ChainState, epoch uint64, previous consensus.EpochSnapshot) (consensus.ValidatorSet, error) {
	return blockchain.HotStuff2ValidatorSetFromStateAtEpoch(state, epoch, previous)
}
func (binding *hotStuff2Bindings) SaveEpoch(epoch consensusapp.Epoch) error {
	data, err := json.Marshal(epoch)
	if err != nil {
		return err
	}
	return binding.node.db.Update(database.TableCheckpoint, hotStuff2EpochKey(epoch.Snapshot.EpochID), data)
}
func (binding *hotStuff2Bindings) LoadSafety() (consensus.HotStuff2State, bool, error) {
	data, err := binding.node.db.Get(database.TableCheckpoint, blockchain.HotStuff2SafetyStateKey)
	if err != nil || len(data) == 0 {
		return consensus.HotStuff2State{}, false, err
	}
	var state consensus.HotStuff2State
	err = json.Unmarshal(data, &state)
	return state, err == nil, err
}
func (binding *hotStuff2Bindings) SaveSafety(state consensus.HotStuff2State) error {
	data, err := json.Marshal(state)
	if err != nil {
		return err
	}
	return binding.node.db.Update(database.TableCheckpoint, blockchain.HotStuff2SafetyStateKey, data)
}
func (binding *hotStuff2Bindings) SaveCandidate(candidate consensusapp.Candidate, packet consensusapp.Packet) error {
	hash, err := packet.Native.Hash()
	if err != nil {
		return err
	}
	if _, err = binding.node.ledger.SaveBlockCandidate(blockchain.CommitBlockRequest{Proposal: candidate.Proposal, NextState: candidate.State, TransactionOutcomes: candidate.Outcomes}); err != nil {
		return err
	}
	data, err := marshalHotStuff2Packet(packet)
	if err != nil {
		return err
	}
	return binding.node.db.Update(database.TableCheckpoint, hotStuff2PacketKey(hash), data)
}
func (binding *hotStuff2Bindings) loadPacket(key []byte) (consensusapp.Packet, bool, error) {
	data, err := binding.node.db.Get(database.TableCheckpoint, key)
	if err != nil || len(data) == 0 {
		return consensusapp.Packet{}, false, err
	}
	packet, err := unmarshalHotStuff2Packet(data)
	return packet, err == nil, err
}
func (binding *hotStuff2Bindings) LoadPacket(hash structure.Hash) (consensusapp.Packet, bool, error) {
	return binding.loadPacket(hotStuff2PacketKey(hash))
}
func (binding *hotStuff2Bindings) LoadProposal(view uint64) (consensusapp.Packet, bool, error) {
	return binding.loadPacket(hotStuff2ProposalKey(view))
}
func (binding *hotStuff2Bindings) SaveProposal(view uint64, packet consensusapp.Packet) error {
	data, err := marshalHotStuff2Packet(packet)
	if err != nil {
		return err
	}
	return binding.node.db.Update(database.TableCheckpoint, hotStuff2ProposalKey(view), data)
}
func (binding *hotStuff2Bindings) Commit(candidate consensusapp.Candidate, finality consensusapp.Finality) (consensusapp.Head, error) {
	head, err := binding.node.ledger.CommitHotStuff2Block(blockchain.CommitBlockRequest{Proposal: candidate.Proposal, NextState: candidate.State, TransactionOutcomes: candidate.Outcomes}, blockchain.HotStuff2Finality{Proof: finality.Proof, Snapshot: finality.Snapshot, Descendants: finality.Descendants, SafetyState: finality.SafetyState})
	return applicationHead(head), err
}
func (binding *hotStuff2Bindings) Select(now int64, view uint64) []structure.Transaction {
	binding.node.mutex.Lock()
	defer binding.node.mutex.Unlock()
	transactions, _ := binding.node.selectMempoolTransactionsLocked(now, view)
	return transactions
}
func (binding *hotStuff2Bindings) SelectExcluding(now int64, view uint64, excluded map[string]struct{}) []structure.Transaction {
	binding.node.mutex.Lock()
	defer binding.node.mutex.Unlock()
	transactions, _ := binding.node.selectMempoolTransactionsLocked(now, view, excluded)
	return transactions
}
func (binding *hotStuff2Bindings) blockhashQueue() structure.BlockhashQueue {
	binding.node.mutex.Lock()
	defer binding.node.mutex.Unlock()
	return binding.node.blockhashQueue.Clone()
}
func (binding *hotStuff2Bindings) Build(ctx context.Context, request consensusapp.BuildRequest) (consensus.BlockProductionResult, error) {
	node := binding.node
	var hashes map[uint64]structure.Hash
	if requiresEVMBlockHashes(request.Transactions) {
		var err error
		hashes, err = node.evmBlockHashes(request.ParentHash)
		if err != nil {
			return consensus.BlockProductionResult{}, err
		}
	}
	producer := consensus.BlockProducer{ProofVerifier: node.ledger.HotStuff2ProofVerifier(), ChainID: node.config.ChainID, ConsensusProtocol: consensus.HotStuff2Protocol, Executor: node.executor}
	return producer.ProduceBlockWithReport(ctx, consensus.ProduceBlockRequest{ProcessedTxIDs: request.ProcessedTxIDs, BlockHashes: hashes, TimestampUnixMilli: request.TimestampUnixMilli, ParentTimestampUnixMilli: request.ParentTimestampUnixMilli, GenesisTimestampUnixMilli: node.config.GenesisStartMs, Slot: request.View, ParentSlot: request.ParentSlot, Height: request.Height, EpochSnapshot: request.Snapshot, Schedule: request.Schedule, ParentHash: request.ParentHash, PreviousQCHash: request.PreviousQCHash, ParentState: request.ParentState, Transactions: request.Transactions, BlockhashQueue: binding.blockhashQueue(), LeaderKeyPair: node.consensusKeyPair, HotStuff2Rewards: request.Rewards, ProofSnapshots: request.ProofSnapshots, RewardConfig: node.config.rewardConfig()})
}
func (binding *hotStuff2Bindings) Verify(ctx context.Context, request consensusapp.VerifyRequest) (consensus.BlockVerificationResult, error) {
	node := binding.node
	var hashes map[uint64]structure.Hash
	if requiresEVMBlockHashes(request.Proposal.Transactions) {
		var err error
		hashes, err = node.evmBlockHashes(request.ParentHash)
		if err != nil {
			return consensus.BlockVerificationResult{}, err
		}
	}
	verifier := consensus.ProposalVerifier{ProofVerifier: node.ledger.HotStuff2ProofVerifier(), ChainID: node.config.ChainID, ConsensusProtocol: consensus.HotStuff2Protocol, Executor: node.executor}
	return verifier.VerifyProposalWithReport(ctx, consensus.VerifyProposalRequest{ProcessedTxIDs: request.ProcessedTxIDs, BlockHashes: hashes, Proposal: request.Proposal, ParentTimestampUnixMilli: request.ParentTimestampUnixMilli, GenesisTimestampUnixMilli: node.config.GenesisStartMs, ParentSlot: request.ParentSlot, EpochSnapshot: request.Snapshot, Schedule: request.Schedule, ParentHash: request.ParentHash, ParentState: request.ParentState, BlockhashQueue: binding.blockhashQueue(), Leader: request.Leader, ProofSnapshots: request.ProofSnapshots, RewardConfig: node.config.rewardConfig()})
}
func (binding *hotStuff2Bindings) PublishSchedule(snapshot consensus.EpochSnapshot, schedule consensus.LeaderSchedule) {
	binding.node.committee.Publish(snapshot, schedule)
}
func (binding *hotStuff2Bindings) Committed(head consensusapp.Head, candidate consensusapp.Candidate) {
	binding.node.recordCommittedBlockhash(head.Slot, head.BlockHash)
	binding.node.removeCommittedMempoolTransactions(candidate.Proposal.Transactions)
}
func (binding *hotStuff2Bindings) Failed(err error) { binding.node.reportFailure(err) }
func (binding *hotStuff2Bindings) Log(ctx context.Context, level slog.Level, message string, attrs ...slog.Attr) {
	if binding.node.logger != nil {
		binding.node.logger.LogAttrs(ctx, level, message, attrs...)
	}
}
func (binding *hotStuff2Bindings) SendPeer(ctx context.Context, peer string, packet consensusapp.Packet) error {
	if binding.driver.sendPeer != nil {
		return binding.driver.sendPeer(ctx, peer, packet)
	}
	if binding.node.host == nil {
		return nil
	}
	data, err := marshalHotStuff2Packet(packet)
	if err != nil {
		return err
	}
	return binding.node.host.Send(ctx, peer, p2p.Message{Type: p2p.ProtocolPoSHotStuff2V1, Payload: data, Flag: p2p.MessageFlagNotify})
}
func (binding *hotStuff2Bindings) Send(ctx context.Context, snapshot consensus.EpochSnapshot, ids []consensus.ValidatorID, packet consensusapp.Packet) error {
	if binding.driver.send != nil {
		return binding.driver.send(ctx, ids, packet)
	}
	encoded, err := marshalHotStuff2Packet(packet)
	if err != nil {
		return err
	}
	var peers []string
	local := consensus.NewValidatorID(binding.node.consensusKeyPair.PublicKey)
	for _, id := range ids {
		if id == local {
			if err := binding.driver.enqueue(packet); err != nil {
				return err
			}
			continue
		}
		if validator, exists := snapshot.ValidatorByID(id); exists && validator.P2PPeerID != "" {
			peers = append(peers, validator.P2PPeerID)
		}
	}
	if binding.node.host == nil {
		return nil
	}
	switch packet.Kind {
	case "proposal", "prepare", "commit-proof", "timeout-certificate":
		seen := make(map[string]bool, len(peers))
		for _, peer := range peers {
			seen[peer] = true
		}
		for _, peer := range binding.node.host.PeerSnapshots() {
			if !seen[peer.ID] && peer.ID != binding.node.peerKeyPair.peerID {
				// Extra observer pushes are best effort. A retained, disconnected
				// observer must not trigger blind relay fallback on every proposal.
				// Committee targets above retain their full reconnect/relay path.
				if connection, connected := binding.node.host.Connection(peer.ID); !connected || connection == nil {
					continue
				}
				peers = append(peers, peer.ID)
				seen[peer.ID] = true
			}
		}
	}
	return binding.node.host.Broadcast(ctx, peers, p2p.Message{Type: p2p.ProtocolPoSHotStuff2V1, Payload: encoded, Flag: p2p.MessageFlagNotify})
}

// Compile-time wiring checks keep each infrastructure dependency at its port.
var (
	_ consensusapp.History      = (*hotStuff2Bindings)(nil)
	_ consensusapp.Journal      = (*hotStuff2Bindings)(nil)
	_ consensusapp.Committer    = (*hotStuff2Bindings)(nil)
	_ consensusapp.Committee    = (*hotStuff2Bindings)(nil)
	_ consensusapp.Execution    = (*hotStuff2Bindings)(nil)
	_ consensusapp.Transactions = (*hotStuff2Bindings)(nil)
	_ consensusapp.Transport    = (*hotStuff2Bindings)(nil)
	_ consensusapp.Observer     = (*hotStuff2Bindings)(nil)
)
