package utils

import (
	"bytes"
	"fmt"

	"github.com/cloudflare/circl/sign/bls"
)

// ValidateBLSConsensusPublicKey rejects empty, identity, wrong-subgroup and
// noncanonical encodings before a key contributes voting weight. BASIC BLS
// signatures still bind each distinct voter ID; this is not a proof of possession.
func ValidateBLSConsensusPublicKey(data []byte) error {
	key := new(bls.PublicKey[bls.KeyG2SigG1])
	if len(data) == 0 {
		return fmt.Errorf("invalid BLS consensus key: empty key")
	}
	if err := key.UnmarshalBinary(data); err != nil || !key.Validate() {
		return fmt.Errorf("invalid BLS consensus key: invalid curve point")
	}
	canonical, err := key.MarshalBinary()
	if err != nil || !bytes.Equal(canonical, data) {
		return fmt.Errorf("invalid BLS consensus key: noncanonical encoding")
	}
	return nil
}
