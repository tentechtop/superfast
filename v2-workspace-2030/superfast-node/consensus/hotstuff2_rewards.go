package consensus

import (
	"fmt"
	"sort"

	"superfast-node/structure"
	"superfast-node/utils"
)

func hashProtocolRewardQCs(protocol string, legacy []QuorumCertificate, proofs []HotStuff2CommitProof) (structure.Hash, error) {
	if protocol != "" && protocol != HotStuff2Protocol {
		return structure.Hash{}, fmt.Errorf("consensus: unsupported reward protocol")
	}
	if protocol == "" {
		if len(proofs) != 0 {
			return structure.Hash{}, fmt.Errorf("consensus: HotStuff-2 rewards in legacy block")
		}
		return HashRewardQuorumCertificates(legacy)
	}
	if len(legacy) != 0 || len(proofs) > MaxRewardQCsPerBlock {
		return structure.Hash{}, fmt.Errorf("consensus: invalid HotStuff-2 reward proofs")
	}
	if len(proofs) == 0 {
		return structure.Hash{}, nil
	}
	data := []byte(HotStuff2Protocol + "/rewards")
	for _, proof := range proofs {
		first := HotStuff2QCHash(proof.Prepare)
		second := HotStuff2QCHash(proof.Commit)
		data = append(data, first[:]...)
		data = append(data, second[:]...)
	}
	return structure.NewHash(utils.SHA256(data))
}

func hotStuff2RewardQCs(input BlockRewardInput) ([]QuorumCertificate, error) {
	if len(input.RewardQCs) != 0 || len(input.HotStuff2Rewards) > MaxRewardQCsPerBlock {
		return nil, fmt.Errorf("consensus: invalid HotStuff-2 reward proofs")
	}
	seen := make(map[uint64]bool)
	result := make([]QuorumCertificate, 0, len(input.HotStuff2Rewards))
	for _, proof := range input.HotStuff2Rewards {
		if seen[proof.Commit.View] {
			return nil, fmt.Errorf("consensus: duplicate HotStuff-2 reward view")
		}
		seen[proof.Commit.View] = true
		var snapshot *EpochSnapshot
		candidates := append([]EpochSnapshot{input.EpochSnapshot}, input.ProofSnapshots...)
		for _, candidate := range candidates {
			if candidate.SnapshotStateRoot == proof.Commit.CommitteeRoot {
				copy := candidate
				snapshot = &copy
				break
			}
		}
		if snapshot == nil {
			return nil, fmt.Errorf("consensus: unauthenticated HotStuff-2 reward committee")
		}
		verify := VerifyHotStuff2CommitProof
		if input.ProofVerifier != nil {
			verify = input.ProofVerifier.Verify
		}
		if err := verify(input.ChainID, *snapshot, proof); err != nil {
			return nil, err
		}
		order := snapshot.ValidatorOrder()
		sort.Strings(order)
		qc := QuorumCertificate{Type: VoteTypeConfirm, Slot: proof.Commit.View, BlockHeight: proof.Commit.Height, BlockHash: proof.Commit.BlockHash}
		for index, id := range order {
			if proof.Commit.Bitmap[index/8]&(1<<uint(index%8)) != 0 {
				qc.Voters = append(qc.Voters, id)
			}
		}
		result = append(result, qc)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Slot < result[j].Slot })
	return result, nil
}
