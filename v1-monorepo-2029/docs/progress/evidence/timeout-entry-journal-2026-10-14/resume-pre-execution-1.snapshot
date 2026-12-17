package timeoutjournal

import (
	"crypto/sha256"
	"encoding/binary"

	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/durablelog"
)

const formatVersion uint16 = 1
const suiteTag uint16 = 1
const frameHeaderBytes = 22
const maxTCBytes = 332 + (MaxMembers+7)/8
const maxFrameBytes = frameHeaderBytes + maxTCBytes

// These hashes reproduce only the frozen durablelog container identities.
// They add no TC format, authentication, or signature permission.
func journalHeaderDigest(h durablelog.Header) [32]byte {
	var header [durablelog.HeaderSize]byte
	copy(header[:8], "SFDLOG01")
	binary.LittleEndian.PutUint16(header[8:10], durablelog.FormatVersion)
	copy(header[10:42], h.NetworkID[:])
	copy(header[42:74], h.ChainIDLE[:])
	copy(header[74:106], h.GenesisHash[:])
	copy(header[106:138], h.JournalID[:])
	return sha256.Sum256(header[:])
}

func expectedRecordDigest(sequence uint64, previous [32]byte, frame []byte) [32]byte {
	var body [54 + maxFrameBytes]byte
	copy(body[:8], "SFDREC01")
	binary.LittleEndian.PutUint16(body[8:10], durablelog.FormatVersion)
	binary.LittleEndian.PutUint64(body[10:18], sequence)
	copy(body[18:50], previous[:])
	binary.LittleEndian.PutUint32(body[50:54], uint32(len(frame)))
	copy(body[54:], frame)
	return sha256.Sum256(body[:54+len(frame)])
}

func canonicalBootstrap(namespace [32]byte, context contextwire.Context, members []ownedMember) ([]byte, [32]byte, error) {
	// Context200 is taken from the old exact EXIT carrier, never retyped with
	// another field order or an abbreviated chain identifier.
	exit, err := contextwire.EncodeExit(contextwire.Exit{Version: contextwire.FormatVersion, Context: context})
	if err != nil {
		return nil, [32]byte{}, reject("BOOTSTRAP_INTERNAL")
	}
	wire := make([]byte, 0, 248+240*len(members))
	wire = append(wire, []byte("SFCTBOOT")...)
	wire = binary.LittleEndian.AppendUint16(wire, formatVersion)
	wire = binary.LittleEndian.AppendUint16(wire, suiteTag)
	wire = append(wire, namespace[:]...)
	wire = append(wire, exit[11:211]...)
	wire = binary.LittleEndian.AppendUint32(wire, uint32(len(members)))
	for _, owned := range members {
		m := owned.member
		wire = append(wire, m.ID[:]...)
		wire = append(wire, m.KeyID[:]...)
		var weight [32]byte
		be := m.Weight.Bytes()
		for i := range be {
			weight[i] = be[len(be)-1-i]
		}
		wire = append(wire, weight[:]...)
		wire = append(wire, m.PublicKey[:]...)
		wire = append(wire, m.PoP[:]...)
	}
	return wire, sha256.Sum256(wire), nil
}

func makeFrame(target uint64, tc []byte) []byte {
	frame := make([]byte, frameHeaderBytes+len(tc))
	copy(frame[:8], "SFCTAPP1")
	binary.LittleEndian.PutUint16(frame[8:10], formatVersion)
	binary.LittleEndian.PutUint64(frame[10:18], target)
	binary.LittleEndian.PutUint32(frame[18:22], uint32(len(tc)))
	copy(frame[22:], tc)
	return frame
}
func readFrame(frame []byte) (uint64, []byte, error) {
	if len(frame) < frameHeaderBytes || len(frame) > maxFrameBytes || string(frame[:8]) != "SFCTAPP1" ||
		binary.LittleEndian.Uint16(frame[8:10]) != formatVersion {
		return 0, nil, reject("REPLAY_FRAME")
	}
	length := binary.LittleEndian.Uint32(frame[18:22])
	if uint64(length) != uint64(len(frame)-frameHeaderBytes) || length > maxTCBytes {
		return 0, nil, reject("REPLAY_FRAME")
	}
	return binary.LittleEndian.Uint64(frame[10:18]), append([]byte(nil), frame[22:]...), nil
}
