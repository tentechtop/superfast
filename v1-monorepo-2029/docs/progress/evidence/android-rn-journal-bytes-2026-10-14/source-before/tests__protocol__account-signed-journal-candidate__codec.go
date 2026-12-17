package accountsignedjournal

import (
	"crypto/sha256"
	"encoding/binary"

	accountproof "superfast.local/node/account-proof-candidate"
)

const formatVersion uint16 = 1
const appendHeaderBytes = 54
const maxAppendBytes = appendHeaderBytes + accountproof.MaxEnvelopeBytes

// The base hash is supplied only by the old canonical-bootstrap helper. The
// signed domain is distinct from the unsigned journal, without reimplementing
// any account/bootstrap or transaction hash algorithm.
func signedJournalID(base [32]byte) [32]byte {
	var domain [44]byte
	copy(domain[:8], "SFASJID1")
	binary.LittleEndian.PutUint16(domain[8:10], formatVersion)
	binary.LittleEndian.PutUint16(domain[10:12], accountproof.SignatureSuite)
	copy(domain[12:], base[:])
	return sha256.Sum256(domain[:])
}

func appendFrame(envelope []byte, id [32]byte, revision uint64) []byte {
	frame := make([]byte, appendHeaderBytes+len(envelope))
	copy(frame[:8], "SFASAPP1")
	binary.LittleEndian.PutUint16(frame[8:10], formatVersion)
	binary.LittleEndian.PutUint64(frame[10:18], revision)
	copy(frame[18:50], id[:])
	binary.LittleEndian.PutUint32(frame[50:54], uint32(len(envelope)))
	copy(frame[appendHeaderBytes:], envelope)
	return frame
}

func readFrame(payload []byte) (uint64, [32]byte, []byte, error) {
	if len(payload) < appendHeaderBytes || len(payload) > maxAppendBytes || string(payload[:8]) != "SFASAPP1" ||
		binary.LittleEndian.Uint16(payload[8:10]) != formatVersion {
		return 0, [32]byte{}, nil, reject("REPLAY_FRAME")
	}
	length := binary.LittleEndian.Uint32(payload[50:54])
	if uint64(length) != uint64(len(payload)-appendHeaderBytes) || length > accountproof.MaxEnvelopeBytes {
		return 0, [32]byte{}, nil, reject("REPLAY_FRAME")
	}
	var id [32]byte
	copy(id[:], payload[18:50])
	envelope := append([]byte(nil), payload[appendHeaderBytes:]...)
	return binary.LittleEndian.Uint64(payload[10:18]), id, envelope, nil
}
