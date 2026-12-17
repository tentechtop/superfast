package accountjournal

import (
	"crypto/sha256"
	"encoding/binary"

	"superfast.local/node/internal/protocol/accountledger"
	"superfast.local/node/internal/protocol/accountwire"
)

const (
	formatVersion         uint16 = 1
	bootstrapBaseBytes           = 310
	bootstrapAccountBytes        = 70
	appendHeaderBytes            = 22
	maxAppendBytes               = appendHeaderBytes + accountwire.MaxBytes
)

func bootstrapID(namespace [32]byte, s accountledger.StateSnapshot) [32]byte {
	b := make([]byte, 0, bootstrapBaseBytes+bootstrapAccountBytes*len(s.Accounts))
	b = append(b, []byte("SFACTBT1")...)
	b = binary.LittleEndian.AppendUint16(b, formatVersion)
	b = append(b, namespace[:]...)
	b = append(b, s.Scope.Network.NetworkID[:]...)
	b = append(b, s.Scope.Network.ChainIDLE[:]...)
	b = append(b, s.Scope.Network.GenesisHash[:]...)
	b = append(b, s.Scope.RulesDigest[:]...)
	b = binary.LittleEndian.AppendUint64(b, s.Scope.Height)
	b = append(b, s.Parameters.MinimumBalanceLE[:]...)
	b = binary.LittleEndian.AppendUint64(b, s.Parameters.MaxValidSpan)
	b = binary.LittleEndian.AppendUint64(b, s.Parameters.MaxTxUnits)
	b = binary.LittleEndian.AppendUint64(b, s.Parameters.TransferUnits)
	b = binary.LittleEndian.AppendUint64(b, s.Parameters.CloseUnits)
	b = append(b, s.Parameters.UnitPriceLE[:]...)
	b = append(b, s.FeeTotalLE[:]...)
	b = binary.LittleEndian.AppendUint32(b, uint32(len(s.Accounts)))
	for _, a := range s.Accounts {
		b = append(b, a.Address[:]...)
		b = append(b, a.Category, a.Presence)
		b = append(b, a.BalanceLE[:]...)
		b = binary.LittleEndian.AppendUint64(b, a.NextNonce)
		b = binary.LittleEndian.AppendUint64(b, a.Generation)
	}
	return sha256.Sum256(b)
}

func appendFrame(raw []byte, revision uint64) []byte {
	b := make([]byte, appendHeaderBytes+len(raw))
	copy(b[:8], "SFACAPP1")
	binary.LittleEndian.PutUint16(b[8:10], formatVersion)
	binary.LittleEndian.PutUint64(b[10:18], revision)
	binary.LittleEndian.PutUint32(b[18:22], uint32(len(raw)))
	copy(b[appendHeaderBytes:], raw)
	return b
}

func readFrame(payload []byte) (uint64, []byte, error) {
	if len(payload) < appendHeaderBytes || len(payload) > maxAppendBytes ||
		string(payload[:8]) != "SFACAPP1" || binary.LittleEndian.Uint16(payload[8:10]) != formatVersion {
		return 0, nil, reject("REPLAY_FRAME")
	}
	width := binary.LittleEndian.Uint32(payload[18:22])
	if uint64(width) != uint64(len(payload)-appendHeaderBytes) || width > accountwire.MaxBytes {
		return 0, nil, reject("REPLAY_FRAME")
	}
	raw := append([]byte(nil), payload[appendHeaderBytes:]...)
	if _, err := accountwire.DecodeIntent(raw, accountwire.DefaultLimits()); err != nil {
		return 0, nil, reject("REPLAY_FRAME")
	}
	return binary.LittleEndian.Uint64(payload[10:18]), raw, nil
}
