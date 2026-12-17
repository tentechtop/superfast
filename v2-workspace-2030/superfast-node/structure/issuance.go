package structure

import "crypto/sha256"

const (
	HotStuff2IssuanceRuleID          = "time-cap-v1-490bps"
	HotStuff2IssuanceAccountDataSize = 8192
)

// These addresses have no configured signer. Only consensus may update the
// issuance clock; transaction programs cannot reset its minting history.
var (
	HotStuff2IssuanceAccountID = PublicKey(sha256.Sum256([]byte("superfast.hotstuff2.issuance.account.v1")))
	HotStuff2IssuanceOwnerID   = PublicKey(sha256.Sum256([]byte("superfast.hotstuff2.issuance.owner.v1")))
)

func IsConsensusReservedAddress(address PublicKey) bool {
	return address == HotStuff2IssuanceAccountID || address == HotStuff2IssuanceOwnerID
}
