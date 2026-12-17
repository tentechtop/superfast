package consensusapp

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sort"
	"superfast-node/consensus"
	"superfast-node/internal/outbound"
	"superfast-node/internal/replayqueue"
	"superfast-node/structure"
	"sync"
	"sync/atomic"
	"time"
)

var ErrMissingParent = errors.New("hotstuff2: missing native parent")

type scheduleKey struct {
	View, EpochID, StartView, AnchorHeight uint64
	CommitteeRoot, AnchorHash              structure.Hash
}

type Service struct {
	config             Config
	ports              Ports
	gate               sync.RWMutex
	mu                 sync.Mutex
	schedule           consensus.LeaderSchedule
	engine             *consensus.HotStuff2Engine
	epoch              Epoch
	history            map[structure.Hash]consensus.EpochSnapshot
	candidates         map[structure.Hash]Candidate
	packets            map[structure.Hash]Packet
	pending            []Packet
	events             chan Packet
	syncWork           *replayqueue.Queue[syncWork]
	mode               atomic.Uint32
	view               atomic.Uint64
	produced           uint64
	failed             error
	firstSeen          map[structure.Hash]time.Time
	finalitySamples    atomic.Uint64
	finalityOverBudget atomic.Uint64
	lastFinalityMillis atomic.Int64
	maxFinalityMillis  atomic.Int64
	outbox             *outbound.Queue
	scheduleKey        scheduleKey
	scheduleReady      bool
}

func (driver *Service) installEpoch(now time.Time) error {
	head := driver.ports.History.Head()
	slots := driver.config.EpochSlots
	epochID := head.Height / slots
	if driver.engine != nil && epochID == driver.epoch.Snapshot.EpochID {
		return nil
	}
	anchorHeight := epochID * slots
	anchorHash := head.BlockHash
	anchorView := uint64(0)
	var anchorState consensus.ChainState
	var anchorProof *consensus.HotStuff2CommitProof
	var previousSnapshot consensus.EpochSnapshot
	if anchorHeight == 0 {
		state, genesisHead, err := driver.ports.History.Genesis()
		if err != nil {
			return err
		}
		anchorState = state
		anchorHash = genesisHead.BlockHash
	} else {
		candidate, hash, found, err := driver.ports.History.AtHeight(anchorHeight)
		if err != nil || !found {
			return fmt.Errorf("hotstuff2: epoch anchor unavailable: %v", err)
		}
		anchorHash = hash
		anchorView = candidate.Proposal.Header.Slot
		anchorState = candidate.State
		finality, found, err := driver.ports.History.Finality(hash)
		if err != nil || !found {
			return fmt.Errorf("hotstuff2: epoch anchor lacks finality: %v", err)
		}
		anchorProof = &finality.Proof
		if err := consensus.VerifyHotStuff2CommitProof(driver.config.ChainID, finality.Snapshot, finality.Proof); err != nil {
			return err
		}
		driver.history[finality.Snapshot.SnapshotStateRoot] = finality.Snapshot
		previousSnapshot = finality.Snapshot
	}
	set, err := driver.ports.Committee.Derive(anchorState, epochID, previousSnapshot)
	if err != nil {
		return err
	}
	// Committee tenure is measured in finalized blocks. The finite slot span
	// remains the configured economic epoch duration; failed views do not mint
	// additional inflation or change the committee before the height boundary.
	snapshot, err := consensus.NewEpochSnapshot(epochID, anchorView+1, slots, anchorHash, set)
	if err != nil {
		return err
	}
	driver.epoch = Epoch{Snapshot: snapshot, AnchorHash: anchorHash, AnchorHeight: anchorHeight, StartView: anchorView + 1, AnchorProof: anchorProof}
	driver.history[snapshot.SnapshotStateRoot] = snapshot
	if err := driver.ports.Journal.SaveEpoch(driver.epoch); err != nil {
		return err
	}
	_, active := snapshot.ValidatorByID(driver.config.LocalID)
	engineConfig := consensus.HotStuff2Config{ChainID: driver.config.ChainID, GenesisHash: anchorHash, GenesisHeight: anchorHeight, StartView: anchorView + 1, Snapshot: snapshot, LocalID: driver.config.LocalID, Observer: !active || driver.config.Observer, NetworkDelayBound: driver.config.NetworkDelayBound, ViewTimeout: driver.config.ViewTimeout, Persist: driver.persist, VerifyBlock: driver.verifyMetadata}
	if driver.ports.Signer != nil {
		engineConfig.Sign = driver.ports.Signer.Sign
		engineConfig.SigningPublicKey = driver.ports.Signer.PublicKey()
	}
	engine, err := consensus.NewHotStuff2Engine(engineConfig, now)
	if err != nil {
		return err
	}
	driver.engine = engine
	// Recover choices before any signed output. Epoch roots separate old and new
	// committees; the finalized epoch anchor authenticates committee changes.
	saved, exists, err := driver.ports.Journal.LoadSafety()
	if err != nil {
		return err
	}
	if exists {
		matches := saved.Locked != nil && saved.Locked.CommitteeRoot == snapshot.SnapshotStateRoot
		if !matches && saved.LastPrepareView > 0 {
			if candidate, err := driver.loadCandidate(saved.LastPrepareHash); err == nil {
				matches = candidate.Proposal.Header.EpochSnapshotRoot == snapshot.SnapshotStateRoot
			}
		}
		if matches {
			if err := engine.Restore(saved, now); err != nil {
				return err
			}
		} else if head.Height > anchorHeight {
			return fmt.Errorf("hotstuff2: non-anchor ledger lacks matching durable safety state")
		}
	} else if head.Height > anchorHeight {
		return fmt.Errorf("hotstuff2: non-anchor ledger lacks durable safety state")
	}
	// An indirect commit can span several database transactions. If power was
	// lost between ancestors, finish the already certified prefix before voting.
	if head.Height > anchorHeight {
		finality, found, err := driver.ports.History.Finality(head.BlockHash)
		if err != nil || !found {
			return fmt.Errorf("hotstuff2: recovery finality unavailable: %v", err)
		}
		if _, err := engine.OnCommitProof(finality.Proof, now); err != nil {
			return err
		}
	}
	driver.view.Store(engine.State().View)
	driver.updateSchedule()
	if driver.ports.History.Head().Height/slots != epochID {
		return driver.installEpoch(now)
	}
	return nil
}

func (driver *Service) persist(next consensus.HotStuff2State) error {
	if driver.failed != nil {
		return driver.failed
	}
	if next.Committed != nil && driver.ports.History.Head().Height < next.Committed.Commit.Height {
		if err := driver.commitProof(*next.Committed, &next); err != nil {
			return driver.fail(err)
		}
	} else {
		if err := driver.ports.Journal.SaveSafety(next); err != nil {
			return driver.fail(err)
		}
	}
	driver.view.Store(next.View)
	return nil
}

func (driver *Service) verifyMetadata(block consensus.HotStuff2Block) error {
	candidate, err := driver.loadCandidate(block.Hash)
	if err != nil {
		return err
	}
	proposal := candidate.Proposal
	if proposal.Header.ConsensusProtocol != consensus.HotStuff2Protocol || proposal.Header.ChainID != driver.config.ChainID || proposal.Header.ParentHash != block.Parent || proposal.Header.Height != block.Height || proposal.Header.Slot != block.View || proposal.Header.LeaderID != block.Leader || proposal.Header.EpochSnapshotRoot != driver.epoch.Snapshot.SnapshotStateRoot {
		return fmt.Errorf("hotstuff2: native block metadata mismatch")
	}
	leader, exists := driver.epoch.Snapshot.ValidatorByID(block.Leader)
	if !exists {
		return fmt.Errorf("hotstuff2: unknown native proposer")
	}
	if err := proposal.VerifyLeaderSignature(leader.ConsensusPublicKey); err != nil {
		return err
	}
	hash, err := proposal.Hash()
	if err != nil || hash != block.Hash {
		return fmt.Errorf("hotstuff2: native block hash mismatch")
	}
	return nil
}

func (driver *Service) loadCandidate(hash structure.Hash) (Candidate, error) {
	if candidate, exists := driver.candidates[hash]; exists {
		return candidate, nil
	}
	candidate, found, err := driver.ports.History.Candidate(hash)
	if err != nil {
		return Candidate{}, err
	}
	if !found {
		return Candidate{}, ErrMissingParent
	}
	driver.candidates[hash] = candidate
	return candidate, nil
}

func (driver *Service) parent(hash structure.Hash) (consensus.ChainState, uint64, error) {
	if hash == driver.epoch.AnchorHash && driver.epoch.AnchorHeight == 0 {
		state, _, err := driver.ports.History.Genesis()
		return state, 0, err
	}
	candidate, err := driver.loadCandidate(hash)
	if err != nil {
		return consensus.ChainState{}, 0, err
	}
	return candidate.State, candidate.Proposal.Header.Slot, nil
}

func (driver *Service) parentTimestamp(hash structure.Hash) (int64, error) {
	if hash == driver.epoch.AnchorHash && driver.epoch.AnchorHeight == 0 {
		return driver.config.GenesisStartMillis, nil
	}
	candidate, err := driver.loadCandidate(hash)
	if err != nil {
		return 0, err
	}
	return candidate.Proposal.Header.TimestampUnixMilli, nil
}

func (driver *Service) commitProof(proof consensus.HotStuff2CommitProof, safety *consensus.HotStuff2State) error {
	head := driver.ports.History.Head()
	var branch []Candidate
	hash := proof.Commit.BlockHash
	for count := 0; hash != head.BlockHash; count++ {
		if count > 128 {
			return fmt.Errorf("hotstuff2: commit branch exceeds bounded ancestry")
		}
		candidate, err := driver.loadCandidate(hash)
		if err != nil {
			return err
		}
		if candidate.Proposal.Header.Height <= head.FinalizedHeight {
			return fmt.Errorf("hotstuff2: commit crosses finalized prefix")
		}
		branch = append(branch, candidate)
		hash = candidate.Proposal.Header.ParentHash
	}
	for index := len(branch) - 1; index >= 0; index-- {
		candidate := branch[index]
		descendants := make([]consensus.BlockProposal, 0, index)
		for child := index - 1; child >= 0; child-- {
			descendants = append(descendants, branch[child].Proposal)
		}
		finality := Finality{Proof: proof, Snapshot: driver.epoch.Snapshot, Descendants: descendants}
		if index == 0 {
			finality.SafetyState = safety
		}
		committed, err := driver.ports.Committer.Commit(candidate, finality)
		if err != nil {
			return err
		}
		driver.ports.Observer.Committed(committed, candidate)
		if seen, exists := driver.firstSeen[committed.BlockHash]; exists {
			elapsed := time.Since(seen)
			millis := elapsed.Milliseconds()
			driver.finalitySamples.Add(1)
			driver.lastFinalityMillis.Store(millis)
			if elapsed > time.Second {
				driver.finalityOverBudget.Add(1)
			}
			for maximum := driver.maxFinalityMillis.Load(); millis > maximum; maximum = driver.maxFinalityMillis.Load() {
				if driver.maxFinalityMillis.CompareAndSwap(maximum, millis) {
					break
				}
			}
			startPhase := "proposal_received"
			if candidate.Proposal.Header.LeaderID == driver.config.LocalID {
				startPhase = "block_build"
			}
			driver.log(context.Background(), slog.LevelInfo, "superfast HotStuff-2 finalized", slog.Uint64("height", committed.Height), slog.Uint64("view", committed.Slot), slog.String("latency_start_phase", startPhase), slog.Int64("local_finality_millis", millis), slog.Bool("within_1s", elapsed <= time.Second))
			delete(driver.firstSeen, committed.BlockHash)
		}
	}
	for hash, candidate := range driver.candidates {
		if candidate.Proposal.Header.Height+4 < driver.ports.History.Head().Height {
			delete(driver.candidates, hash)
			delete(driver.packets, hash)
			delete(driver.firstSeen, hash)
		}
	}
	return nil
}

func (driver *Service) updateSchedule() {
	view := driver.view.Load()
	key := scheduleKey{
		View: view, EpochID: driver.epoch.Snapshot.EpochID,
		CommitteeRoot: driver.epoch.Snapshot.SnapshotStateRoot,
		StartView:     driver.epoch.StartView, AnchorHash: driver.epoch.AnchorHash,
		AnchorHeight: driver.epoch.AnchorHeight,
	}
	// Only the driver actor writes this cache. A published schedule is immutable:
	// moving the view or installing an epoch builds and publishes new maps.
	if driver.scheduleReady && driver.scheduleKey == key {
		return
	}
	start := driver.epoch.StartView
	if view > 1024 && view-1024 > start {
		start = view - 1024
	}
	schedule := consensus.LeaderSchedule{EpochID: driver.epoch.Snapshot.EpochID, SlotToLeader: make(map[uint64]consensus.ValidatorID), LeaderToSlots: make(map[consensus.ValidatorID][]uint64), SeedHash: driver.epoch.Snapshot.RandomSeed}
	for slot := start; slot <= view || slot-view < 1024; slot++ {
		id := driver.engine.Leader(slot)
		schedule.SlotToLeader[slot] = id
		schedule.LeaderToSlots[id] = append(schedule.LeaderToSlots[id], slot)
		if slot == ^uint64(0) {
			break
		}
	}
	driver.schedule = schedule
	driver.ports.Observer.PublishSchedule(driver.epoch.Snapshot, schedule)
	driver.scheduleKey, driver.scheduleReady = key, true
}

func (driver *Service) Run(ctx context.Context) {
	driver.gate.Lock()
	if !driver.mode.CompareAndSwap(0, 1) {
		driver.gate.Unlock()
		return
	}
	driver.gate.Unlock()
	defer func() { driver.gate.Lock(); driver.mode.Store(2); driver.gate.Unlock() }()
	ticker := time.NewTicker(25 * time.Millisecond)
	defer ticker.Stop()
	defer driver.syncWork.Close()
	const maxConsensusBurst = 16
	consensusBurst := 0
	apply := func(work *replayqueue.Work[syncWork]) {
		work.Execute(ctx, func(taskCtx context.Context, value syncWork) error {
			return driver.applySync(taskCtx, value.request, value.response, time.Now())
		})
	}
	for {
		if ctx.Err() != nil {
			return
		}
		// Give replay a deterministic turn under continuous consensus traffic.
		// Keeping the received work locally avoids re-enqueue deadlocks and does
		// not let an always-nonempty event queue starve cold-node catch-up.
		if consensusBurst >= maxConsensusBurst {
			consensusBurst = 0
			select {
			case work := <-driver.syncWork.Ready():
				apply(work)
				continue
			default:
			}
		}
		select {
		case <-ctx.Done():
			return
		case packet := <-driver.events:
			consensusBurst++
			if err := driver.handle(ctx, packet, time.Now()); err != nil {
				driver.log(context.Background(), slog.LevelDebug, "HotStuff-2 packet deferred or rejected", slog.Any("error", err))
			}
		case work := <-driver.syncWork.Ready():
			apply(work)
			consensusBurst = 0
		case now := <-ticker.C:
			if err := driver.tick(ctx, now); err != nil {
				if stopping := ctx.Err(); stopping != nil && errors.Is(err, stopping) {
					return
				}
				driver.log(context.Background(), slog.LevelError, "HotStuff-2 tick failed", slog.Any("error", err))
			}
		}
	}
}

func (driver *Service) tick(ctx context.Context, now time.Time) error {
	driver.mu.Lock()
	defer driver.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	if driver.failed != nil {
		return driver.failed
	}
	actions, err := driver.engine.Tick(now)
	if err != nil {
		return err
	}
	if err := driver.dispatch(ctx, actions); err != nil {
		return err
	}
	driver.updateSchedule()
	if err := driver.installEpoch(now); err != nil {
		return driver.fail(err)
	}
	if err := driver.retryOutbound(ctx, now); err != nil {
		driver.log(context.Background(), slog.LevelDebug, "HotStuff-2 retry deferred", slog.Any("error", err))
	}
	state := driver.engine.State()
	if !driver.engine.CanPropose(now) || driver.produced == state.View {
		return nil
	}
	parentHash := driver.epoch.AnchorHash
	height := driver.epoch.AnchorHeight + 1
	previousQC := parentHash
	if state.Highest != nil {
		parentHash = state.Highest.BlockHash
		height = state.Highest.Height + 1
		previousQC = consensus.HotStuff2QCHash(*state.Highest)
	}
	// Finish the old committee's boundary block before starting a new epoch.
	if height > (driver.epoch.Snapshot.EpochID+1)*driver.config.EpochSlots {
		return nil
	}
	if packet, found, err := driver.ports.Journal.LoadProposal(state.View); err != nil {
		return err
	} else if found {
		driver.produced = state.View
		return driver.queueOutbound(ctx, nil, packet, now)
	}
	parentState, parentSlot, err := driver.parent(parentHash)
	if err != nil {
		return err
	}
	parentTimestamp, err := driver.parentTimestamp(parentHash)
	if err != nil {
		return err
	}
	timestamp := now.UnixMilli()
	if timestamp < parentTimestamp {
		timestamp = parentTimestamp
	}
	processed, err := driver.pendingBranchTransactions(parentHash)
	if err != nil {
		return err
	}
	var transactions []structure.Transaction
	if source, ok := driver.ports.Transactions.(ExcludingTransactions); ok {
		transactions = source.SelectExcluding(now.UnixMilli(), state.View, processed)
	} else {
		transactions = driver.ports.Transactions.Select(now.UnixMilli(), state.View)
	}
	processed, err = driver.processedForProposal(parentHash, transactions)
	if err != nil {
		return err
	}
	transactions, err = excludeProcessedTransactions(transactions, processed)
	if err != nil {
		return err
	}
	schedule := driver.schedule
	transactions = TransactionPrefix(transactions, structure.NewAdmissionProgramBudgetResolver(parentState.Accounts, transactions, structure.DefaultBuiltinProgramIDs))
	var rewards []consensus.HotStuff2CommitProof
	if state.Committed != nil {
		rewards = append(rewards, *state.Committed)
	} else if driver.epoch.AnchorProof != nil {
		rewards = append(rewards, *driver.epoch.AnchorProof)
	}
	snapshots := driver.snapshotList()
	buildStarted := time.Now()
	result, err := driver.ports.Execution.Build(ctx, BuildRequest{ProcessedTxIDs: processed, TimestampUnixMilli: timestamp, ParentTimestampUnixMilli: parentTimestamp, View: state.View, ParentSlot: parentSlot, Height: height, Snapshot: driver.epoch.Snapshot, Schedule: schedule, ParentHash: parentHash, PreviousQCHash: previousQC, ParentState: parentState, Transactions: transactions, Rewards: rewards, ProofSnapshots: snapshots})
	if err != nil {
		return err
	}
	hash, err := result.Proposal.Hash()
	if err != nil {
		return err
	}
	metadata := consensus.HotStuff2Block{Hash: hash, Parent: parentHash, Height: height, View: state.View, Leader: result.Proposal.Header.LeaderID}
	proposal := consensus.HotStuff2Proposal{Block: metadata, Justify: state.Highest, Committed: state.Committed}
	packet := Packet{Kind: "proposal", Native: &result.Proposal, Proposal: &proposal, AnchorProof: driver.epoch.AnchorProof}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := driver.saveCandidate(packet, result.State, result.TransactionOutcomes); err != nil {
		return err
	}
	if err := driver.ports.Journal.SaveProposal(state.View, packet); err != nil {
		return driver.fail(err)
	}
	if err := driver.engine.InstallBlock(metadata); err != nil {
		return err
	}
	driver.produced = state.View
	driver.firstSeen[hash] = buildStarted
	return driver.queueOutbound(ctx, nil, packet, now)
}

func TransactionPrefix(transactions []structure.Transaction, resolvers ...structure.ProgramBudgetResolver) []structure.Transaction {
	units := uint64(0)
	size := 0
	count := 0
	for _, transaction := range transactions {
		if count >= MaxTransactionsPerBlock {
			break
		}
		demand, _, err := structure.EstimateTransactionResourceDemandForAdmission(transaction, structure.DefaultBuiltinProgramIDs, firstResolver(resolvers))
		encoded, encodeErr := transaction.MarshalBinary()
		if err != nil || encodeErr != nil || units > consensus.MaxBlockComputeUnits || demand > consensus.MaxBlockComputeUnits-units || len(encoded) > MaxBlockBytes-size {
			break
		}
		units += demand
		size += len(encoded)
		count++
	}
	return transactions[:count]
}

func (driver *Service) snapshotList() []consensus.EpochSnapshot {
	result := make([]consensus.EpochSnapshot, 0, len(driver.history))
	for _, snapshot := range driver.history {
		result = append(result, snapshot)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].EpochID < result[j].EpochID })
	return result
}

func (driver *Service) saveCandidate(packet Packet, state consensus.ChainState, outcomes []structure.TransactionOutcome) error {
	hash, err := packet.Native.Hash()
	if err != nil {
		return err
	}
	candidate := Candidate{Proposal: *packet.Native, State: state, Outcomes: outcomes}
	if err := driver.ports.Journal.SaveCandidate(candidate, packet); err != nil {
		return err
	}
	driver.candidates[hash] = Candidate{Proposal: *packet.Native, State: state, Outcomes: outcomes}
	driver.packets[hash] = packet
	return nil
}

func (driver *Service) acceptNative(ctx context.Context, packet Packet, now time.Time) ([]consensus.HotStuff2Action, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	received := packet.ReceivedAt
	if received.IsZero() {
		received = time.Now()
	}
	if packet.Native == nil || packet.Proposal == nil {
		return nil, fmt.Errorf("hotstuff2: missing native proposal")
	}
	proposal := *packet.Native
	metadata := packet.Proposal.Block
	if proposal.Header.ConsensusProtocol != consensus.HotStuff2Protocol || proposal.Header.ChainID != driver.config.ChainID {
		return nil, fmt.Errorf("hotstuff2: wrong native protocol or chain")
	}
	if proposal.Header.EpochID != driver.epoch.Snapshot.EpochID {
		return nil, fmt.Errorf("hotstuff2: epoch handoff has not been authenticated")
	}
	hash, err := proposal.Hash()
	if err != nil || hash != metadata.Hash || metadata.View != proposal.Header.Slot || metadata.Height != proposal.Header.Height || metadata.Parent != proposal.Header.ParentHash || metadata.Leader != proposal.Header.LeaderID {
		return nil, fmt.Errorf("hotstuff2: native envelope binding mismatch")
	}
	expected := driver.epoch.AnchorHash
	if packet.Proposal.Justify != nil {
		expected = consensus.HotStuff2QCHash(*packet.Proposal.Justify)
	}
	if proposal.Header.PreviousQCHash != expected {
		return nil, fmt.Errorf("hotstuff2: wrong prepared parent certificate")
	}
	leader, exists := driver.epoch.Snapshot.ValidatorByID(metadata.Leader)
	if !exists || metadata.Leader != driver.engine.Leader(metadata.View) {
		return nil, fmt.Errorf("hotstuff2: unknown or incorrect native leader")
	}
	if err := proposal.VerifyLeaderSignature(leader.ConsensusPublicKey); err != nil {
		return nil, err
	}
	parentTimestamp, err := driver.parentTimestamp(metadata.Parent)
	if err != nil {
		return nil, err
	}
	if packet.Kind == "proposal" {
		if err := consensus.ValidateHotStuff2ProposalTime(proposal.Header.TimestampUnixMilli, parentTimestamp, driver.config.GenesisStartMillis, now, maxFutureTimestampDrift); err != nil {
			return nil, err
		}
	} else if err := consensus.ValidateHotStuff2Timestamp(proposal.Header.TimestampUnixMilli, parentTimestamp, driver.config.GenesisStartMillis); err != nil {
		return nil, err
	}
	// The next proposal is also a delivery path for finality. Authenticate and
	// apply that proof before checking transactions: their recent blockhash may
	// be the certified parent that this node has not committed yet.
	if committed := packet.Proposal.Committed; committed != nil {
		if err := driver.engine.VerifyCommitProof(*committed); err != nil {
			return nil, err
		}
		if committed.Commit.Height > driver.ports.History.Head().Height {
			if _, exists := driver.candidates[committed.Commit.BlockHash]; !exists {
				return nil, driver.deferPacket(ctx, packet, committed.Commit.BlockHash)
			}
			if _, err := driver.engine.OnCommitProof(*committed, now); err != nil {
				return nil, err
			}
		}
	}
	if packet.Kind == "proposal" {
		state := driver.engine.State()
		if metadata.View < state.View || state.StoppedView >= metadata.View {
			// Retries can arrive after a timeout or finality advancement. Any
			// carried proof was authenticated above; the stale body needs no work.
			return nil, nil
		}
		if err := driver.engine.ValidateProposal(*packet.Proposal); err != nil {
			return nil, err
		}
	}
	if _, exists := driver.candidates[hash]; !exists {
		parentState, parentSlot, err := driver.parent(metadata.Parent)
		if err != nil {
			return nil, err
		}
		if len(TransactionPrefix(proposal.Transactions, structure.NewAdmissionProgramBudgetResolver(parentState.Accounts, proposal.Transactions, structure.DefaultBuiltinProgramIDs))) != len(proposal.Transactions) {
			return nil, fmt.Errorf("hotstuff2: block exceeds bounded proposal resource budget")
		}
		processed, err := driver.processedForProposal(metadata.Parent, proposal.Transactions)
		if err != nil {
			return nil, err
		}
		if err = rejectProcessedTransactions(proposal.Transactions, processed); err != nil {
			return nil, err
		}
		schedule := driver.schedule
		if _, exists := schedule.SlotToLeader[metadata.View]; !exists {
			copied := make(map[uint64]consensus.ValidatorID, len(schedule.SlotToLeader)+1)
			for slot, id := range schedule.SlotToLeader {
				copied[slot] = id
			}
			copied[metadata.View] = driver.engine.Leader(metadata.View)
			schedule.SlotToLeader = copied
		}
		report, err := driver.ports.Execution.Verify(ctx, VerifyRequest{ProcessedTxIDs: processed, Proposal: proposal, ParentTimestampUnixMilli: parentTimestamp, ParentSlot: parentSlot, Snapshot: driver.epoch.Snapshot, Schedule: schedule, ParentHash: metadata.Parent, ParentState: parentState, Leader: leader, ProofSnapshots: driver.snapshotList()})
		if err != nil {
			return nil, err
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if err := driver.saveCandidate(packet, report.State, report.TransactionOutcomes); err != nil {
			return nil, err
		}
	}
	if _, exists := driver.firstSeen[hash]; !exists {
		driver.firstSeen[hash] = received
	}
	if err := driver.engine.InstallBlock(metadata); err != nil {
		return nil, err
	}
	if packet.Kind == "block" {
		return nil, nil
	}
	state := driver.engine.State()
	if metadata.View < state.View || state.StoppedView >= metadata.View {
		return nil, nil
	}
	return driver.engine.OnProposal(*packet.Proposal, now)
}

func (driver *Service) handle(ctx context.Context, packet Packet, now time.Time) error {
	driver.mu.Lock()
	defer driver.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	if driver.failed != nil {
		return driver.failed
	}
	if driver.farAheadObserverHint(packet) {
		// A non-voting observer reconstructs distant history through sequential
		// certified replay. Live hints must not create speculative ancestry
		// request/reply traffic competing with that replay. No remote hint is
		// accepted as state or finality here; validators retain their live path.
		return nil
	}
	if err := driver.requireRequestedBody(packet); err != nil {
		return err
	}
	if done, err := driver.applyAnchor(ctx, packet, now); done || err != nil {
		return err
	}
	if admitted, err := driver.admitCommittee(packet); !admitted || err != nil {
		return err
	}
	actions, err := driver.route(ctx, packet, now)
	if packet.Kind == "request" {
		return err
	}
	if errors.Is(err, ErrMissingParent) && packet.Native != nil {
		return driver.deferPacket(ctx, packet, packet.Native.Header.ParentHash)
	}
	if err != nil {
		return err
	}
	if err := driver.dispatch(ctx, actions); err != nil {
		return err
	}
	driver.updateSchedule()
	if err := driver.installEpoch(now); err != nil {
		return driver.fail(err)
	}
	return driver.replayWaitingBody(packet)
}

func (driver *Service) farAheadObserverHint(packet Packet) bool {
	if !driver.config.Observer || packet.Kind == "request" || packet.Kind == "block" {
		return false
	}
	var height uint64
	if packet.Native != nil {
		height = packet.Native.Header.Height
	}
	if packet.Proof != nil && packet.Proof.Commit.Height > height {
		height = packet.Proof.Commit.Height
	}
	if packet.Certificate != nil && packet.Certificate.Height > height {
		height = packet.Certificate.Height
	}
	if packet.AnchorProof != nil && packet.AnchorProof.Commit.Height > height {
		height = packet.AnchorProof.Commit.Height
	}
	head := driver.ports.History.Head().Height
	return height > head && height-head > MaxSyncBodies
}

func (driver *Service) requireRequestedBody(packet Packet) error {
	if packet.Kind == "block" {
		if packet.Native == nil {
			return fmt.Errorf("hotstuff2: missing requested block")
		}
		hash, err := packet.Native.Hash()
		if err != nil {
			return err
		}
		_, requested := driver.candidates[hash]
		for _, waiting := range driver.pending {
			if waiting.WaitingFor == hash {
				requested = true
				break
			}
		}
		if !requested {
			return fmt.Errorf("hotstuff2: unsolicited block payload")
		}
	}
	return nil
}

func (driver *Service) applyAnchor(ctx context.Context, packet Packet, now time.Time) (bool, error) {
	if packet.AnchorProof != nil && packet.AnchorProof.Commit.Height > driver.ports.History.Head().Height && packet.AnchorProof.Commit.CommitteeRoot != driver.epoch.Snapshot.SnapshotStateRoot {
		return true, driver.deferPacket(ctx, packet, packet.AnchorProof.Commit.BlockHash)
	}
	// A new epoch's first packet carries the previous committee's anchor proof.
	if packet.AnchorProof != nil && packet.AnchorProof.Commit.CommitteeRoot == driver.epoch.Snapshot.SnapshotStateRoot && packet.AnchorProof.Commit.Height > driver.ports.History.Head().Height {
		if _, exists := driver.candidates[packet.AnchorProof.Commit.BlockHash]; !exists {
			return true, driver.deferPacket(ctx, packet, packet.AnchorProof.Commit.BlockHash)
		}
		actions, err := driver.engine.OnCommitProof(*packet.AnchorProof, now)
		if err != nil {
			return false, err
		}
		if err := driver.dispatch(ctx, actions); err != nil {
			return false, err
		}
		if err := driver.installEpoch(now); err != nil {
			return false, driver.fail(err)
		}
	}
	return false, nil
}

func (driver *Service) admitCommittee(packet Packet) (bool, error) {
	var packetRoot structure.Hash
	if packet.Vote != nil {
		packetRoot = packet.Vote.Certificate.CommitteeRoot
	} else if packet.Certificate != nil {
		packetRoot = packet.Certificate.CommitteeRoot
	} else if packet.Proof != nil {
		packetRoot = packet.Proof.Commit.CommitteeRoot
	} else if packet.Native != nil {
		packetRoot = packet.Native.Header.EpochSnapshotRoot
	}
	if !packetRoot.IsZero() && packetRoot != driver.epoch.Snapshot.SnapshotStateRoot {
		if _, historical := driver.history[packetRoot]; historical {
			return false, nil
		}
		return false, fmt.Errorf("hotstuff2: message has unauthenticated committee")
	}
	if packet.Vote != nil && packet.Kind != "wish" && packet.Vote.Certificate.Height <= driver.ports.History.Head().Height {
		return false, nil
	}
	if packet.Kind == "prepare" && packet.Certificate != nil && packet.Certificate.Height <= driver.ports.History.Head().Height {
		return false, nil
	}
	if packet.Kind == "prepare" && packet.Certificate != nil {
		state := driver.engine.State()
		if packet.Certificate.View == state.View && state.StoppedView >= state.View {
			return false, nil
		}
	}
	return true, nil
}

func (driver *Service) route(ctx context.Context, packet Packet, now time.Time) ([]consensus.HotStuff2Action, error) {
	var actions []consensus.HotStuff2Action
	var err error
	switch packet.Kind {
	case "proposal", "block":
		actions, err = driver.acceptNative(ctx, packet, now)
	case "vote", "vote2", "wish":
		if packet.Vote == nil {
			return nil, fmt.Errorf("hotstuff2: missing vote")
		}
		if err := driver.engine.VerifyVote(*packet.Vote); err != nil {
			return nil, err
		}
		if packet.Kind != "wish" {
			hash := packet.Vote.Certificate.BlockHash
			if _, exists := driver.candidates[hash]; !exists {
				return nil, driver.deferPacket(ctx, packet, hash)
			}
		}
		actions, err = driver.engine.OnVote(*packet.Vote, packet.Certificate, now)
	case "prepare":
		if packet.Certificate == nil {
			return nil, fmt.Errorf("hotstuff2: missing prepare QC")
		}
		if packet.Certificate.Phase != consensus.HotStuff2Prepare {
			return nil, fmt.Errorf("hotstuff2: invalid prepare phase")
		}
		if err := driver.engine.VerifyQC(*packet.Certificate); err != nil {
			return nil, err
		}
		if _, exists := driver.candidates[packet.Certificate.BlockHash]; !exists {
			return nil, driver.deferPacket(ctx, packet, packet.Certificate.BlockHash)
		}
		actions, err = driver.engine.OnPrepare(*packet.Certificate, now)
	case "commit-proof":
		if packet.Proof == nil {
			return nil, fmt.Errorf("hotstuff2: missing commit proof")
		}
		if err := driver.engine.VerifyCommitProof(*packet.Proof); err != nil {
			return nil, err
		}
		if _, exists := driver.candidates[packet.Proof.Commit.BlockHash]; !exists {
			return nil, driver.deferPacket(ctx, packet, packet.Proof.Commit.BlockHash)
		}
		actions, err = driver.engine.OnCommitProof(*packet.Proof, now)
	case "new-view":
		if packet.Certificate == nil {
			return nil, fmt.Errorf("hotstuff2: missing new-view QC")
		}
		if packet.Certificate.Phase != consensus.HotStuff2Prepare {
			return nil, fmt.Errorf("hotstuff2: invalid new-view phase")
		}
		if err := driver.engine.VerifyQC(*packet.Certificate); err != nil {
			return nil, err
		}
		if _, exists := driver.candidates[packet.Certificate.BlockHash]; !exists {
			return nil, driver.deferPacket(ctx, packet, packet.Certificate.BlockHash)
		}
		err = driver.engine.ObserveHighest(*packet.Certificate)
	case "timeout-certificate":
		if packet.Certificate == nil {
			return nil, fmt.Errorf("hotstuff2: missing timeout QC")
		}
		actions, err = driver.engine.OnTimeoutCertificate(*packet.Certificate, now)
	case "request":
		return nil, driver.replyBlock(ctx, packet)
	default:
		return nil, fmt.Errorf("hotstuff2: unknown message kind")
	}
	return actions, err
}

func (driver *Service) replayWaitingBody(packet Packet) error {
	if packet.Kind == "block" && len(driver.pending) > 0 {
		hash, err := packet.Native.Hash()
		if err != nil {
			return err
		}
		if _, installed := driver.candidates[hash]; installed {
			pending := driver.pending
			driver.pending = nil
			for _, saved := range pending {
				if saved.WaitingFor != hash {
					driver.pending = append(driver.pending, saved)
					continue
				}
				if err := driver.Enqueue(saved); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func (driver *Service) deferPacket(ctx context.Context, packet Packet, hash structure.Hash) error {
	packet.WaitingFor = hash
	encoded, err := driver.ports.Codec.Encode(packet)
	if err != nil {
		return err
	}
	duplicate := false
	for index, saved := range driver.pending {
		prior, err := driver.ports.Codec.Encode(saved)
		if err == nil && string(prior) == string(encoded) {
			duplicate = true
			driver.pending[index] = packet
			break
		}
	}
	if !duplicate {
		// A peer may advertise a not-yet-authenticated future committee while
		// an observer is catching up. Keep this work bounded, but do not let
		// unanswered requests permanently exclude all subsequent valid work.
		if len(driver.pending) >= 128 {
			copy(driver.pending, driver.pending[1:])
			driver.pending = driver.pending[:len(driver.pending)-1]
		}
		driver.pending = append(driver.pending, packet)
	}
	request := Packet{Kind: "request", Request: hash}
	if packet.From != "" {
		return driver.ports.Transport.SendPeer(ctx, packet.From, request)
	}
	return driver.broadcast(ctx, request)
}

func (driver *Service) replyBlock(ctx context.Context, packet Packet) error {
	response, exists := driver.packets[packet.Request]
	if !exists {
		var err error
		response, exists, err = driver.ports.Journal.LoadPacket(packet.Request)
		if err != nil || !exists {
			return err
		}
	}
	response.Kind = "block"
	if packet.From != "" {
		return driver.ports.Transport.SendPeer(ctx, packet.From, response)
	}
	return driver.broadcast(ctx, response)
}

func (driver *Service) dispatch(ctx context.Context, actions []consensus.HotStuff2Action) error {
	var failures []error
	for _, action := range actions {
		if action.Kind == "finalize" {
			continue
		}
		packet := Packet{Kind: action.Kind, Vote: action.Vote, Certificate: action.Certificate, Proof: action.Proof, AnchorProof: driver.epoch.AnchorProof}
		if err := driver.queueOutbound(ctx, action.Targets, packet, time.Now()); err != nil {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}

func (driver *Service) retryOutbound(ctx context.Context, now time.Time) error {
	view := driver.view.Load()
	head := driver.ports.History.Head()
	driver.outbox.RemoveIf(func(saved outbound.Message) bool {
		packet, err := driver.ports.Codec.Decode(saved.Payload)
		if err != nil {
			return true
		}
		root := driver.epoch.Snapshot.SnapshotStateRoot
		if packet.Kind == "proposal" {
			return packet.Proposal == nil || packet.Proposal.Block.View != view || packet.Native == nil || packet.Native.Header.EpochSnapshotRoot != root
		}
		stale := packet.Vote != nil && (packet.Vote.Certificate.CommitteeRoot != root || packet.Vote.Certificate.Phase != consensus.HotStuff2Wish && packet.Vote.Certificate.Height <= head.Height)
		stale = stale || packet.Certificate != nil && (packet.Certificate.CommitteeRoot != root || packet.Certificate.Phase == consensus.HotStuff2Prepare && packet.Certificate.Height <= head.Height)
		stale = stale || packet.Proof != nil && packet.Proof.Commit.CommitteeRoot != root
		return stale
	})
	// Bound the whole retry turn as well as each transport attempt. This is a
	// local I/O budget; consensus view/timeout rules remain unchanged.
	retryCtx, cancel := context.WithTimeout(ctx, outboundBudget(int(driver.config.NetworkDelayBound/time.Millisecond)))
	defer cancel()
	return driver.outbox.Retry(retryCtx, now, 4, driver.sendOutbound)
}

func (driver *Service) broadcast(ctx context.Context, packet Packet) error {
	ids := make([]consensus.ValidatorID, 0, len(driver.epoch.Snapshot.Validators))
	for _, validator := range driver.epoch.Snapshot.Validators {
		ids = append(ids, validator.ValidatorID)
	}
	return driver.ports.Transport.Send(ctx, driver.epoch.Snapshot, ids, packet)
}
func (driver *Service) Enqueue(packet Packet) error {
	if driver.mode.Load() == 2 {
		return ErrClosed
	}
	if packet.ReceivedAt.IsZero() {
		packet.ReceivedAt = time.Now()
	}
	select {
	case driver.events <- packet:
		return nil
	default:
		return fmt.Errorf("hotstuff2: event queue is full")
	}
}

func firstResolver(resolvers []structure.ProgramBudgetResolver) structure.ProgramBudgetResolver {
	if len(resolvers) > 0 {
		return resolvers[0]
	}
	return nil
}

func (driver *Service) fail(err error) error {
	if driver.failed == nil {
		driver.failed = err
		driver.ports.Observer.Failed(err)
	}
	return driver.failed
}
func (driver *Service) log(ctx context.Context, level slog.Level, message string, attrs ...slog.Attr) {
	driver.ports.Observer.Log(ctx, level, message, attrs...)
}
