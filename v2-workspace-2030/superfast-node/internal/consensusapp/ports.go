// Package consensusapp owns the serial HotStuff-2 application state. It knows
// protocol objects and explicit ports, never a node, database, network host,
// transaction pool, RPC server or execution engine implementation.
package consensusapp

import (
	"context"
	"log/slog"
	"time"

	"superfast-node/consensus"
	"superfast-node/structure"
)

const (
	// Signed transaction bytes, leaving transport room for framing and proofs
	// within the unchanged 4MiB authenticated packet ceiling.
	MaxBlockBytes           = 2 * 1024 * 1024
	MaxTransactionsPerBlock = consensus.MaxProposalTransactions
	MaxSyncBodies           = 129
	maxFutureTimestampDrift = 2 * time.Second
)

type Packet struct {
	Kind        string
	Native      *consensus.BlockProposal
	Proposal    *consensus.HotStuff2Proposal
	Vote        *consensus.HotStuff2Vote
	Certificate *consensus.HotStuff2QC
	Proof       *consensus.HotStuff2CommitProof
	AnchorProof *consensus.HotStuff2CommitProof
	Request     structure.Hash
	WaitingFor  structure.Hash `json:"-"`
	From        string         `json:"-"`
	ReceivedAt  time.Time      `json:"-"`
}

type Candidate struct {
	Proposal consensus.BlockProposal
	State    consensus.ChainState
	Outcomes []structure.TransactionOutcome
}

type Epoch struct {
	Snapshot     consensus.EpochSnapshot
	AnchorHash   structure.Hash
	AnchorHeight uint64
	StartView    uint64
	AnchorProof  *consensus.HotStuff2CommitProof
}

type Head struct {
	Height, Slot, FinalizedHeight uint64
	BlockHash                     structure.Hash
}

type Finality struct {
	Proof       consensus.HotStuff2CommitProof
	Snapshot    consensus.EpochSnapshot
	Descendants []consensus.BlockProposal
	SafetyState *consensus.HotStuff2State
}

type History interface {
	ProcessedTransactions([]string) (map[string]struct{}, error)
	Head() Head
	Genesis() (consensus.ChainState, Head, error)
	Candidate(structure.Hash) (Candidate, bool, error)
	AtHeight(uint64) (Candidate, structure.Hash, bool, error)
	Finality(structure.Hash) (Finality, bool, error)
}

// Journal must durably acknowledge each write. SaveCandidate stores the body,
// executed state, receipts and replay packet before the application may vote.
// SaveProposal preserves a leader's exact proposal across process recovery.
type Journal interface {
	SaveEpoch(Epoch) error
	LoadSafety() (consensus.HotStuff2State, bool, error)
	SaveSafety(consensus.HotStuff2State) error
	SaveCandidate(Candidate, Packet) error
	LoadPacket(structure.Hash) (Packet, bool, error)
	LoadProposal(uint64) (Packet, bool, error)
	SaveProposal(uint64, Packet) error
}

// Committer atomically commits the candidate and its authenticated finality,
// including SafetyState when supplied. Once this transaction has begun,
// cancellation cannot promise rollback; its durable result is authoritative.
type Committer interface {
	Commit(Candidate, Finality) (Head, error)
}
type Committee interface {
	Derive(consensus.ChainState, uint64, consensus.EpochSnapshot) (consensus.ValidatorSet, error)
}

// Signer identifies the configured key without revealing private key material.
// The engine invokes Sign only after its safety Journal callback succeeds.
type Signer interface {
	PublicKey() []byte
	Sign([]byte) ([]byte, error)
}

type BuildRequest struct {
	ProcessedTxIDs                               map[string]struct{}
	TimestampUnixMilli, ParentTimestampUnixMilli int64
	View, ParentSlot, Height                     uint64
	Snapshot                                     consensus.EpochSnapshot
	Schedule                                     consensus.LeaderSchedule
	ParentHash, PreviousQCHash                   structure.Hash
	ParentState                                  consensus.ChainState
	Transactions                                 []structure.Transaction
	Rewards                                      []consensus.HotStuff2CommitProof
	ProofSnapshots                               []consensus.EpochSnapshot
}

type VerifyRequest struct {
	ProcessedTxIDs           map[string]struct{}
	Proposal                 consensus.BlockProposal
	ParentTimestampUnixMilli int64
	ParentSlot               uint64
	Snapshot                 consensus.EpochSnapshot
	Schedule                 consensus.LeaderSchedule
	ParentHash               structure.Hash
	ParentState              consensus.ChainState
	Leader                   consensus.ValidatorState
	ProofSnapshots           []consensus.EpochSnapshot
}

type Transactions interface {
	Select(nowMillis int64, view uint64) []structure.Transaction
}
type ExcludingTransactions interface {
	SelectExcluding(nowMillis int64, view uint64, excluded map[string]struct{}) []structure.Transaction
}
type Execution interface {
	Build(context.Context, BuildRequest) (consensus.BlockProductionResult, error)
	Verify(context.Context, VerifyRequest) (consensus.BlockVerificationResult, error)
}

type Codec interface {
	Encode(Packet) ([]byte, error)
	Decode([]byte) (Packet, error)
}

// Send receives the authenticated current committee as an immutable input.
// An empty target list means broadcast to that committee. Transport adapters
// may additionally fan authenticated broadcast output out to observer peers.
type Transport interface {
	Send(context.Context, consensus.EpochSnapshot, []consensus.ValidatorID, Packet) error
	SendPeer(context.Context, string, Packet) error
}

type Observer interface {
	PublishSchedule(consensus.EpochSnapshot, consensus.LeaderSchedule)
	Committed(Head, Candidate)
	Failed(error)
	Log(context.Context, slog.Level, string, ...slog.Attr)
}

type Config struct {
	ChainID, Identity, Genesis     string
	GenesisStartMillis             int64
	EpochSlots                     uint64
	LocalID                        consensus.ValidatorID
	Observer                       bool
	NetworkDelayBound, ViewTimeout time.Duration
	MaxWireBytes                   int
}

type Ports struct {
	History      History
	Journal      Journal
	Committer    Committer
	Committee    Committee
	Signer       Signer
	Transactions Transactions
	Execution    Execution
	Codec        Codec
	Transport    Transport
	Observer     Observer
}

type SyncRequest struct {
	ChainID, Identity, Genesis string
	Height                     uint64
	Parent                     structure.Hash
}

type SyncResponse struct {
	ChainID, Identity, Genesis string
	Height                     uint64
	Proof                      consensus.HotStuff2CommitProof
	Packets                    []Packet
	WireBytes                  int
}

type syncWork struct {
	request  SyncRequest
	response SyncResponse
}
