package posnode

import (
	"fmt"
	"io"
	"log/slog"
	"superfast-node/consensus"
	"superfast-node/database"
	"superfast-node/p2p"
	"superfast-node/structure"
	"superfast-node/utils"
	"testing"
)

// Historical wire fixtures do not provide a production signing or consensus entry point.
func testHashFromText(t testing.TB, text string) structure.Hash {
	t.Helper()
	hash, err := structure.NewHash(utils.SHA256([]byte(text)))
	if err != nil {
		t.Fatalf("NewHash() error = %v", err)
	}
	return hash
}

func newEpochTransitionTestFixture(
	t testing.TB,
	db database.Database,
) (*posNode, []structure.SuperfastKeyPair, consensus.EpochSnapshot, consensus.EpochSnapshot) {
	t.Helper()
	keys := make([]structure.SuperfastKeyPair, 4)
	validators := make([]consensus.ValidatorState, 4)
	for index := range keys {
		keys[index] = mustStructureKeyPair(string(rune('a'+index)) + "-epoch-transition-consensus")
		accountKey := mustStructureKeyPair(string(rune('a'+index)) + "-epoch-transition-account")
		validators[index] = consensus.ValidatorState{
			ValidatorID:        consensus.NewValidatorID(keys[index].PublicKey),
			AccountAddress:     accountKey.PublicKey,
			ConsensusPublicKey: keys[index].PublicKey,
			P2PPeerID:          "epoch-transition-peer-" + string(rune('a'+index)),
			StakeLamports:      10,
			Status:             consensus.ValidatorStatusActive,
		}
	}
	validatorSet, err := consensus.NewValidatorSet(validators)
	if err != nil {
		t.Fatalf("NewValidatorSet() error = %v", err)
	}
	node := &posNode{
		config: nodeConfig{
			ChainID:           "epoch-transition-chain",
			ChainIdentityHash: testHashFromText(t, "epoch-transition-identity").String(),
			GenesisHash:       testHashFromText(t, "epoch-transition-genesis").String(),
			EpochSlots:        8,
		},
		logger:           slog.New(slog.NewTextHandler(io.Discard, nil)),
		db:               db,
		consensusKeyPair: keys[0],
	}
	previousSnapshot, err := consensus.NewEpochSnapshot(0, 1, node.config.EpochSlots, node.epochSeed(0), validatorSet)
	if err != nil {
		t.Fatalf("NewEpochSnapshot(previous) error = %v", err)
	}
	targetSnapshot, err := consensus.NewEpochSnapshot(1, 9, node.config.EpochSlots, node.epochSeed(1), validatorSet)
	if err != nil {
		t.Fatalf("NewEpochSnapshot(target) error = %v", err)
	}
	schedule, err := consensus.NewLeaderSchedule(previousSnapshot)
	if err != nil {
		t.Fatal(err)
	}
	node.committee.Publish(previousSnapshot, schedule)
	return node, keys, previousSnapshot, targetSnapshot
}

func signedEpochTransitionProof(
	t testing.TB,
	node *posNode,
	keys []structure.SuperfastKeyPair,
	previousSnapshot consensus.EpochSnapshot,
	targetSnapshot consensus.EpochSnapshot,
) epochTransitionProof {
	t.Helper()
	transition := consensus.EpochTransition{
		ChainID:           node.config.ChainID,
		ChainIdentityHash: node.config.ChainIdentityHash,
		GenesisHash:       node.config.GenesisHash,
		FromEpochID:       previousSnapshot.EpochID,
		ToEpochID:         targetSnapshot.EpochID,
		SourceBlockHeight: 7,
		SourceBlockHash:   testHashFromText(t, "epoch-transition-source").String(),
		FromSnapshotRoot:  previousSnapshot.SnapshotStateRoot.String(),
		ToSnapshotRoot:    targetSnapshot.SnapshotStateRoot.String(),
	}
	signBytes, err := transition.SignBytes()
	if err != nil {
		t.Fatalf("SignBytes() error = %v", err)
	}
	signatures := make([]consensus.EpochTransitionSignature, 0, len(keys))
	for _, key := range keys {
		signature, err := key.Sign(signBytes)
		if err != nil {
			t.Fatalf("Sign() error = %v", err)
		}
		signatures = append(signatures, consensus.EpochTransitionSignature{
			ValidatorID: string(consensus.NewValidatorID(key.PublicKey)),
			PublicKey:   key.PublicKey.String(),
			Signature:   signature.String(),
		})
	}
	certificate, err := (consensus.EpochTransitionCertificate{Transition: transition, Signatures: signatures}).Canonical()
	if err != nil {
		t.Fatalf("Canonical() error = %v", err)
	}
	return epochTransitionProof{Certificate: certificate, Snapshot: targetSnapshot}
}

func epochTransitionProofChain(
	t testing.TB,
	node *posNode,
	keys []structure.SuperfastKeyPair,
	previousSnapshot consensus.EpochSnapshot,
	count int,
) []epochTransitionProof {
	t.Helper()
	proofs := make([]epochTransitionProof, 0, count)
	for index := 0; index < count; index++ {
		validatorSet, err := consensus.NewValidatorSet(previousSnapshot.Validators)
		if err != nil {
			t.Fatalf("NewValidatorSet(epoch %d) error = %v", previousSnapshot.EpochID+1, err)
		}
		targetEpochID := previousSnapshot.EpochID + 1
		targetSnapshot, err := consensus.NewEpochSnapshot(
			targetEpochID,
			previousSnapshot.EndSlot+1,
			node.config.EpochSlots,
			node.epochSeed(targetEpochID),
			validatorSet,
		)
		if err != nil {
			t.Fatalf("NewEpochSnapshot(epoch %d) error = %v", targetEpochID, err)
		}
		proof := signedEpochTransitionProof(t, node, keys, previousSnapshot, targetSnapshot)
		proofs = append(proofs, proof)
		previousSnapshot = targetSnapshot
	}
	return proofs
}

func encodeVoteMessage(vote consensus.Vote, keyPair structure.SuperfastKeyPair, blsKeyPair consensus.BLSKeyPair) (p2p.Message, error) {
	envelope, err := newSignedVoteEnvelope(vote, keyPair, blsKeyPair)
	if err != nil {
		return p2p.Message{}, err
	}
	return encodeSignedVoteEnvelopeMessage(envelope)
}

func encodeVoteRouteMessage(vote consensus.Vote, keyPair structure.SuperfastKeyPair, blsKeyPair consensus.BLSKeyPair, route voteRouteEnvelope) (p2p.Message, error) {
	envelope, err := newSignedVoteEnvelope(vote, keyPair, blsKeyPair)
	if err != nil {
		return p2p.Message{}, err
	}
	envelope.OriginPeerID = route.OriginPeerID
	envelope.HopCount = route.HopCount
	envelope.MaxHops = route.MaxHops
	return encodeSignedVoteEnvelopeMessage(envelope)
}

func newSignedVoteEnvelope(vote consensus.Vote, keyPair structure.SuperfastKeyPair, blsKeyPair consensus.BLSKeyPair) (voteEnvelope, error) {
	voteBytes, err := vote.MarshalBinary()
	if err != nil {
		return voteEnvelope{}, err
	}
	signature, err := keyPair.Sign(voteBytes)
	if err != nil {
		return voteEnvelope{}, fmt.Errorf("posnode: sign vote: %w", err)
	}
	envelope := voteEnvelope{Vote: vote, PublicKey: keyPair.PublicKey, Signature: signature}
	if len(blsKeyPair.PrivateKey) > 0 {
		blsSignature, err := consensus.SignBLSVote(blsKeyPair.PrivateKey, vote)
		if err != nil {
			return voteEnvelope{}, fmt.Errorf("posnode: sign bls vote: %w", err)
		}
		envelope.BLSPublicKey = append([]byte(nil), blsKeyPair.PublicKey...)
		envelope.BLSSignature = blsSignature
	}
	return envelope, nil
}
