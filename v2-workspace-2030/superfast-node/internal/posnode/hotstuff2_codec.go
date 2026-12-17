package posnode

import (
	"fmt"

	"superfast-node/codec/borsh"
	"superfast-node/consensus"
	"superfast-node/p2p"
	"superfast-node/structure"
)

var hotStuff2Kinds = []string{"proposal", "block", "vote", "vote2", "wish", "prepare", "commit-proof", "new-view", "timeout-certificate", "request"}

func marshalHotStuff2Packet(packet hotStuff2Packet) ([]byte, error) {
	writer := borsh.NewWriter(p2p.DefaultMaxMessageSize)
	writer.WriteUint32(0x32485346)
	writer.WriteUint16(1)
	kind := -1
	for index, name := range hotStuff2Kinds {
		if name == packet.Kind {
			kind = index
			break
		}
	}
	if kind < 0 {
		return nil, fmt.Errorf("hotstuff2: unknown packet kind")
	}
	writer.WriteUint8(uint8(kind))
	writer.WriteBool(packet.Native != nil)
	if packet.Native != nil {
		if packet.Native.Header.ConsensusProtocol != consensus.HotStuff2Protocol {
			return nil, fmt.Errorf("hotstuff2: legacy native payload")
		}
		copy := *packet.Native
		copy.Header.ConsensusProtocol = ""
		if err := writeBlockProposalBinary(writer, copy, 0); err != nil {
			return nil, err
		}
		if len(copy.HotStuff2Rewards) > consensus.MaxRewardQCsPerBlock {
			return nil, fmt.Errorf("hotstuff2: excessive reward proofs")
		}
		writer.WriteUint32(uint32(len(copy.HotStuff2Rewards)))
		for _, proof := range copy.HotStuff2Rewards {
			if err := writeHotStuff2Proof(writer, proof); err != nil {
				return nil, err
			}
		}
	}
	writer.WriteBool(packet.Proposal != nil)
	if packet.Proposal != nil {
		block := packet.Proposal.Block
		writer.WriteFixedBytes(block.Hash[:])
		writer.WriteFixedBytes(block.Parent[:])
		writer.WriteUint64(block.Height)
		writer.WriteUint64(block.View)
		if err := writer.WriteString(string(block.Leader)); err != nil {
			return nil, err
		}
		if err := writeHotStuff2OptionalQC(writer, packet.Proposal.Justify); err != nil {
			return nil, err
		}
		if err := writeHotStuff2OptionalProof(writer, packet.Proposal.Committed); err != nil {
			return nil, err
		}
	}
	writer.WriteBool(packet.Vote != nil)
	if packet.Vote != nil {
		if err := writeHotStuff2QC(writer, packet.Vote.Certificate); err != nil {
			return nil, err
		}
		if err := writer.WriteString(string(packet.Vote.VoterID)); err != nil {
			return nil, err
		}
		if err := writer.WriteBytes(packet.Vote.Signature); err != nil {
			return nil, err
		}
	}
	if err := writeHotStuff2OptionalQC(writer, packet.Certificate); err != nil {
		return nil, err
	}
	if err := writeHotStuff2OptionalProof(writer, packet.Proof); err != nil {
		return nil, err
	}
	if err := writeHotStuff2OptionalProof(writer, packet.AnchorProof); err != nil {
		return nil, err
	}
	writer.WriteFixedBytes(packet.Request[:])
	encoded := writer.Bytes()
	if len(encoded) > p2p.DefaultMaxMessageSize {
		return nil, fmt.Errorf("hotstuff2: packet exceeds transport limit")
	}
	return encoded, nil
}

func unmarshalHotStuff2Packet(data []byte) (hotStuff2Packet, error) {
	if len(data) > p2p.DefaultMaxMessageSize {
		return hotStuff2Packet{}, fmt.Errorf("hotstuff2: packet exceeds transport limit")
	}
	reader := borsh.NewReader(data, p2p.DefaultMaxMessageSize)
	magic, err := reader.ReadUint32()
	if err != nil || magic != 0x32485346 {
		return hotStuff2Packet{}, fmt.Errorf("hotstuff2: wrong wire magic")
	}
	version, err := reader.ReadUint16()
	if err != nil || version != 1 {
		return hotStuff2Packet{}, fmt.Errorf("hotstuff2: wrong wire version")
	}
	kind, err := reader.ReadUint8()
	if err != nil || int(kind) >= len(hotStuff2Kinds) {
		return hotStuff2Packet{}, fmt.Errorf("hotstuff2: wrong packet kind")
	}
	packet := hotStuff2Packet{Kind: hotStuff2Kinds[kind]}
	has, err := reader.ReadBool()
	if err != nil {
		return packet, err
	}
	if has {
		proposal, err := readBlockProposalBinary(reader, 0)
		if err != nil {
			return packet, err
		}
		proposal.Header.ConsensusProtocol = consensus.HotStuff2Protocol
		count, err := reader.ReadUint32()
		if err != nil || count > consensus.MaxRewardQCsPerBlock {
			return packet, fmt.Errorf("hotstuff2: invalid reward proof count")
		}
		for index := uint32(0); index < count; index++ {
			proof, err := readHotStuff2Proof(reader)
			if err != nil {
				return packet, err
			}
			proposal.HotStuff2Rewards = append(proposal.HotStuff2Rewards, proof)
		}
		packet.Native = &proposal
	}
	has, err = reader.ReadBool()
	if err != nil {
		return packet, err
	}
	if has {
		var block consensus.HotStuff2Block
		if err := readHotStuff2Hash(reader, &block.Hash); err != nil {
			return packet, err
		}
		if err := readHotStuff2Hash(reader, &block.Parent); err != nil {
			return packet, err
		}
		block.Height, err = reader.ReadUint64()
		if err != nil {
			return packet, err
		}
		block.View, err = reader.ReadUint64()
		if err != nil {
			return packet, err
		}
		leader, err := reader.ReadString()
		if err != nil || len(leader) > 128 {
			return packet, fmt.Errorf("hotstuff2: invalid leader")
		}
		block.Leader = consensus.ValidatorID(leader)
		justification, err := readHotStuff2OptionalQC(reader)
		if err != nil {
			return packet, err
		}
		proof, err := readHotStuff2OptionalProof(reader)
		if err != nil {
			return packet, err
		}
		packet.Proposal = &consensus.HotStuff2Proposal{Block: block, Justify: justification, Committed: proof}
	}
	has, err = reader.ReadBool()
	if err != nil {
		return packet, err
	}
	if has {
		certificate, err := readHotStuff2QC(reader)
		if err != nil {
			return packet, err
		}
		voter, err := reader.ReadString()
		if err != nil || len(voter) > 128 {
			return packet, fmt.Errorf("hotstuff2: invalid voter")
		}
		signature, err := reader.ReadBytes()
		if err != nil || len(signature) > 96 {
			return packet, fmt.Errorf("hotstuff2: invalid vote signature")
		}
		packet.Vote = &consensus.HotStuff2Vote{Certificate: certificate, VoterID: consensus.ValidatorID(voter), Signature: signature}
	}
	packet.Certificate, err = readHotStuff2OptionalQC(reader)
	if err != nil {
		return packet, err
	}
	packet.Proof, err = readHotStuff2OptionalProof(reader)
	if err != nil {
		return packet, err
	}
	packet.AnchorProof, err = readHotStuff2OptionalProof(reader)
	if err != nil {
		return packet, err
	}
	if err := readHotStuff2Hash(reader, &packet.Request); err != nil {
		return packet, err
	}
	if err := reader.EnsureEOF(); err != nil {
		return packet, err
	}
	return packet, nil
}

func writeHotStuff2QC(writer *borsh.Writer, qc consensus.HotStuff2QC) error {
	if len(qc.Bitmap) > 256 || len(qc.Signature) > 96 {
		return fmt.Errorf("hotstuff2: oversized QC")
	}
	writer.WriteUint8(uint8(qc.Phase))
	writer.WriteUint64(qc.View)
	writer.WriteUint64(qc.Height)
	writer.WriteFixedBytes(qc.BlockHash[:])
	writer.WriteFixedBytes(qc.PreparedHash[:])
	writer.WriteFixedBytes(qc.CommitteeRoot[:])
	if err := writer.WriteBytes(qc.Bitmap); err != nil {
		return err
	}
	return writer.WriteBytes(qc.Signature)
}
func readHotStuff2QC(reader *borsh.Reader) (consensus.HotStuff2QC, error) {
	var qc consensus.HotStuff2QC
	phase, err := reader.ReadUint8()
	if err != nil {
		return qc, err
	}
	qc.Phase = consensus.HotStuff2Phase(phase)
	qc.View, err = reader.ReadUint64()
	if err != nil {
		return qc, err
	}
	qc.Height, err = reader.ReadUint64()
	if err != nil {
		return qc, err
	}
	for _, hash := range []*structure.Hash{&qc.BlockHash, &qc.PreparedHash, &qc.CommitteeRoot} {
		if err := readHotStuff2Hash(reader, hash); err != nil {
			return qc, err
		}
	}
	qc.Bitmap, err = reader.ReadBytes()
	if err != nil || len(qc.Bitmap) > 256 {
		return qc, fmt.Errorf("hotstuff2: invalid QC bitmap")
	}
	qc.Signature, err = reader.ReadBytes()
	if err != nil || len(qc.Signature) > 96 {
		return qc, fmt.Errorf("hotstuff2: invalid QC signature")
	}
	return qc, nil
}
func writeHotStuff2OptionalQC(writer *borsh.Writer, qc *consensus.HotStuff2QC) error {
	writer.WriteBool(qc != nil)
	if qc != nil {
		return writeHotStuff2QC(writer, *qc)
	}
	return nil
}
func readHotStuff2OptionalQC(reader *borsh.Reader) (*consensus.HotStuff2QC, error) {
	has, err := reader.ReadBool()
	if err != nil || !has {
		return nil, err
	}
	qc, err := readHotStuff2QC(reader)
	return &qc, err
}
func writeHotStuff2Proof(writer *borsh.Writer, proof consensus.HotStuff2CommitProof) error {
	if err := writeHotStuff2QC(writer, proof.Prepare); err != nil {
		return err
	}
	return writeHotStuff2QC(writer, proof.Commit)
}
func readHotStuff2Proof(reader *borsh.Reader) (consensus.HotStuff2CommitProof, error) {
	first, err := readHotStuff2QC(reader)
	if err != nil {
		return consensus.HotStuff2CommitProof{}, err
	}
	second, err := readHotStuff2QC(reader)
	return consensus.HotStuff2CommitProof{Prepare: first, Commit: second}, err
}
func writeHotStuff2OptionalProof(writer *borsh.Writer, proof *consensus.HotStuff2CommitProof) error {
	writer.WriteBool(proof != nil)
	if proof != nil {
		return writeHotStuff2Proof(writer, *proof)
	}
	return nil
}
func readHotStuff2OptionalProof(reader *borsh.Reader) (*consensus.HotStuff2CommitProof, error) {
	has, err := reader.ReadBool()
	if err != nil || !has {
		return nil, err
	}
	proof, err := readHotStuff2Proof(reader)
	return &proof, err
}
func readHotStuff2Hash(reader *borsh.Reader, hash *structure.Hash) error {
	data, err := reader.ReadFixedBytes(32)
	if err != nil {
		return err
	}
	copy(hash[:], data)
	return nil
}
