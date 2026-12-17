package main

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/url"
	"os"
	"strings"
	"time"
	"unicode"

	"superfast-node/internal/posnode"
	"superfast-node/structure"
	"superfast-node/utils"
)

type nodeLoginChallenge struct {
	Configured     bool   `json:"configured"`
	TOTPRequired   bool   `json:"totp_required,omitempty"`
	NodeID         string `json:"node_id"`
	OwnerPublicKey string `json:"owner_public_key"`
	ChallengeID    string `json:"challenge_id"`
	Message        string `json:"message"`
	ExpiresAt      string `json:"expires_at"`
}

func readNodePublicJSON(path string, value any) error {
	file, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("read public node signing request: %w", err)
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > 8<<10 {
		return fmt.Errorf("public node signing request must be a regular file of at most 8 KiB")
	}
	decoder := json.NewDecoder(io.LimitReader(file, 8<<10))
	decoder.DisallowUnknownFields()
	if decoder.Decode(value) != nil || decoder.Decode(new(any)) != io.EOF {
		return fmt.Errorf("invalid public node signing request JSON")
	}
	return nil
}

func writeNewNodeSignature(path string, value any) error {
	if strings.TrimSpace(path) == "" {
		return fmt.Errorf("-out is required")
	}
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return fmt.Errorf("create signature file without replacing existing files: %w", err)
	}
	if _, err := file.Write(append(data, '\n')); err != nil {
		_ = file.Close()
		return err
	}
	return file.Close()
}

func runSignNodeOwnership(args []string) error {
	flags := flag.NewFlagSet("sign-node-ownership", flag.ContinueOnError)
	keyPath := flags.String("key", "", "creating wallet local keystore")
	requestPath := flags.String("request", "", "public ownership request JSON")
	out := flags.String("out", "", "new public signed ownership record file")
	if err := flags.Parse(args); err != nil {
		return err
	}
	var request struct {
		Record  posnode.NodeOwnership `json:"record"`
		Message string                `json:"message"`
	}
	if err := readNodePublicJSON(*requestPath, &request); err != nil {
		return err
	}
	message, err := posnode.NodeOwnershipSigningMessage(request.Record)
	if err != nil || request.Record.SignatureBase64 != "" || !bytes.Equal(message, []byte(request.Message)) {
		return fmt.Errorf("ownership request does not match its canonical declaration")
	}
	signer, err := loadEd25519KeyPair(*keyPath)
	if err != nil {
		return err
	}
	if signer.PublicKey.String() != request.Record.OwnerPublicKey {
		return fmt.Errorf("this wallet did not create the ownership request")
	}
	signature, err := structure.SignMessage(signer.PrivateKey, message)
	if err != nil {
		return err
	}
	request.Record.SignatureBase64 = base64.StdEncoding.EncodeToString(signature[:])
	if err := posnode.VerifyNodeOwnership(request.Record, request.Record.NodePeerID, request.Record.ChainIdentityHash); err != nil {
		return err
	}
	if err := writeNewNodeSignature(*out, request.Record); err != nil {
		return err
	}
	fmt.Printf("Signed node ownership: wallet T%s, peer %s, chain %s\n", request.Record.OwnerPublicKey, request.Record.NodePeerID, request.Record.ChainIdentityHash)
	return nil
}

func validateNodeLoginChallenge(challenge nodeLoginChallenge, owner string, now time.Time) error {
	if !challenge.Configured || challenge.OwnerPublicKey != owner || len(challenge.Message) > 4096 {
		return fmt.Errorf("node login request is not for this creating wallet")
	}
	public, err := structure.PublicKeyFromBase58(owner)
	if err != nil || public.String() != owner || !utils.ValidEd25519OwnershipPublicKey(public[:]) {
		return fmt.Errorf("node login owner is not a canonical non-small-order Ed25519 public key")
	}
	lines := strings.Split(challenge.Message, "\n")
	if len(lines) != 9 || lines[0] != "superfast.nodeconsole.owner-login.v1" || lines[8] != "" {
		return fmt.Errorf("invalid node login signing domain or message format")
	}
	keys := []string{"origin", "node_id", "node_identity", "owner_public_key", "challenge_id", "nonce", "expires_at"}
	values := make(map[string]string, len(keys))
	for i, name := range keys {
		prefix := name + ": "
		if !strings.HasPrefix(lines[i+1], prefix) {
			return fmt.Errorf("invalid node login field order")
		}
		value := strings.TrimPrefix(lines[i+1], prefix)
		if value == "" || value != strings.TrimSpace(value) || strings.IndexFunc(value, unicode.IsControl) >= 0 {
			return fmt.Errorf("invalid node login field")
		}
		values[name] = value
	}
	if values["node_id"] != challenge.NodeID || len(challenge.NodeID) > 128 || values["owner_public_key"] != owner || values["challenge_id"] != challenge.ChallengeID || values["expires_at"] != challenge.ExpiresAt {
		return fmt.Errorf("node login metadata does not match signed message")
	}
	identity, err := structure.HashFromBase58(values["node_identity"])
	if err != nil || identity.IsZero() || identity.String() != values["node_identity"] {
		return fmt.Errorf("invalid node chain identity")
	}
	decodedID, err := hex.DecodeString(challenge.ChallengeID)
	if err != nil || len(decodedID) != 32 || hex.EncodeToString(decodedID) != challenge.ChallengeID {
		return fmt.Errorf("invalid node login challenge id")
	}
	nonce, err := base64.RawURLEncoding.Strict().DecodeString(values["nonce"])
	if err != nil || len(nonce) != 32 || base64.RawURLEncoding.EncodeToString(nonce) != values["nonce"] {
		return fmt.Errorf("invalid node login nonce")
	}
	origin, err := url.Parse(values["origin"])
	if err != nil || (origin.Scheme != "http" && origin.Scheme != "https") || origin.Host == "" || origin.User != nil || origin.Path != "" || origin.RawQuery != "" || origin.Fragment != "" {
		return fmt.Errorf("invalid node management origin")
	}
	expires, err := time.Parse(time.RFC3339, challenge.ExpiresAt)
	if err != nil || !now.Before(expires) || expires.After(now.Add(2*time.Minute)) {
		return fmt.Errorf("node login request is expired or has an excessive lifetime")
	}
	return nil
}

func runSignNodeLogin(args []string) error {
	flags := flag.NewFlagSet("sign-node-login", flag.ContinueOnError)
	keyPath := flags.String("key", "", "creating wallet local keystore")
	challengePath := flags.String("challenge", "", "downloaded public login request")
	out := flags.String("out", "", "new public login signature JSON")
	if err := flags.Parse(args); err != nil {
		return err
	}
	var challenge nodeLoginChallenge
	if err := readNodePublicJSON(*challengePath, &challenge); err != nil {
		return err
	}
	signer, err := loadEd25519KeyPair(*keyPath)
	if err != nil {
		return err
	}
	if err := validateNodeLoginChallenge(challenge, signer.PublicKey.String(), time.Now()); err != nil {
		return err
	}
	signature, err := structure.SignMessage(signer.PrivateKey, []byte(challenge.Message))
	if err != nil {
		return err
	}
	if err := writeNewNodeSignature(*out, struct {
		ChallengeID     string `json:"challenge_id"`
		SignatureBase64 string `json:"signature_base64"`
	}{challenge.ChallengeID, base64.StdEncoding.EncodeToString(signature[:])}); err != nil {
		return err
	}
	fmt.Printf("Signed node login: wallet T%s, node %s, expires %s\n", signer.PublicKey.String(), challenge.NodeID, challenge.ExpiresAt)
	return nil
}
