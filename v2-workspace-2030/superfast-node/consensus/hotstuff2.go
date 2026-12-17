package consensus

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"sort"
	"time"

	"github.com/cloudflare/circl/sign/bls"
	"superfast-node/structure"
	"superfast-node/utils"
)

const (
	HotStuff2Protocol                = "hotstuff2_v1"
	hotStuff2VerifiedQCCacheCapacity = 256
)

// VerifyHotStuff2CommitProof verifies against a node-authenticated committee,
// without access to any signing key or a mutable consensus engine.
func VerifyHotStuff2CommitProof(chainID string, snapshot EpochSnapshot, proof HotStuff2CommitProof) error {
	engine, err := newHotStuff2ProofEngine(chainID, snapshot)
	if err != nil {
		return err
	}
	return engine.VerifyCommitProof(proof)
}

func newHotStuff2ProofEngine(chainID string, snapshot EpochSnapshot) (*HotStuff2Engine, error) {
	if chainID == "" {
		return nil, fmt.Errorf("hotstuff2: empty verification chain")
	}
	if err := snapshot.Validate(); err != nil {
		return nil, err
	}
	engine := &HotStuff2Engine{config: HotStuff2Config{ChainID: chainID, Snapshot: snapshot}, validators: make(map[ValidatorID]ValidatorState)}
	for _, validator := range snapshot.Validators {
		if err := utils.ValidateBLSConsensusPublicKey(validator.BLSPublicKey); err != nil {
			return nil, err
		}
		if engine.total > ^uint64(0)-validator.StakeLamports {
			return nil, fmt.Errorf("hotstuff2: stake overflow")
		}
		engine.total += validator.StakeLamports
		engine.order = append(engine.order, validator.ValidatorID)
		engine.validators[validator.ValidatorID] = validator
	}
	sort.Slice(engine.order, func(i, j int) bool { return engine.order[i] < engine.order[j] })
	engine.threshold, _ = (Quorum{Numerator: 2, Denominator: 3, Strict: true}).RequiredStake(engine.total)
	return engine, nil
}

type HotStuff2Phase uint8

const (
	HotStuff2Prepare HotStuff2Phase = 1
	HotStuff2Commit  HotStuff2Phase = 2
	HotStuff2Wish    HotStuff2Phase = 3
)

// Certificates bind the protocol, chain, committee, view and prepared block.
// A phase-two certificate cannot be replayed as a phase-one QC. Equivalent
// prepare quorums for one block have the same PreparedHash, so a leader cannot
// split phase two by sending different valid signer subsets.
type HotStuff2QC struct {
	Phase         HotStuff2Phase
	View          uint64
	Height        uint64
	BlockHash     structure.Hash
	PreparedHash  structure.Hash
	CommitteeRoot structure.Hash
	Bitmap        []byte
	Signature     []byte
}

type HotStuff2Vote struct {
	Certificate HotStuff2QC
	VoterID     ValidatorID
	Signature   []byte
}

type HotStuff2CommitProof struct{ Prepare, Commit HotStuff2QC }

type HotStuff2Block struct {
	Hash   structure.Hash
	Parent structure.Hash
	Height uint64
	View   uint64
	Leader ValidatorID
}

type HotStuff2Proposal struct {
	Block     HotStuff2Block
	Justify   *HotStuff2QC
	Committed *HotStuff2CommitProof
}

type HotStuff2State struct {
	View                   uint64
	Locked                 *HotStuff2QC
	Highest                *HotStuff2QC
	Committed              *HotStuff2CommitProof
	LastPrepareView        uint64
	LastPrepareHash        structure.Hash
	LastCommitView         uint64
	LastCommitHash         structure.Hash
	LastCommitPreparedHash structure.Hash
	StoppedView            uint64
	Blocks                 []HotStuff2Block
}

type HotStuff2Action struct {
	// propose/prepare/commit-proof/timeout-certificate are broadcast. Votes and
	// wishes have explicit collectors, keeping healthy-path fanout linear.
	Kind        string
	Targets     []ValidatorID
	Vote        *HotStuff2Vote
	Certificate *HotStuff2QC
	Proof       *HotStuff2CommitProof
	Block       *HotStuff2Block
}

type HotStuff2Config struct {
	GenesisHeight uint64
	StartView     uint64
	Observer      bool
	ChainID       string
	GenesisHash   structure.Hash
	Snapshot      EpochSnapshot
	LocalID       ValidatorID
	PrivateKey    []byte
	// Sign and SigningPublicKey allow an application to keep its private key in
	// a signer adapter. Signing still occurs only after Persist succeeds.
	Sign              func([]byte) ([]byte, error)
	SigningPublicKey  []byte
	NetworkDelayBound time.Duration
	ViewTimeout       time.Duration
	// Persist must atomically and durably save safety state before a vote leaves
	// this process. Applications must persist block payloads before OnProposal.
	Persist     func(HotStuff2State) error
	VerifyBlock func(HotStuff2Block) error
}

// HotStuff2Engine is a serial event-driven implementation of the two-phase
// view protocol in Malkhi/Nayak (2023/397). It performs no networking or clock
// reads. The host supplies time, durable storage and verified block payloads.
type HotStuff2Engine struct {
	config          HotStuff2Config
	state           HotStuff2State
	order           []ValidatorID
	validators      map[ValidatorID]ValidatorState
	total           uint64
	threshold       uint64
	entered         time.Time
	fast            bool
	blocks          map[structure.Hash]HotStuff2Block
	votes           map[string]map[ValidatorID]HotStuff2Vote
	formed          map[string]bool
	prepared        map[structure.Hash]HotStuff2QC
	wishes          map[uint64]bool
	choices         map[hotStuff2ChoiceKey]structure.Hash
	verifiedQCs     map[hotStuff2VerifiedQCKey]struct{}
	verifiedQCOrder []hotStuff2VerifiedQCKey
	verifiedQCNext  int
}

type hotStuff2VerifiedQCKey struct {
	ChainID         string
	CommitteeRoot   structure.Hash
	CertificateHash structure.Hash
}

type hotStuff2ChoiceKey struct {
	View  uint64
	Phase HotStuff2Phase
	Voter ValidatorID
}

func NewHotStuff2Engine(config HotStuff2Config, now time.Time) (*HotStuff2Engine, error) {
	if config.ChainID == "" || config.GenesisHash.IsZero() || config.Persist == nil || config.VerifyBlock == nil || config.NetworkDelayBound <= 0 || config.ViewTimeout < 7*config.NetworkDelayBound {
		return nil, fmt.Errorf("hotstuff2: chain, genesis, durable callbacks and timeout >= 7 delta are required")
	}
	if err := config.Snapshot.Validate(); err != nil {
		return nil, err
	}
	engine := &HotStuff2Engine{config: config, validators: make(map[ValidatorID]ValidatorState), blocks: make(map[structure.Hash]HotStuff2Block), votes: make(map[string]map[ValidatorID]HotStuff2Vote), formed: make(map[string]bool), prepared: make(map[structure.Hash]HotStuff2QC), wishes: make(map[uint64]bool), entered: now, state: HotStuff2State{View: 1}}
	for _, validator := range config.Snapshot.Validators {
		if err := utils.ValidateBLSConsensusPublicKey(validator.BLSPublicKey); err != nil {
			return nil, err
		}
		if engine.total > ^uint64(0)-validator.StakeLamports {
			return nil, fmt.Errorf("hotstuff2: stake overflow")
		}
		engine.total += validator.StakeLamports
		engine.validators[validator.ValidatorID] = validator
		engine.order = append(engine.order, validator.ValidatorID)
	}
	sort.Slice(engine.order, func(i, j int) bool { return engine.order[i] < engine.order[j] })
	if len(engine.order) == 0 || len(engine.order) > 2048 {
		return nil, fmt.Errorf("hotstuff2: committee size must be 1..2048")
	}
	engine.threshold, _ = (Quorum{Numerator: 2, Denominator: 3, Strict: true}).RequiredStake(engine.total)
	local, exists := engine.validators[config.LocalID]
	if !exists && !config.Observer {
		return nil, fmt.Errorf("hotstuff2: local validator is outside committee")
	}
	if !config.Observer {
		if config.Sign != nil {
			if !bytes.Equal(config.SigningPublicKey, local.BLSPublicKey) {
				return nil, fmt.Errorf("hotstuff2: local BLS signer mismatch")
			}
		} else {
			key, err := BLSKeyPairFromPrivateKey(config.PrivateKey)
			if err != nil || !bytes.Equal(key.PublicKey, local.BLSPublicKey) {
				return nil, fmt.Errorf("hotstuff2: local BLS key mismatch")
			}
		}
	}
	engine.choices = make(map[hotStuff2ChoiceKey]structure.Hash)
	if config.StartView > 0 {
		engine.state.View = config.StartView
	}
	return engine, nil
}

func (engine *HotStuff2Engine) Leader(view uint64) ValidatorID {
	return engine.order[(view-1)%uint64(len(engine.order))]
}
func (engine *HotStuff2Engine) State() HotStuff2State { return cloneHotStuff2State(engine.state) }

func (engine *HotStuff2Engine) Restore(saved HotStuff2State, now time.Time) error {
	if saved.View == 0 || saved.LastPrepareView > saved.View || saved.LastCommitView > saved.View || saved.StoppedView > saved.View {
		return fmt.Errorf("hotstuff2: invalid persisted watermarks")
	}
	for _, qc := range []*HotStuff2QC{saved.Locked, saved.Highest} {
		if qc != nil {
			if qc.Phase != HotStuff2Prepare {
				return fmt.Errorf("hotstuff2: invalid lock phase")
			}
			if err := engine.VerifyQC(*qc); err != nil {
				return err
			}
		}
	}
	if saved.Committed != nil {
		if err := engine.VerifyCommitProof(*saved.Committed); err != nil {
			return err
		}
	}
	blocks := make(map[structure.Hash]HotStuff2Block)
	for _, block := range saved.Blocks {
		if err := engine.config.VerifyBlock(block); err != nil {
			return err
		}
		if _, exists := blocks[block.Hash]; exists {
			return fmt.Errorf("hotstuff2: duplicate persisted block")
		}
		blocks[block.Hash] = block
	}
	for _, qc := range []*HotStuff2QC{saved.Locked, saved.Highest} {
		if qc != nil {
			block, exists := blocks[qc.BlockHash]
			if !exists || block.Height != qc.Height || block.View != qc.View {
				return fmt.Errorf("hotstuff2: persisted lock has no matching payload")
			}
		}
	}
	if saved.LastPrepareView > 0 {
		block, exists := blocks[saved.LastPrepareHash]
		if !exists || block.View != saved.LastPrepareView {
			return fmt.Errorf("hotstuff2: persisted prepare choice has no matching payload")
		}
	}
	if saved.LastCommitView > 0 {
		block, exists := blocks[saved.LastCommitHash]
		if !exists || block.View != saved.LastCommitView || saved.LastCommitPreparedHash.IsZero() || saved.Locked == nil || saved.Locked.View < saved.LastCommitView {
			return fmt.Errorf("hotstuff2: persisted commit choice lacks payload or lock")
		}
	}
	engine.state = cloneHotStuff2State(saved)
	engine.blocks = blocks
	engine.entered = now
	engine.fast = false
	return nil
}

func (engine *HotStuff2Engine) CanPropose(now time.Time) bool {
	return !engine.config.Observer && engine.Leader(engine.state.View) == engine.config.LocalID && engine.state.StoppedView < engine.state.View && (engine.fast || !now.Before(engine.entered.Add(3*engine.config.NetworkDelayBound)))
}

// ValidateProposal checks consensus admission without executing a block,
// changing safety state, or signing. The host first installs any missing
// certified parent and applies a carried commit proof to enter a future view.
func (engine *HotStuff2Engine) ValidateProposal(proposal HotStuff2Proposal) error {
	block := proposal.Block
	if block.View != engine.state.View || block.Leader != engine.Leader(block.View) || block.Height == 0 || block.Hash.IsZero() || engine.state.StoppedView >= block.View {
		return fmt.Errorf("hotstuff2: invalid proposal view or leader")
	}
	if proposal.Justify == nil {
		if block.Height != engine.config.GenesisHeight+1 || block.Parent != engine.config.GenesisHash || engine.state.Locked != nil {
			return fmt.Errorf("hotstuff2: proposal lacks justification")
		}
	} else {
		qc := *proposal.Justify
		if qc.Phase != HotStuff2Prepare || qc.View >= block.View || qc.BlockHash != block.Parent || qc.Height+1 != block.Height {
			return fmt.Errorf("hotstuff2: proposal justification mismatch")
		}
		if err := engine.VerifyQC(qc); err != nil {
			return err
		}
		if engine.state.Locked != nil && (qc.View < engine.state.Locked.View || qc.View == engine.state.Locked.View && qc.BlockHash != engine.state.Locked.BlockHash) {
			return fmt.Errorf("hotstuff2: proposal is below the durable lock")
		}
		if parent, exists := engine.blocks[block.Parent]; !exists || parent.Height != qc.Height {
			return fmt.Errorf("hotstuff2: missing certified parent payload")
		}
	}
	if engine.state.LastPrepareView >= block.View && (engine.state.LastPrepareView != block.View || engine.state.LastPrepareHash != block.Hash) {
		return fmt.Errorf("hotstuff2: already voted for another proposal")
	}
	if proposal.Committed != nil {
		if err := engine.VerifyCommitProof(*proposal.Committed); err != nil {
			return err
		}
		if !engine.extends(block.Parent, proposal.Committed.Commit.BlockHash) {
			return fmt.Errorf("hotstuff2: proposal conflicts with commit proof")
		}
	}
	return nil
}

func (engine *HotStuff2Engine) OnProposal(proposal HotStuff2Proposal, now time.Time) ([]HotStuff2Action, error) {
	block := proposal.Block
	// A responsive leader may deliver the next proposal before the standalone
	// commit broadcast. Its double certificate is sufficient to enter the view.
	if block.View > engine.state.View && proposal.Committed != nil && proposal.Committed.Commit.View+1 == block.View {
		if _, err := engine.OnCommitProof(*proposal.Committed, now); err != nil {
			return nil, err
		}
	}
	if err := engine.ValidateProposal(proposal); err != nil {
		return nil, err
	}
	if err := engine.config.VerifyBlock(block); err != nil {
		return nil, err
	}
	if engine.state.LastPrepareView >= block.View {
		if engine.config.Observer {
			return nil, nil
		}
		vote, err := engine.signVote(HotStuff2QC{Phase: HotStuff2Prepare, View: block.View, Height: block.Height, BlockHash: block.Hash, CommitteeRoot: engine.config.Snapshot.SnapshotStateRoot})
		if err != nil {
			return nil, err
		}
		return []HotStuff2Action{{Kind: "vote", Targets: []ValidatorID{engine.Leader(block.View)}, Vote: &vote}}, nil
	}
	var actions []HotStuff2Action
	if proposal.Committed != nil {
		if engine.state.Committed == nil || proposal.Committed.Commit.Height > engine.state.Committed.Commit.Height {
			proof := cloneHotStuff2Proof(*proposal.Committed)
			actions = append(actions, HotStuff2Action{Kind: "finalize", Proof: &proof})
		}
	}
	next := engine.State()
	if !engine.config.Observer {
		next.LastPrepareView = block.View
		next.LastPrepareHash = block.Hash
	}
	if proposal.Justify != nil {
		copy := cloneHotStuff2QC(*proposal.Justify)
		next.Locked = &copy
		if next.Highest == nil || copy.View > next.Highest.View {
			next.Highest = &copy
		}
	}
	if proposal.Committed != nil && (next.Committed == nil || proposal.Committed.Commit.Height > next.Committed.Commit.Height) {
		proof := cloneHotStuff2Proof(*proposal.Committed)
		next.Committed = &proof
	}
	previous, existed := engine.blocks[block.Hash]
	engine.blocks[block.Hash] = block
	next.Blocks = engine.blockList()
	if err := engine.persist(next); err != nil {
		if existed {
			engine.blocks[block.Hash] = previous
		} else {
			delete(engine.blocks, block.Hash)
		}
		return nil, err
	}
	if engine.config.Observer {
		return actions, nil
	}
	qc := HotStuff2QC{Phase: HotStuff2Prepare, View: block.View, Height: block.Height, BlockHash: block.Hash, CommitteeRoot: engine.config.Snapshot.SnapshotStateRoot}
	vote, err := engine.signVote(qc)
	if err != nil {
		return nil, err
	}
	return append(actions, HotStuff2Action{Kind: "vote", Targets: []ValidatorID{engine.Leader(block.View)}, Vote: &vote}), nil
}

func (engine *HotStuff2Engine) OnPrepare(qc HotStuff2QC, now time.Time) ([]HotStuff2Action, error) {
	recovery := qc.View < engine.state.View
	if qc.Phase != HotStuff2Prepare || qc.View > engine.state.View || (!recovery && engine.state.StoppedView >= qc.View) || engine.state.LastCommitView > qc.View {
		return nil, fmt.Errorf("hotstuff2: invalid prepare phase or view")
	}
	if recovery && engine.state.LastCommitView != qc.View && engine.state.LastPrepareView > qc.View {
		return nil, fmt.Errorf("hotstuff2: cannot add an old vote2 after voting in a later view")
	}
	if engine.state.Locked != nil && (qc.View < engine.state.Locked.View || qc.View == engine.state.Locked.View && qc.BlockHash != engine.state.Locked.BlockHash) {
		return nil, fmt.Errorf("hotstuff2: prepare is below durable lock")
	}
	if err := engine.VerifyQC(qc); err != nil {
		return nil, err
	}
	block, exists := engine.blocks[qc.BlockHash]
	if !exists || block.Height != qc.Height || block.View != qc.View {
		return nil, fmt.Errorf("hotstuff2: prepare lacks verified block payload")
	}
	if engine.state.LastCommitView == qc.View {
		if engine.state.LastCommitHash != qc.BlockHash || engine.state.LastCommitPreparedHash != HotStuff2PreparedHash(qc) {
			return nil, fmt.Errorf("hotstuff2: already voted2 for another certificate")
		}
		if engine.config.Observer {
			return nil, nil
		}
		commit := HotStuff2QC{Phase: HotStuff2Commit, View: qc.View, Height: qc.Height, BlockHash: qc.BlockHash, PreparedHash: HotStuff2PreparedHash(qc), CommitteeRoot: qc.CommitteeRoot}
		vote, err := engine.signVote(commit)
		if err != nil {
			return nil, err
		}
		copy := cloneHotStuff2QC(qc)
		return []HotStuff2Action{{Kind: "vote2", Targets: engine.commitTargets(qc.View), Vote: &vote, Certificate: &copy}}, nil
	}
	next := engine.State()
	copy := cloneHotStuff2QC(qc)
	next.Locked = &copy
	next.Highest = &copy
	if !engine.config.Observer {
		next.LastCommitView = qc.View
		next.LastCommitHash = qc.BlockHash
		next.LastCommitPreparedHash = HotStuff2PreparedHash(qc)
	}
	if err := engine.persist(next); err != nil {
		return nil, err
	}
	hash := HotStuff2PreparedHash(qc)
	engine.prepared[hash] = cloneHotStuff2QC(qc)
	if engine.config.Observer {
		return nil, nil
	}
	commit := HotStuff2QC{Phase: HotStuff2Commit, View: qc.View, Height: qc.Height, BlockHash: qc.BlockHash, PreparedHash: hash, CommitteeRoot: qc.CommitteeRoot}
	vote, err := engine.signVote(commit)
	if err != nil {
		return nil, err
	}
	return []HotStuff2Action{{Kind: "vote2", Targets: engine.commitTargets(qc.View), Vote: &vote, Certificate: &copy}}, nil
}

func (engine *HotStuff2Engine) commitTargets(view uint64) []ValidatorID {
	if view < engine.state.View {
		// Recovery avoids dependence on a failed phase-two collector. Quorum
		// verification is identical; the all-to-all path is only used on timeout.
		return append([]ValidatorID(nil), engine.order...)
	}
	return []ValidatorID{engine.Leader(view + 1)}
}

func (engine *HotStuff2Engine) OnVote(vote HotStuff2Vote, prepared *HotStuff2QC, now time.Time) ([]HotStuff2Action, error) {
	qc := vote.Certificate
	collectorView := qc.View
	if qc.Phase == HotStuff2Commit {
		collectorView++
	}
	if qc.Phase == HotStuff2Wish {
		return engine.onWish(vote, now)
	}
	recovery := qc.Phase == HotStuff2Commit && qc.View < engine.state.View
	if qc.Phase != HotStuff2Prepare && qc.Phase != HotStuff2Commit || (!recovery && engine.Leader(collectorView) != engine.config.LocalID) {
		return nil, fmt.Errorf("hotstuff2: wrong vote collector")
	}
	lateCommit := qc.Phase == HotStuff2Commit && engine.state.Highest != nil && qc.Height == engine.state.Highest.Height && qc.View == engine.state.Highest.View
	if !lateCommit && (qc.View+1 < engine.state.View || qc.View > engine.state.View+1) {
		return nil, fmt.Errorf("hotstuff2: vote outside active views")
	}
	if _, exists := engine.blocks[qc.BlockHash]; !exists {
		return nil, fmt.Errorf("hotstuff2: collector needs verified block payload")
	}
	if qc.Phase == HotStuff2Commit {
		if prepared == nil || prepared.Phase != HotStuff2Prepare || HotStuff2PreparedHash(*prepared) != qc.PreparedHash || prepared.View != qc.View || prepared.Height != qc.Height || prepared.BlockHash != qc.BlockHash {
			return nil, fmt.Errorf("hotstuff2: vote2 lacks its exact prepare QC")
		}
		if err := engine.VerifyQC(*prepared); err != nil {
			return nil, err
		}
		engine.prepared[qc.PreparedHash] = cloneHotStuff2QC(*prepared)
	}
	certificate, formed, err := engine.collect(vote)
	if err != nil || !formed {
		return nil, err
	}
	if certificate.Phase == HotStuff2Prepare {
		return []HotStuff2Action{{Kind: "prepare", Certificate: &certificate}}, nil
	}
	proof := HotStuff2CommitProof{Prepare: engine.prepared[certificate.PreparedHash], Commit: certificate}
	actions, err := engine.OnCommitProof(proof, now)
	if err != nil {
		return nil, err
	}
	return append([]HotStuff2Action{{Kind: "commit-proof", Proof: &proof}}, actions...), nil
}

func (engine *HotStuff2Engine) OnCommitProof(proof HotStuff2CommitProof, now time.Time) ([]HotStuff2Action, error) {
	if err := engine.VerifyCommitProof(proof); err != nil {
		return nil, err
	}
	block, exists := engine.blocks[proof.Commit.BlockHash]
	if !exists || block.View != proof.Commit.View || block.Height != proof.Commit.Height {
		return nil, fmt.Errorf("hotstuff2: commit requires verified payload and ancestors")
	}
	if engine.state.Committed != nil {
		if proof.Commit.Height <= engine.state.Committed.Commit.Height {
			if !engine.extends(engine.state.Committed.Commit.BlockHash, proof.Commit.BlockHash) {
				return nil, fmt.Errorf("hotstuff2: conflicting finality proof")
			}
			return nil, nil
		}
		if !engine.extends(proof.Commit.BlockHash, engine.state.Committed.Commit.BlockHash) {
			return nil, fmt.Errorf("hotstuff2: finality does not extend committed prefix")
		}
	}
	next := engine.State()
	copy := cloneHotStuff2Proof(proof)
	next.Committed = &copy
	if next.Highest == nil || proof.Prepare.View > next.Highest.View {
		qc := cloneHotStuff2QC(proof.Prepare)
		next.Highest = &qc
	}
	if next.Locked == nil || proof.Prepare.View > next.Locked.View {
		qc := cloneHotStuff2QC(proof.Prepare)
		next.Locked = &qc
	}
	if proof.Commit.View >= next.View {
		next.View = proof.Commit.View + 1
	}
	if err := engine.persist(next); err != nil {
		return nil, err
	}
	engine.entered = now
	engine.fast = next.View == proof.Commit.View+1
	return []HotStuff2Action{{Kind: "finalize", Proof: &copy}}, nil
}

// Tick implements the paper's epoch-view pacemaker. Only epoch boundaries need
// timeout certificates; intermediate views use predetermined local timers.
// A whole committee rotation is used as one epoch, which also works with
// unequal stake: every epoch necessarily includes an honest leader.
func (engine *HotStuff2Engine) Tick(now time.Time) ([]HotStuff2Action, error) {
	if now.Before(engine.entered.Add(engine.config.ViewTimeout)) {
		return nil, nil
	}
	view := engine.state.View
	next := engine.State()
	next.StoppedView = view
	boundary := view%uint64(len(engine.order)) == 0
	if !boundary {
		next.View++
	}
	if err := engine.persist(next); err != nil {
		return nil, err
	}
	engine.entered = now
	engine.fast = false
	if !boundary {
		return engine.viewEntryActions(), nil
	}
	engine.wishes[view+1] = true
	if engine.config.Observer {
		return nil, nil
	}
	vote, err := engine.signVote(HotStuff2QC{Phase: HotStuff2Wish, View: view + 1, CommitteeRoot: engine.config.Snapshot.SnapshotStateRoot})
	if err != nil {
		return nil, err
	}
	return []HotStuff2Action{{Kind: "wish", Targets: append([]ValidatorID(nil), engine.order...), Vote: &vote}}, nil
}

func (engine *HotStuff2Engine) OnTimeoutCertificate(qc HotStuff2QC, now time.Time) ([]HotStuff2Action, error) {
	if qc.Phase != HotStuff2Wish || (qc.View-1)%uint64(len(engine.order)) != 0 {
		return nil, fmt.Errorf("hotstuff2: invalid timeout epoch")
	}
	if err := engine.VerifyQC(qc); err != nil {
		return nil, err
	}
	if qc.View <= engine.state.View {
		return nil, nil
	}
	next := engine.State()
	next.View = qc.View
	if err := engine.persist(next); err != nil {
		return nil, err
	}
	engine.entered = now
	engine.fast = false
	return engine.viewEntryActions(), nil
}

func (engine *HotStuff2Engine) viewEntryActions() []HotStuff2Action {
	if engine.state.Highest == nil {
		return nil
	}
	qc := cloneHotStuff2QC(*engine.state.Highest)
	return []HotStuff2Action{{Kind: "new-view", Targets: []ValidatorID{engine.Leader(engine.state.View)}, Certificate: &qc}, {Kind: "prepare", Certificate: &qc}}
}

// ObserveHighest is called on new-view delivery. The host must first install
// and validate the referenced block and ancestors using InstallBlock.
func (engine *HotStuff2Engine) ObserveHighest(qc HotStuff2QC) error {
	if qc.Phase != HotStuff2Prepare || qc.View > engine.state.View {
		return fmt.Errorf("hotstuff2: invalid new-view certificate")
	}
	if err := engine.VerifyQC(qc); err != nil {
		return err
	}
	block, exists := engine.blocks[qc.BlockHash]
	if !exists || block.View != qc.View || block.Height != qc.Height {
		return fmt.Errorf("hotstuff2: missing new-view payload")
	}
	if engine.state.Highest != nil && qc.View <= engine.state.Highest.View {
		return nil
	}
	next := engine.State()
	copy := cloneHotStuff2QC(qc)
	next.Highest = &copy
	return engine.persist(next)
}

func (engine *HotStuff2Engine) InstallBlock(block HotStuff2Block) error {
	if err := engine.config.VerifyBlock(block); err != nil {
		return err
	}
	if block.Height == engine.config.GenesisHeight+1 {
		if block.Parent != engine.config.GenesisHash {
			return fmt.Errorf("hotstuff2: incorrect genesis parent")
		}
	} else {
		parent, exists := engine.blocks[block.Parent]
		if !exists || parent.Height+1 != block.Height {
			return fmt.Errorf("hotstuff2: missing block ancestry")
		}
	}
	previous, existed := engine.blocks[block.Hash]
	engine.blocks[block.Hash] = block
	next := engine.State()
	next.Blocks = engine.blockList()
	if err := engine.persist(next); err != nil {
		if existed {
			engine.blocks[block.Hash] = previous
		} else {
			delete(engine.blocks, block.Hash)
		}
		return err
	}
	return nil
}

func (engine *HotStuff2Engine) VerifyCommitProof(proof HotStuff2CommitProof) error {
	if proof.Prepare.Phase != HotStuff2Prepare || proof.Commit.Phase != HotStuff2Commit || proof.Commit.PreparedHash != HotStuff2PreparedHash(proof.Prepare) || proof.Prepare.View != proof.Commit.View || proof.Prepare.Height != proof.Commit.Height || proof.Prepare.BlockHash != proof.Commit.BlockHash {
		return fmt.Errorf("hotstuff2: malformed double certificate")
	}
	if err := engine.VerifyQC(proof.Prepare); err != nil {
		return err
	}
	return engine.VerifyQC(proof.Commit)
}

func (engine *HotStuff2Engine) VerifyQC(qc HotStuff2QC) error {
	if err := engine.validateCertificateFields(qc); err != nil {
		return err
	}
	if len(qc.Bitmap) != (len(engine.order)+7)/8 || len(qc.Signature) == 0 {
		return fmt.Errorf("hotstuff2: malformed QC bitmap or signature")
	}
	if len(engine.order)%8 != 0 && qc.Bitmap[len(qc.Bitmap)-1]>>uint(len(engine.order)%8) != 0 {
		return fmt.Errorf("hotstuff2: QC has out-of-committee bitmap bits")
	}
	// A certificate is commonly checked by native admission, phase handling,
	// commit-proof validation and the next proposal. Only an exact successful
	// cryptographic verification is reusable; signer subsets and signatures are
	// part of this key, unlike the semantic prepare hash used by phase two.
	cacheKey := hotStuff2VerifiedQCKey{ChainID: engine.config.ChainID, CommitteeRoot: engine.config.Snapshot.SnapshotStateRoot, CertificateHash: HotStuff2QCHash(qc)}
	if _, verified := engine.verifiedQCs[cacheKey]; verified {
		return nil
	}
	var keys []*bls.PublicKey[bls.KeyG2SigG1]
	var messages [][]byte
	stake := uint64(0)
	for index, id := range engine.order {
		if qc.Bitmap[index/8]&(1<<uint(index%8)) == 0 {
			continue
		}
		validator := engine.validators[id]
		stake += validator.StakeLamports
		key := &bls.PublicKey[bls.KeyG2SigG1]{}
		if err := key.UnmarshalBinary(validator.BLSPublicKey); err != nil {
			return err
		}
		keys = append(keys, key)
		messages = append(messages, engine.voteBytes(qc, id))
	}
	if stake < engine.threshold || !bls.VerifyAggregate(keys, messages, qc.Signature) {
		return fmt.Errorf("hotstuff2: invalid or insufficient-stake QC")
	}
	engine.rememberVerifiedQC(cacheKey)
	return nil
}

func (engine *HotStuff2Engine) rememberVerifiedQC(key hotStuff2VerifiedQCKey) {
	if engine.verifiedQCs == nil {
		engine.verifiedQCs = make(map[hotStuff2VerifiedQCKey]struct{}, hotStuff2VerifiedQCCacheCapacity)
	}
	if _, exists := engine.verifiedQCs[key]; exists {
		return
	}
	if len(engine.verifiedQCOrder) < hotStuff2VerifiedQCCacheCapacity {
		engine.verifiedQCOrder = append(engine.verifiedQCOrder, key)
	} else {
		delete(engine.verifiedQCs, engine.verifiedQCOrder[engine.verifiedQCNext])
		engine.verifiedQCOrder[engine.verifiedQCNext] = key
		engine.verifiedQCNext = (engine.verifiedQCNext + 1) % hotStuff2VerifiedQCCacheCapacity
	}
	engine.verifiedQCs[key] = struct{}{}
}

func (engine *HotStuff2Engine) validateCertificateFields(qc HotStuff2QC) error {
	if qc.CommitteeRoot != engine.config.Snapshot.SnapshotStateRoot || qc.View == 0 || qc.View == ^uint64(0) {
		return fmt.Errorf("hotstuff2: wrong committee or invalid view")
	}
	if qc.Phase == HotStuff2Wish {
		if qc.Height != 0 || !qc.BlockHash.IsZero() || !qc.PreparedHash.IsZero() {
			return fmt.Errorf("hotstuff2: malformed wish")
		}
		return nil
	}
	if qc.Phase != HotStuff2Prepare && qc.Phase != HotStuff2Commit || qc.Height == 0 || qc.BlockHash.IsZero() || qc.Phase == HotStuff2Prepare && !qc.PreparedHash.IsZero() || qc.Phase == HotStuff2Commit && qc.PreparedHash.IsZero() {
		return fmt.Errorf("hotstuff2: malformed block vote")
	}
	return nil
}

func (engine *HotStuff2Engine) signVote(qc HotStuff2QC) (HotStuff2Vote, error) {
	if err := engine.validateCertificateFields(qc); err != nil {
		return HotStuff2Vote{}, err
	}
	if engine.config.Sign != nil {
		signature, err := engine.config.Sign(engine.voteBytes(qc, engine.config.LocalID))
		if err != nil {
			return HotStuff2Vote{}, err
		}
		vote := HotStuff2Vote{Certificate: qc, VoterID: engine.config.LocalID, Signature: signature}
		if err := engine.VerifyVote(vote); err != nil {
			return HotStuff2Vote{}, fmt.Errorf("hotstuff2: invalid signer output: %w", err)
		}
		return vote, nil
	}
	key := &bls.PrivateKey[bls.KeyG2SigG1]{}
	if err := key.UnmarshalBinary(engine.config.PrivateKey); err != nil {
		return HotStuff2Vote{}, err
	}
	return HotStuff2Vote{Certificate: qc, VoterID: engine.config.LocalID, Signature: bls.Sign(key, engine.voteBytes(qc, engine.config.LocalID))}, nil
}

// VerifyVote authenticates a single vote without requiring its block payload.
// Hosts use it before spending storage or ancestry-request capacity on a vote.
func (engine *HotStuff2Engine) VerifyVote(vote HotStuff2Vote) error {
	qc := vote.Certificate
	if len(qc.Bitmap) != 0 || len(qc.Signature) != 0 {
		return fmt.Errorf("hotstuff2: vote contains aggregate fields")
	}
	if err := engine.validateCertificateFields(qc); err != nil {
		return err
	}
	validator, exists := engine.validators[vote.VoterID]
	if !exists {
		return fmt.Errorf("hotstuff2: unknown voter")
	}
	public := &bls.PublicKey[bls.KeyG2SigG1]{}
	if err := public.UnmarshalBinary(validator.BLSPublicKey); err != nil || !bls.Verify(public, engine.voteBytes(qc, vote.VoterID), vote.Signature) {
		return fmt.Errorf("hotstuff2: invalid vote signature")
	}
	return nil
}

func (engine *HotStuff2Engine) collect(vote HotStuff2Vote) (HotStuff2QC, bool, error) {
	if err := engine.VerifyVote(vote); err != nil {
		return HotStuff2QC{}, false, err
	}
	qc := vote.Certificate
	choice := hotStuff2ChoiceKey{View: qc.View, Phase: qc.Phase, Voter: vote.VoterID}
	digest := HotStuff2QCHash(qc)
	if prior, exists := engine.choices[choice]; exists && prior != digest {
		return HotStuff2QC{}, false, fmt.Errorf("hotstuff2: equivocal vote")
	}
	engine.choices[choice] = digest
	key := string(engine.voteBytes(qc, ""))
	if engine.formed[key] {
		return HotStuff2QC{}, false, nil
	}
	if engine.votes[key] == nil {
		engine.votes[key] = make(map[ValidatorID]HotStuff2Vote)
	}
	engine.votes[key][vote.VoterID] = vote
	stake := uint64(0)
	signatures := make([]bls.Signature, 0, len(engine.order))
	qc.Bitmap = make([]byte, (len(engine.order)+7)/8)
	for index, id := range engine.order {
		if signed, exists := engine.votes[key][id]; exists {
			stake += engine.validators[id].StakeLamports
			signatures = append(signatures, signed.Signature)
			qc.Bitmap[index/8] |= 1 << uint(index%8)
		}
	}
	if stake < engine.threshold {
		return HotStuff2QC{}, false, nil
	}
	signature, err := bls.Aggregate(bls.G2{}, signatures)
	if err != nil {
		return HotStuff2QC{}, false, err
	}
	qc.Signature = signature
	if err := engine.VerifyQC(qc); err != nil {
		return HotStuff2QC{}, false, err
	}
	engine.formed[key] = true
	return qc, true, nil
}

func (engine *HotStuff2Engine) onWish(vote HotStuff2Vote, now time.Time) ([]HotStuff2Action, error) {
	if vote.Certificate.View > 0 && vote.Certificate.View <= engine.state.View {
		return nil, nil
	}
	if (vote.Certificate.View-1)%uint64(len(engine.order)) != 0 || vote.Certificate.View <= engine.state.View || vote.Certificate.View > engine.state.View+2*uint64(len(engine.order)) {
		return nil, fmt.Errorf("hotstuff2: wish is outside a future epoch boundary")
	}
	qc, formed, err := engine.collect(vote)
	if err != nil || !formed {
		return nil, err
	}
	actions, err := engine.OnTimeoutCertificate(qc, now)
	if err != nil {
		return nil, err
	}
	return append([]HotStuff2Action{{Kind: "timeout-certificate", Certificate: &qc}}, actions...), nil
}

func (engine *HotStuff2Engine) voteBytes(qc HotStuff2QC, id ValidatorID) []byte {
	data := append([]byte(HotStuff2Protocol+"\x00"), []byte(engine.config.ChainID)...)
	data = append(data, 0, byte(qc.Phase))
	data = binary.LittleEndian.AppendUint64(data, qc.View)
	data = binary.LittleEndian.AppendUint64(data, qc.Height)
	data = append(data, qc.BlockHash[:]...)
	data = append(data, qc.PreparedHash[:]...)
	data = append(data, qc.CommitteeRoot[:]...)
	return append(data, []byte(id)...)
}

func HotStuff2QCHash(qc HotStuff2QC) structure.Hash {
	data := []byte{byte(qc.Phase)}
	data = binary.LittleEndian.AppendUint64(data, qc.View)
	data = binary.LittleEndian.AppendUint64(data, qc.Height)
	data = append(data, qc.BlockHash[:]...)
	data = append(data, qc.PreparedHash[:]...)
	data = append(data, qc.CommitteeRoot[:]...)
	data = binary.LittleEndian.AppendUint32(data, uint32(len(qc.Bitmap)))
	data = append(data, qc.Bitmap...)
	data = append(data, qc.Signature...)
	return structure.Hash(sha256.Sum256(data))
}

func HotStuff2PreparedHash(qc HotStuff2QC) structure.Hash {
	qc.Bitmap = nil
	qc.Signature = nil
	return HotStuff2QCHash(qc)
}

func (engine *HotStuff2Engine) extends(child, parent structure.Hash) bool {
	for steps := 0; steps <= len(engine.blocks); steps++ {
		if child == parent {
			return true
		}
		block, exists := engine.blocks[child]
		if !exists {
			return false
		}
		child = block.Parent
	}
	return false
}

func (engine *HotStuff2Engine) blockList() []HotStuff2Block {
	blocks := make([]HotStuff2Block, 0, len(engine.blocks))
	for _, block := range engine.blocks {
		blocks = append(blocks, block)
	}
	sort.Slice(blocks, func(i, j int) bool {
		if blocks[i].Height != blocks[j].Height {
			return blocks[i].Height < blocks[j].Height
		}
		return bytes.Compare(blocks[i].Hash[:], blocks[j].Hash[:]) < 0
	})
	return blocks
}

func (engine *HotStuff2Engine) persist(next HotStuff2State) error {
	if err := engine.config.Persist(cloneHotStuff2State(next)); err != nil {
		return fmt.Errorf("hotstuff2: persist safety state: %w", err)
	}
	engine.state = cloneHotStuff2State(next)
	return nil
}
func cloneHotStuff2QC(qc HotStuff2QC) HotStuff2QC {
	qc.Bitmap = append([]byte(nil), qc.Bitmap...)
	qc.Signature = append([]byte(nil), qc.Signature...)
	return qc
}
func cloneHotStuff2Proof(proof HotStuff2CommitProof) HotStuff2CommitProof {
	proof.Prepare = cloneHotStuff2QC(proof.Prepare)
	proof.Commit = cloneHotStuff2QC(proof.Commit)
	return proof
}
func cloneHotStuff2State(state HotStuff2State) HotStuff2State {
	if state.Locked != nil {
		qc := cloneHotStuff2QC(*state.Locked)
		state.Locked = &qc
	}
	if state.Highest != nil {
		qc := cloneHotStuff2QC(*state.Highest)
		state.Highest = &qc
	}
	if state.Committed != nil {
		proof := cloneHotStuff2Proof(*state.Committed)
		state.Committed = &proof
	}
	state.Blocks = append([]HotStuff2Block(nil), state.Blocks...)
	return state
}
