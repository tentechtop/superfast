package posnode

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"superfast-node/structure"
	"superfast-node/utils"
)

const NodeOwnershipVersion uint16 = 1
const NodeOwnershipDomain = "superfast.node.deployment.owner.v1"

var ErrNodeOwnershipAlreadyBound = errors.New("posnode: node ownership is already bound; replacement is forbidden")
var ErrNodeOwnershipBindingBusy = errors.New("posnode: another local ownership binding is in progress")

// NodeOwnership is public deployment evidence, not a wallet keystore. Only the
// wallet that signed this exact node/chain declaration receives management
// authority. Genesis, validator and staker identities grant no implicit rights.
type NodeOwnership struct {
	Version           uint16 `json:"version"`
	OwnerPublicKey    string `json:"owner_public_key"`
	NodePeerID        string `json:"node_peer_id"`
	ChainIdentityHash string `json:"chain_identity_hash"`
	Nonce             string `json:"nonce"`
	SignatureBase64   string `json:"signature_base64"`
}

// NodeOwnershipSigningMessage is canonical UTF-8, with strict Base58/hex fields
// and a final newline. Its domain is separate from login and transaction signing.
// SignatureBase64 is deliberately excluded from the signed declaration.
func NodeOwnershipSigningMessage(record NodeOwnership) ([]byte, error) {
	if record.Version != NodeOwnershipVersion {
		return nil, fmt.Errorf("posnode: unsupported node ownership version")
	}
	owner, err := structure.PublicKeyFromBase58(record.OwnerPublicKey)
	if err != nil || !utils.ValidEd25519OwnershipPublicKey(owner[:]) || owner.String() != record.OwnerPublicKey {
		return nil, fmt.Errorf("posnode: invalid canonical owner public key")
	}
	peer, err := structure.PublicKeyFromBase58(record.NodePeerID)
	if err != nil || peer.IsZero() || peer.String() != record.NodePeerID {
		return nil, fmt.Errorf("posnode: invalid canonical node peer id")
	}
	identity, err := structure.HashFromBase58(record.ChainIdentityHash)
	if err != nil || identity.IsZero() || identity.String() != record.ChainIdentityHash {
		return nil, fmt.Errorf("posnode: invalid canonical chain identity hash")
	}
	nonce, err := hex.DecodeString(record.Nonce)
	if err != nil || len(nonce) != 32 || hex.EncodeToString(nonce) != record.Nonce {
		return nil, fmt.Errorf("posnode: ownership nonce must be 32 bytes of lowercase hex")
	}
	return []byte(fmt.Sprintf("%s\nversion=%d\nowner_public_key=%s\nnode_peer_id=%s\nchain_identity_hash=%s\nnonce=%s\n", NodeOwnershipDomain, record.Version, record.OwnerPublicKey, record.NodePeerID, record.ChainIdentityHash, record.Nonce)), nil
}

func localOwnershipPeerID(config nodeConfig) (string, error) {
	peer, err := loadRawKeyPair(config.PeerSeed, config.PeerKeyPath, config, "peer")
	if err != nil {
		return "", fmt.Errorf("posnode: resolve actual node peer for ownership: %w", err)
	}
	return peer.peerID, nil
}

// PrepareNodeOwnership reads the actual node configuration, derives its peer
// identity and normalized chain identity, and generates a fresh declaration.
// It neither modifies the configuration nor reads any wallet private key.
func PrepareNodeOwnership(configPath, ownerPublicKey string) (NodeOwnership, []byte, error) {
	data, err := readNodeConfigBytes(configPath)
	if err != nil {
		return NodeOwnership{}, nil, err
	}
	if err := ownershipConfigIdentityReady(data); err != nil {
		return NodeOwnership{}, nil, err
	}
	config, err := decodeNodeConfig(data, configPath)
	if err != nil {
		return NodeOwnership{}, nil, err
	}
	if config.NodeOwner != nil {
		return NodeOwnership{}, nil, ErrNodeOwnershipAlreadyBound
	}
	peer, err := localOwnershipPeerID(config)
	if err != nil {
		return NodeOwnership{}, nil, err
	}
	var nonce [32]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return NodeOwnership{}, nil, err
	}
	record := NodeOwnership{Version: NodeOwnershipVersion, OwnerPublicKey: ownerPublicKey, NodePeerID: peer, ChainIdentityHash: config.ChainIdentityHash, Nonce: hex.EncodeToString(nonce[:])}
	message, err := NodeOwnershipSigningMessage(record)
	return record, message, err
}

func ownershipConfigIdentityReady(data []byte) error {
	var inputs struct {
		GenesisStartMs int64 `json:"genesis_start_unix_millis"`
	}
	if err := json.Unmarshal(data, &inputs); err != nil {
		return fmt.Errorf("posnode: invalid ownership configuration")
	}
	if inputs.GenesisStartMs <= 0 {
		return fmt.Errorf("posnode: signed ownership requires a pinned genesis_start_unix_millis")
	}
	return nil
}

// VerifyNodeOwnership requires identities derived by the caller from actual
// local configuration. A peer's self-reported owner or chain is insufficient.
func VerifyNodeOwnership(record NodeOwnership, actualPeerID, actualChainIdentity string) error {
	message, err := NodeOwnershipSigningMessage(record)
	if err != nil {
		return err
	}
	if actualPeerID == "" || actualChainIdentity == "" || record.NodePeerID != actualPeerID || record.ChainIdentityHash != actualChainIdentity {
		return fmt.Errorf("posnode: ownership does not bind the actual node and chain")
	}
	encoded, err := base64.StdEncoding.Strict().DecodeString(record.SignatureBase64)
	if err != nil || len(encoded) != structure.SignatureSize || base64.StdEncoding.EncodeToString(encoded) != record.SignatureBase64 {
		return fmt.Errorf("posnode: invalid ownership signature encoding")
	}
	signature, err := structure.NewSignature(encoded)
	if err != nil {
		return err
	}
	owner, _ := structure.PublicKeyFromBase58(record.OwnerPublicKey)
	if !structure.VerifyMessageSignature(owner, message, signature) {
		return fmt.Errorf("posnode: invalid deployment owner wallet signature")
	}
	return nil
}

// AttachNodeOwnership is a local deployment operation, never an HTTP first-visit
// claim. Any existing node_owner field (even malformed/null) forbids replacement.
// A sidecar lock serializes concurrent CLI bindings, and the signed proof is
// checked against a fresh read before one atomic configuration replacement.
func AttachNodeOwnership(configPath string, record NodeOwnership) error {
	path, err := filepath.Abs(configPath)
	if err != nil {
		return err
	}
	lockPath := path + ".owner-bind.lock"
	lock, err := os.OpenFile(lockPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		if errors.Is(err, os.ErrExist) {
			return ErrNodeOwnershipBindingBusy
		}
		return fmt.Errorf("posnode: lock ownership binding: %w", err)
	}
	defer func() { _ = lock.Close(); _ = os.Remove(lockPath) }()
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("posnode: ownership requires a regular configuration file")
	}
	original, err := readNodeConfigBytes(path)
	if err != nil {
		return err
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(original, &fields); err != nil || fields == nil {
		return fmt.Errorf("posnode: ownership requires a JSON configuration object")
	}
	if _, exists := fields["node_owner"]; exists {
		return ErrNodeOwnershipAlreadyBound
	}
	if err := ownershipConfigIdentityReady(original); err != nil {
		return err
	}
	config, err := decodeNodeConfig(original, path)
	if err != nil {
		return err
	}
	peer, err := localOwnershipPeerID(config)
	if err != nil {
		return err
	}
	if err := VerifyNodeOwnership(record, peer, config.ChainIdentityHash); err != nil {
		return err
	}
	proof, err := json.Marshal(record)
	if err != nil {
		return err
	}
	// Preserve every original byte, including unknown keys, secrets, numeric
	// literals and escapes. Insert only the new public field before the final }.
	closing := len(bytes.TrimRight(original, " \t\r\n")) - 1
	if closing < 0 || original[closing] != '}' {
		return fmt.Errorf("posnode: invalid configuration object ending")
	}
	updated := append([]byte(nil), original[:closing]...)
	if len(fields) != 0 {
		updated = append(updated, ',')
	}
	updated = append(updated, []byte("\n  \"node_owner\": ")...)
	updated = append(updated, proof...)
	updated = append(updated, '\n')
	updated = append(updated, original[closing:]...)
	if !json.Valid(updated) {
		return fmt.Errorf("posnode: invalid ownership configuration insertion")
	}
	temp, err := os.CreateTemp(filepath.Dir(path), ".node-owner-*.tmp")
	if err != nil {
		return err
	}
	tempPath := temp.Name()
	defer func() { _ = temp.Close(); _ = os.Remove(tempPath) }()
	if err := protectOwnershipTemp(tempPath, path, info.Mode()); err != nil {
		return err
	}
	if _, err := temp.Write(updated); err != nil {
		return err
	}
	if err := temp.Sync(); err != nil {
		return err
	}
	if err := temp.Close(); err != nil {
		return err
	}
	current, err := readNodeConfigBytes(path)
	if err != nil || !bytes.Equal(current, original) {
		return fmt.Errorf("posnode: configuration changed while binding ownership")
	}
	return replaceOwnershipConfig(tempPath, path, info.Mode())
}
