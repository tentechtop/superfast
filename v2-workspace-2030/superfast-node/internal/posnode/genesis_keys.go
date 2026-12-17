package posnode

import (
	"fmt"
	"strings"
	"superfast-node/consensus"
	"superfast-node/structure"
	"superfast-node/utils"
)

func genesisPublicKeyFromAddressOrSeed(addressText string, seedText string, fieldName string) (structure.PublicKey, error) {
	addressText = strings.TrimSpace(addressText)
	if addressText != "" {
		publicKey, err := structure.PublicKeyFromBase58(addressText)
		if err != nil {
			return structure.PublicKey{}, fmt.Errorf("posnode: decode genesis %s address: %w", fieldName, err)
		}
		return publicKey, nil
	}
	seedText = strings.TrimSpace(seedText)
	if seedText == "" {
		return structure.PublicKey{}, fmt.Errorf("posnode: genesis %s key is empty", fieldName)
	}
	keyPair, err := keyPairFromSeed(seedText)
	if err != nil {
		return structure.PublicKey{}, fmt.Errorf("posnode: derive genesis %s key: %w", fieldName, err)
	}
	return keyPair.PublicKey, nil
}

func genesisBLSPublicKey(encodedPublicKey string, consensusSeed string) ([]byte, error) {
	encodedPublicKey = strings.TrimSpace(encodedPublicKey)
	if encodedPublicKey != "" {
		publicKey, err := utils.Base64Decode(encodedPublicKey)
		if err != nil {
			return nil, fmt.Errorf("posnode: decode genesis bls public key: %w", err)
		}
		if err := consensus.ValidateBLSPublicKey(publicKey); err != nil {
			return nil, err
		}
		return publicKey, nil
	}
	consensusSeed = strings.TrimSpace(consensusSeed)
	if consensusSeed == "" {
		return nil, nil
	}
	keyPair, err := consensus.BLSKeyPairFromSeed(utils.SHA256([]byte(consensusSeed)))
	if err != nil {
		return nil, fmt.Errorf("posnode: derive genesis bls public key: %w", err)
	}
	return keyPair.PublicKey, nil
}
