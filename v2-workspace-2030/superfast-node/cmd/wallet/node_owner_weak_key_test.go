package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"strings"
	"testing"
	"time"

	"superfast-node/structure"
	"superfast-node/utils"
)

func TestNodeLoginSignerRejectsSmallOrderOwnerDeclaration(t *testing.T) {
	now := time.Now().UTC().Truncate(time.Second)
	identity := make([]byte, 32)
	identity[0] = 1
	owner := utils.Base58Encode(identity)
	challenge := nodeLoginChallenge{Configured: true, NodeID: "0123456789abcdef", OwnerPublicKey: owner, ChallengeID: strings.Repeat("a", 64), ExpiresAt: now.Add(time.Minute).Format(time.RFC3339)}
	challenge.Message = fmt.Sprintf("superfast.nodeconsole.owner-login.v1\norigin: http://127.0.0.1:18880\nnode_id: %s\nnode_identity: %s\nowner_public_key: %s\nchallenge_id: %s\nnonce: %s\nexpires_at: %s\n", challenge.NodeID, structure.Hash{1, 2}.String(), owner, challenge.ChallengeID, base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{74}, 32)), challenge.ExpiresAt)
	if err := validateNodeLoginChallenge(challenge, owner, now); err == nil {
		t.Fatal("wallet signer accepted an identity owner that cannot prove private-key possession")
	}
}
