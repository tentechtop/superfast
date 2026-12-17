package main

import (
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"superfast-node/internal/posnode"
	"superfast-node/structure"
)

func nodeSigningTestWallet(t *testing.T) (structure.SuperfastKeyPair, string) {
	t.Helper()
	key, err := structure.KeyPairFromSeed(bytes.Repeat([]byte{71}, 32))
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "synthetic-wallet.json")
	data, _ := json.Marshal(keystoreFile{PrivateKeyBase64: base64.StdEncoding.EncodeToString(key.PrivateKey)})
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	return key, path
}

func TestNodeOwnershipSignerBindsExactDeclaration(t *testing.T) {
	key, keyPath := nodeSigningTestWallet(t)
	peer, _ := structure.KeyPairFromSeed(bytes.Repeat([]byte{72}, 32))
	record := posnode.NodeOwnership{Version: 1, OwnerPublicKey: key.PublicKey.String(), NodePeerID: peer.PublicKey.String(), ChainIdentityHash: structure.Hash{1, 2}.String(), Nonce: hex.EncodeToString(bytes.Repeat([]byte{73}, 32))}
	message, err := posnode.NodeOwnershipSigningMessage(record)
	if err != nil {
		t.Fatal(err)
	}
	requestPath, proofPath := filepath.Join(t.TempDir(), "request.json"), filepath.Join(t.TempDir(), "proof.json")
	writeRequest := func(message string, record posnode.NodeOwnership) {
		data, _ := json.Marshal(map[string]any{"record": record, "message": message})
		if err := os.WriteFile(requestPath, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	writeRequest(string(message), record)
	args := []string{"-key", keyPath, "-request", requestPath, "-out", proofPath}
	if err := runSignNodeOwnership(args); err != nil {
		t.Fatal(err)
	}
	var proof posnode.NodeOwnership
	if err := readNodePublicJSON(proofPath, &proof); err != nil {
		t.Fatal(err)
	}
	if err := posnode.VerifyNodeOwnership(proof, record.NodePeerID, record.ChainIdentityHash); err != nil {
		t.Fatal(err)
	}
	if err := runSignNodeOwnership(args); err == nil {
		t.Fatal("overwrote existing proof")
	}
	for _, mutate := range []func() (string, posnode.NodeOwnership){
		func() (string, posnode.NodeOwnership) { return string(message) + "arbitrary extra command", record },
		func() (string, posnode.NodeOwnership) {
			changed := record
			changed.OwnerPublicKey = peer.PublicKey.String()
			text, _ := posnode.NodeOwnershipSigningMessage(changed)
			return string(text), changed
		},
	} {
		text, changed := mutate()
		writeRequest(text, changed)
		if err := runSignNodeOwnership([]string{"-key", keyPath, "-request", requestPath, "-out", filepath.Join(t.TempDir(), "bad.json")}); err == nil {
			t.Fatal("signed altered or foreign declaration")
		}
	}
}

func TestNodeLoginSignerRejectsDomainWalletAndReplayWindowChanges(t *testing.T) {
	key, keyPath := nodeSigningTestWallet(t)
	now := time.Now().UTC().Truncate(time.Second)
	challenge := nodeLoginChallenge{Configured: true, NodeID: "0123456789abcdef", OwnerPublicKey: key.PublicKey.String(), ChallengeID: strings.Repeat("a", 64), ExpiresAt: now.Add(time.Minute).Format(time.RFC3339)}
	challenge.Message = fmt.Sprintf("superfast.nodeconsole.owner-login.v1\norigin: http://127.0.0.1:18880\nnode_id: %s\nnode_identity: %s\nowner_public_key: %s\nchallenge_id: %s\nnonce: %s\nexpires_at: %s\n", challenge.NodeID, structure.Hash{1, 2}.String(), challenge.OwnerPublicKey, challenge.ChallengeID, base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{74}, 32)), challenge.ExpiresAt)
	if err := validateNodeLoginChallenge(challenge, key.PublicKey.String(), now); err != nil {
		t.Fatal(err)
	}
	for _, mutate := range []func(*nodeLoginChallenge){
		func(c *nodeLoginChallenge) {
			c.Message = strings.Replace(c.Message, "superfast.nodeconsole.owner-login.v1", "transfer", 1)
		},
		func(c *nodeLoginChallenge) { c.NodeID = "other-node" },
		func(c *nodeLoginChallenge) { c.OwnerPublicKey = structure.PublicKey{2}.String() },
		func(c *nodeLoginChallenge) { c.Message += "extra\n" },
		func(c *nodeLoginChallenge) { c.ChallengeID = strings.Repeat("b", 64) },
		func(c *nodeLoginChallenge) {
			c.Message = strings.Replace(c.Message, "http://127.0.0.1:18880", "http://user:password@127.0.0.1:18880", 1)
		},
	} {
		changed := challenge
		mutate(&changed)
		if validateNodeLoginChallenge(changed, key.PublicKey.String(), now) == nil {
			t.Fatal("signed mismatched login request")
		}
	}
	if validateNodeLoginChallenge(challenge, key.PublicKey.String(), now.Add(2*time.Minute)) == nil {
		t.Fatal("accepted expired challenge")
	}
	if validateNodeLoginChallenge(challenge, key.PublicKey.String(), now.Add(-3*time.Minute)) == nil {
		t.Fatal("accepted excessive future lifetime")
	}
	path, out := filepath.Join(t.TempDir(), "challenge.json"), filepath.Join(t.TempDir(), "signature.json")
	data, _ := json.Marshal(challenge)
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	if err := runSignNodeLogin([]string{"-key", keyPath, "-challenge", path, "-out", out}); err != nil {
		t.Fatal(err)
	}
	var signed struct {
		ChallengeID     string `json:"challenge_id"`
		SignatureBase64 string `json:"signature_base64"`
	}
	if err := readNodePublicJSON(out, &signed); err != nil {
		t.Fatal(err)
	}
	signature, err := base64.StdEncoding.DecodeString(signed.SignatureBase64)
	if err != nil || signed.ChallengeID != challenge.ChallengeID || !ed25519.Verify(ed25519.PublicKey(key.PublicKey[:]), []byte(challenge.Message), signature) {
		t.Fatal("login CLI signature invalid")
	}
}
