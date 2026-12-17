package posnode

import (
	"reflect"
	"testing"

	"superfast-node/consensus"
	"superfast-node/programs/stake"
)

func TestSyncPeerIDsSnapshotIncludesBootstrapKnownAndValidators(t *testing.T) {
	node := &posNode{
		config: nodeConfig{
			BootstrapPeers: []peerConfig{
				{PeerID: "boot-peer"},
				{PeerID: "local-peer"},
				{},
			},
		},
		peerKeyPair:  rawKeyPair{peerID: "local-peer"},
		knownPeerIDs: []string{"known-peer", "boot-peer", "local-peer"},
	}

	node.committee.Publish(consensus.EpochSnapshot{Validators: []consensus.ValidatorState{{P2PPeerID: "validator-peer"}, {P2PPeerID: "local-peer"}, {P2PPeerID: "known-peer"}}}, consensus.LeaderSchedule{})

	got := node.syncPeerIDsSnapshot()
	want := []string{"boot-peer", "known-peer", "validator-peer"}
	assertStringSlicesEqual(t, got, want)
}

func assertStringSlicesEqual(t *testing.T, got []string, want []string) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("slice length = %d, want %d, got=%v", len(got), len(want), got)
	}
	for index := range want {
		if got[index] != want[index] {
			t.Fatalf("slice[%d] = %q, want %q, got=%v", index, got[index], want[index], got)
		}
	}
}

func TestLocalValidatorEffectiveStakeRejectsCurrentEpochJail(t *testing.T) {
	node := newConsensusStatusTestNode(t)
	stakeValue, active, err := node.localValidatorEffectiveStake(0)
	if err != nil {
		t.Fatalf("localValidatorEffectiveStake() error = %v", err)
	}
	if !active || stakeValue == 0 {
		t.Fatalf("active=%v stake=%d, want active stake", active, stakeValue)
	}

	jailLocalValidatorForTest(t, node, 1)
	stakeValue, active, err = node.localValidatorEffectiveStake(0)
	if err != nil {
		t.Fatalf("localValidatorEffectiveStake(jailed) error = %v", err)
	}
	if active || stakeValue != 0 {
		t.Fatalf("jailed active=%v stake=%d, want inactive", active, stakeValue)
	}

	stakeValue, active, err = node.localValidatorEffectiveStake(1)
	if err != nil {
		t.Fatalf("localValidatorEffectiveStake(expired jail) error = %v", err)
	}
	if active || stakeValue != 0 {
		t.Fatalf("expired but unmatured jail active=%v stake=%d, want inactive", active, stakeValue)
	}
}

func TestLocalValidatorSnapshotStakeIgnoresSpeculativeCurrentState(t *testing.T) {
	node := newConsensusStatusTestNode(t)
	snapshot := node.committee.Load().Epoch
	snapshotStake, snapshotActive := node.localValidatorEffectiveStakeFromSnapshot(snapshot)
	if !snapshotActive || snapshotStake == 0 {
		t.Fatalf("snapshot active=%v stake=%d, want active stake", snapshotActive, snapshotStake)
	}

	jailLocalValidatorForTest(t, node, 1)
	currentStake, currentActive, err := node.localValidatorEffectiveStake(0)
	if err != nil {
		t.Fatalf("localValidatorEffectiveStake() error = %v", err)
	}
	if currentActive || currentStake != 0 {
		t.Fatalf("current active=%v stake=%d, want inactive current state", currentActive, currentStake)
	}

	nextStake, nextActive := node.localValidatorEffectiveStakeFromSnapshot(snapshot)
	if !nextActive || nextStake != snapshotStake {
		t.Fatalf("snapshot after jail active=%v stake=%d, want active stake %d", nextActive, nextStake, snapshotStake)
	}
}

func jailLocalValidatorForTest(t *testing.T, node *posNode, jailUntilEpoch uint64) {
	t.Helper()
	validatorID := consensus.NewValidatorID(node.consensusKeyPair.PublicKey)
	state := node.ledger.State()
	for index := range state.Accounts {
		stakeState, err := stake.UnmarshalValidatorStateBinary(state.Accounts[index].Account.Data)
		if err != nil {
			continue
		}
		if consensus.NewValidatorID(stakeState.ConsensusPublicKey) != validatorID {
			continue
		}
		stakeState.Status = stake.ValidatorStatusJailed
		stakeState.JailUntilEpoch = jailUntilEpoch
		stakeState.UnlockEpoch = jailUntilEpoch
		data, err := stakeState.MarshalBinary()
		if err != nil {
			t.Fatalf("MarshalBinary() error = %v", err)
		}
		state.Accounts[index].Account.Data = data
		commitConsensusStatusState(t, node.ledger, state)
		return
	}
	t.Fatalf("local validator %s not found", validatorID)
}

func TestValidatePeerStatusChainIdentityAcceptsMatchingPeer(t *testing.T) {
	config, err := normalizeNodeConfig(minimalNodeConfigForValidation())
	if err != nil {
		t.Fatalf("normalizeNodeConfig() error = %v", err)
	}
	status := statusResponseEnvelope{
		ChainID:           config.ChainID,
		ChainIdentityHash: config.ChainIdentityHash,
		GenesisHash:       config.GenesisHash,
	}
	if err := validatePeerStatusChainIdentity(config, "peer-a", status); err != nil {
		t.Fatalf("validatePeerStatusChainIdentity() error = %v", err)
	}
}

func TestValidatePeerStatusChainIdentityRejectsMismatch(t *testing.T) {
	config, err := normalizeNodeConfig(minimalNodeConfigForValidation())
	if err != nil {
		t.Fatalf("normalizeNodeConfig() error = %v", err)
	}
	status := statusResponseEnvelope{
		ChainID:           config.ChainID,
		ChainIdentityHash: testHashFromText(t, "other-chain").String(),
		GenesisHash:       config.GenesisHash,
	}
	if err := validatePeerStatusChainIdentity(config, "peer-b", status); err == nil {
		t.Fatal("validatePeerStatusChainIdentity() error = nil, want chain identity mismatch")
	}
}

// Read-only query paths must not install speculative epochs or rewrite the native committee.
func TestReadOnlyRoutingDoesNotAdvanceGlobalEpoch(t *testing.T) {
	node := newConsensusStatusTestNode(t)
	before := node.committee.Load()
	headBefore := node.ledger.Head()
	node.mutex.Lock()
	_ = node.transactionFastPathForSlotLocked(before.Epoch.EndSlot+1, true)
	_ = node.turbinePositionForSlotLocked(before.Epoch.EndSlot + 1)
	_, err := node.epochContextForSlotLocked(before.Epoch.StartSlot)
	node.mutex.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	if after := node.committee.Load(); !reflect.DeepEqual(after, before) {
		t.Fatal("read-only routing changed published committee")
	}
	if node.ledger.Head() != headBefore {
		t.Fatal("read-only routing changed committed or finalized head")
	}
}
