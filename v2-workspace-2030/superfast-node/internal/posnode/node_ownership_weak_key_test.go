package posnode

import (
	"crypto/ed25519"
	"encoding/base64"
	"fmt"
	"os"
	"strings"
	"testing"

	"superfast-node/structure"
	"superfast-node/utils"
)

func TestNodeOwnershipRejectsKeylessIdentityDeclaration(t *testing.T) {
	path := ownershipTestConfig(t, "identity-keyless-regression")
	owner := mustStructureKeyPair("synthetic-real-owner-before-weak-mutation")
	record, _, err := PrepareNodeOwnership(path, owner.PublicKey.String())
	if err != nil {
		t.Fatal(err)
	}
	identity := make([]byte, ed25519.PublicKeySize)
	identity[0] = 1
	record.OwnerPublicKey = utils.Base58Encode(identity)
	message := []byte(fmt.Sprintf("%s\nversion=%d\nowner_public_key=%s\nnode_peer_id=%s\nchain_identity_hash=%s\nnonce=%s\n", NodeOwnershipDomain, record.Version, record.OwnerPublicKey, record.NodePeerID, record.ChainIdentityHash, record.Nonce))
	forged := make([]byte, ed25519.SignatureSize)
	forged[0] = 1
	record.SignatureBase64 = base64.StdEncoding.EncodeToString(forged)
	if !ed25519.Verify(identity, message, forged) {
		t.Fatal("keyless weak-key fixture did not reproduce standard verifier behavior")
	}
	if _, err := NodeOwnershipSigningMessage(record); err == nil {
		t.Fatal("ownership declaration accepted a small-order owner")
	}
	if err := VerifyNodeOwnership(record, record.NodePeerID, record.ChainIdentityHash); err == nil {
		t.Fatal("keyless declaration proved node ownership")
	}
	before, _ := os.ReadFile(path)
	if err := AttachNodeOwnership(path, record); err == nil {
		t.Fatal("keyless declaration was attached to a node")
	}
	after, _ := os.ReadFile(path)
	if string(before) != string(after) {
		t.Fatal("rejected keyless declaration modified the node configuration")
	}
	if _, _, err := PrepareNodeOwnership(path, record.OwnerPublicKey); err == nil {
		t.Fatal("owner preparation accepted an identity public key")
	}
	var zero structure.PublicKey
	if _, _, err := PrepareNodeOwnership(path, zero.String()); err == nil {
		t.Fatal("owner preparation accepted a zero public key")
	}
	if !strings.Contains(string(before), "peer_seed") {
		t.Fatal("fixture did not exercise a real node configuration")
	}
}
