package timeoutjournal

import (
	"crypto/sha256"
	"encoding/binary"

	"superfast.local/node/internal/protocol/durablelog"
)

const proofFormatVersion uint16 = 1
const proofSuite uint16 = 1
const proofTC uint8 = 1
const proofQC1 uint8 = 2
const proofConflict uint8 = 3
const maxQC1Bytes = 364 + (MaxMembers+7)/8
const proofHeaderBytes = 11
const maxProofFrameBytes = proofHeaderBytes + 8 + 2*maxQC1Bytes

func proofJournalID(base [32]byte) ([44]byte, [32]byte) {
	var preimage [44]byte
	copy(preimage[:8], "SFCPJID1")
	binary.LittleEndian.PutUint16(preimage[8:10], proofFormatVersion)
	binary.LittleEndian.PutUint16(preimage[10:12], proofSuite)
	copy(preimage[12:], base[:])
	return preimage, sha256.Sum256(preimage[:])
}

func makeProofFrame(kind uint8, a, b []byte) []byte {
	length := proofHeaderBytes + 4 + len(a)
	if kind == proofConflict {
		length += 4 + len(b)
	}
	frame := make([]byte, length)
	copy(frame[:8], "SFCPAPP1")
	binary.LittleEndian.PutUint16(frame[8:10], proofFormatVersion)
	frame[10] = kind
	binary.LittleEndian.PutUint32(frame[11:15], uint32(len(a)))
	copy(frame[15:], a)
	if kind == proofConflict {
		start := 15 + len(a)
		binary.LittleEndian.PutUint32(frame[start:start+4], uint32(len(b)))
		copy(frame[start+4:], b)
	}
	return frame
}

func readProofFrame(frame []byte) (uint8, []byte, []byte, error) {
	if len(frame) < proofHeaderBytes+4 || len(frame) > maxProofFrameBytes || string(frame[:8]) != "SFCPAPP1" ||
		binary.LittleEndian.Uint16(frame[8:10]) != proofFormatVersion {
		return 0, nil, nil, reject("REPLAY_FRAME")
	}
	kind := frame[10]
	if kind != proofTC && kind != proofQC1 && kind != proofConflict {
		return 0, nil, nil, reject("REPLAY_FRAME")
	}
	cap := uint32(maxQC1Bytes)
	if kind == proofTC {
		cap = maxTCBytes
	}
	aLength := binary.LittleEndian.Uint32(frame[11:15])
	if aLength > cap || uint64(aLength) > uint64(len(frame)-15) {
		return 0, nil, nil, reject("REPLAY_FRAME")
	}
	end := 15 + int(aLength)
	if kind != proofConflict {
		if end != len(frame) {
			return 0, nil, nil, reject("REPLAY_FRAME")
		}
		return kind, append([]byte(nil), frame[15:end]...), nil, nil
	}
	if len(frame)-end < 4 {
		return 0, nil, nil, reject("REPLAY_FRAME")
	}
	bLength := binary.LittleEndian.Uint32(frame[end : end+4])
	if bLength > maxQC1Bytes || uint64(bLength) != uint64(len(frame)-end-4) {
		return 0, nil, nil, reject("REPLAY_FRAME")
	}
	return kind, append([]byte(nil), frame[15:end]...), append([]byte(nil), frame[end+4:]...), nil
}

// The old helper's 866-byte local frame array is frozen. This bounded pure
// helper reproduces the same old record body identity for a 1771-byte frame;
// it neither changes durablelog's format nor authenticates an observation.
func expectedProofDigest(sequence uint64, previous [32]byte, payload []byte) [32]byte {
	var body [54 + maxProofFrameBytes]byte
	copy(body[:8], "SFDREC01")
	binary.LittleEndian.PutUint16(body[8:10], durablelog.FormatVersion)
	binary.LittleEndian.PutUint64(body[10:18], sequence)
	copy(body[18:50], previous[:])
	binary.LittleEndian.PutUint32(body[50:54], uint32(len(payload)))
	copy(body[54:], payload)
	return sha256.Sum256(body[:54+len(payload)])
}
