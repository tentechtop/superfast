package posnode

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"superfast-node/structure"
	"superfast-node/utils"
)

func ownershipTestConfig(t *testing.T, peer string) string {
	t.Helper()
	config := minimalNodeConfigForValidation()
	config.ChainID, config.ChainIDExplicit = "superfast-owner-test", true
	config.GenesisStartMs = 1792155076728
	config.PeerSeed = "ownership-test-only-" + peer
	config.Genesis.InitialSupplyLamports = 10_000_000_000_000_000_000
	config.DataPath = filepath.Join(t.TempDir(), "ledger")
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	data = append(data[:len(data)-1], []byte(",\n  \"extensions\": {\"unknown_exact_u64\": 18446744073709551615,\n  \"opaque_test_only_secret\": \"<keep>&literal\\nunchanged\"}\n}\r\n")...)
	path := filepath.Join(t.TempDir(), "node.json")
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

func ownershipTestProof(t *testing.T, path string, owner structure.SuperfastKeyPair) NodeOwnership {
	t.Helper()
	record, message, err := PrepareNodeOwnership(path, owner.PublicKey.String())
	if err != nil {
		t.Fatal(err)
	}
	signature, err := owner.Sign(message)
	if err != nil {
		t.Fatal(err)
	}
	record.SignatureBase64 = base64.StdEncoding.EncodeToString(signature[:])
	return record
}

func TestNodeOwnershipFirstBindingPreservesConfigAndChainIdentity(t *testing.T) {
	path := ownershipTestConfig(t, "first")
	original, _ := os.ReadFile(path)
	before, err := InspectLocalNodeConfig(path)
	if err != nil || before.OwnerVerified || before.OwnerPublicKey != "" || before.NodePeerID == "" {
		t.Fatalf("unowned node must remain runnable but management must fail closed: %v", err)
	}
	owner := mustStructureKeyPair("ownership-test-only-owner")
	record := ownershipTestProof(t, path, owner)
	message, err := NodeOwnershipSigningMessage(record)
	if err != nil || !bytes.HasPrefix(message, []byte(NodeOwnershipDomain+"\nversion=1\n")) || !bytes.HasSuffix(message, []byte("\n")) || bytes.Contains(message, []byte(record.SignatureBase64)) {
		t.Fatal("ownership declaration is not canonical domain-separated UTF-8")
	}
	if err := AttachNodeOwnership(path, record); err != nil {
		t.Fatal(err)
	}
	after, err := InspectLocalNodeConfig(path)
	if err != nil || !after.OwnerVerified || after.OwnerPublicKey != owner.PublicKey.String() || after.NodePeerID != before.NodePeerID || after.ChainIdentityHash != before.ChainIdentityHash || after.GenesisHash != before.GenesisHash || after.DataPath != before.DataPath {
		t.Fatalf("owner binding changed consensus identity or failed verification: %v", err)
	}
	bound, _ := os.ReadFile(path)
	closing := len(bytes.TrimRight(original, " \t\r\n")) - 1
	if !bytes.HasPrefix(bound, original[:closing]) || !bytes.HasSuffix(bound, original[closing:]) {
		t.Fatal("first binding rewrote original config bytes, secrets or exact integers")
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(bound, &fields); err != nil || !bytes.Contains(fields["extensions"], []byte("18446744073709551615")) || !bytes.Contains(bound, []byte("10000000000000000000")) {
		t.Fatal("uint64 config values lost precision during binding")
	}
	if err := AttachNodeOwnership(path, record); !errors.Is(err, ErrNodeOwnershipAlreadyBound) {
		t.Fatalf("same signed declaration replay must not rebind: %v", err)
	}
	other := record
	other.OwnerPublicKey = mustStructureKeyPair("another-owner").PublicKey.String()
	if err := AttachNodeOwnership(path, other); !errors.Is(err, ErrNodeOwnershipAlreadyBound) {
		t.Fatalf("existing ownership was replaceable: %v", err)
	}
	unchanged, _ := os.ReadFile(path)
	if !bytes.Equal(bound, unchanged) {
		t.Fatal("rejected owner replacement changed the config")
	}
	if _, _, err := PrepareNodeOwnership(path, owner.PublicKey.String()); !errors.Is(err, ErrNodeOwnershipAlreadyBound) {
		t.Fatal("prepare issued another ownership declaration for an already-bound node")
	}
}

func TestNodeOwnershipSignedAttacksFailClosed(t *testing.T) {
	owner, attacker := mustStructureKeyPair("ownership-test-owner-a"), mustStructureKeyPair("ownership-test-owner-b")
	for _, attack := range []string{"owner", "node", "chain", "nonce", "version", "signature", "signature-newline", "login-domain", "valid-signed-foreign-node", "valid-signed-foreign-chain"} {
		t.Run(attack, func(t *testing.T) {
			path := ownershipTestConfig(t, attack)
			record := ownershipTestProof(t, path, owner)
			before, _ := os.ReadFile(path)
			switch attack {
			case "owner":
				record.OwnerPublicKey = attacker.PublicKey.String()
			case "node", "valid-signed-foreign-node":
				record.NodePeerID, _ = PeerIDFromSeed("another-test-node")
			case "chain", "valid-signed-foreign-chain":
				hash, _ := structure.NewHash(utils.SHA256([]byte("another-test-chain")))
				record.ChainIdentityHash = hash.String()
			case "nonce":
				record.Nonce = strings.Repeat("ff", 32)
			case "version":
				record.Version++
			case "signature":
				decoded, _ := base64.StdEncoding.DecodeString(record.SignatureBase64)
				decoded[0] ^= 1
				record.SignatureBase64 = base64.StdEncoding.EncodeToString(decoded)
			case "signature-newline":
				record.SignatureBase64 += "\n"
			case "login-domain":
				message, _ := NodeOwnershipSigningMessage(record)
				signature, _ := owner.Sign(append([]byte("superfast.node.login.v1\n"), message...))
				record.SignatureBase64 = base64.StdEncoding.EncodeToString(signature[:])
			}
			if strings.HasPrefix(attack, "valid-signed-") {
				message, err := NodeOwnershipSigningMessage(record)
				if err != nil {
					t.Fatal(err)
				}
				signature, _ := owner.Sign(message)
				record.SignatureBase64 = base64.StdEncoding.EncodeToString(signature[:])
			}
			if err := AttachNodeOwnership(path, record); err == nil {
				t.Fatal("invalid or cross-node/chain wallet declaration granted ownership")
			}
			after, _ := os.ReadFile(path)
			if !bytes.Equal(before, after) {
				t.Fatal("failed signature verification rewrote the unowned config")
			}
		})
	}
}

func TestNodeOwnershipIndependentOwnersAndNoGenesisPrivilege(t *testing.T) {
	ownerA, ownerB := mustStructureKeyPair("owner-independent-a"), mustStructureKeyPair("owner-independent-b")
	pathA, pathB := ownershipTestConfig(t, "independent-a"), ownershipTestConfig(t, "independent-b")
	for index, entry := range []struct {
		path  string
		owner structure.SuperfastKeyPair
	}{{pathA, ownerA}, {pathB, ownerB}} {
		record := ownershipTestProof(t, entry.path, entry.owner)
		if err := AttachNodeOwnership(entry.path, record); err != nil {
			t.Fatalf("node %d ownership: %v", index, err)
		}
	}
	a, _ := InspectLocalNodeConfig(pathA)
	b, _ := InspectLocalNodeConfig(pathB)
	if a.ChainIdentityHash != b.ChainIdentityHash || a.NodePeerID == b.NodePeerID || a.OwnerPublicKey == b.OwnerPublicKey || a.OwnerPublicKey != ownerA.PublicKey.String() || b.OwnerPublicKey != ownerB.PublicKey.String() {
		t.Fatal("same-chain nodes did not retain distinct wallet owners")
	}
	// This config contains genesis/staker/validator test keys, none of which may
	// be guessed as management owner in the absence of a deployment declaration.
	unowned, err := InspectLocalNodeConfig(ownershipTestConfig(t, "genesis-no-privilege"))
	if err != nil || unowned.OwnerVerified || unowned.OwnerPublicKey != "" {
		t.Fatal("genesis or stake identity was promoted to node owner without a signature")
	}
}

func TestNodeOwnershipPresentBadRecordAndTamperingAreRejected(t *testing.T) {
	owner := mustStructureKeyPair("ownership-tamper-test")
	for _, raw := range []string{"null", "{}", `{"version":1}`} {
		path := ownershipTestConfig(t, raw)
		proof := ownershipTestProof(t, path, owner)
		original, _ := os.ReadFile(path)
		closing := len(bytes.TrimRight(original, " \t\r\n")) - 1
		data := append(append([]byte(nil), original[:closing]...), []byte(",\"node_owner\":"+raw+"}")...)
		if err := os.WriteFile(path, data, 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := InspectLocalNodeConfig(path); err == nil {
			t.Fatal("present malformed owner record was treated as unowned/authorized")
		}
		if err := AttachNodeOwnership(path, proof); !errors.Is(err, ErrNodeOwnershipAlreadyBound) {
			t.Fatal("local binder replaced an existing malformed ownership record")
		}
	}
	path := ownershipTestConfig(t, "tamper")
	proof := ownershipTestProof(t, path, owner)
	if err := AttachNodeOwnership(path, proof); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(path)
	data = bytes.Replace(data, []byte(`"peer_seed": "ownership-test-only-tamper"`), []byte(`"peer_seed": "different-node-after-binding"`), 1)
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := InspectLocalNodeConfig(path); err == nil {
		t.Fatal("changed actual peer identity retained old owner permissions")
	}
}

func TestNodeOwnershipConcurrentFirstBindingAndFreshNonce(t *testing.T) {
	path := ownershipTestConfig(t, "race")
	owner := mustStructureKeyPair("owner-race-test")
	first := ownershipTestProof(t, path, owner)
	second := ownershipTestProof(t, path, owner)
	if first.Nonce == second.Nonce {
		t.Fatal("prepare reused the deployment nonce")
	}
	start := make(chan struct{})
	errorsCh := make(chan error, 2)
	var wg sync.WaitGroup
	for _, record := range []NodeOwnership{first, second} {
		wg.Add(1)
		go func(record NodeOwnership) {
			defer wg.Done()
			<-start
			errorsCh <- AttachNodeOwnership(path, record)
		}(record)
	}
	close(start)
	wg.Wait()
	close(errorsCh)
	successes := 0
	for err := range errorsCh {
		if err == nil {
			successes++
		} else if !errors.Is(err, ErrNodeOwnershipAlreadyBound) && !errors.Is(err, ErrNodeOwnershipBindingBusy) {
			t.Fatal(err)
		}
	}
	if successes != 1 {
		t.Fatal("concurrent first binding did not have exactly one winner")
	}
	if summary, err := InspectLocalNodeConfig(path); err != nil || !summary.OwnerVerified || summary.OwnerPublicKey != owner.PublicKey.String() {
		t.Fatal("concurrent binding left an invalid owner")
	}
}

func TestNodeOwnershipUsesActualKeystoreAndRejectsMovingIdentity(t *testing.T) {
	path := ownershipTestConfig(t, "keystore")
	data, _ := os.ReadFile(path)
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(data, &fields); err != nil {
		t.Fatal(err)
	}
	seed := utils.SHA256([]byte("ownership-test-only-actual-peer-keystore"))
	peerPath := writeNodeKeystore(t, `{"private_key_base64":"`+base64.StdEncoding.EncodeToString(seed)+`"}`)
	fields["peer_key_path"], _ = json.Marshal(peerPath)
	var extensions map[string]json.RawMessage
	_ = json.Unmarshal(fields["extensions"], &extensions)
	extensions["peer_id"], _ = json.Marshal("untrusted-self-reported-peer")
	fields["extensions"], _ = json.Marshal(extensions)
	data, _ = json.Marshal(fields)
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	owner := mustStructureKeyPair("owner-actual-keystore")
	record := ownershipTestProof(t, path, owner)
	actual, err := rawKeyPairFromPrivateKey(seed)
	if err != nil || record.NodePeerID != actual.peerID {
		t.Fatal("ownership trusted self-reported peer or ignored the actual peer keystore")
	}
	if err := AttachNodeOwnership(path, record); err != nil {
		t.Fatal(err)
	}
	if summary, err := InspectLocalNodeConfig(path); err != nil || summary.NodePeerID != actual.peerID || !summary.OwnerVerified {
		t.Fatal("keystore-backed ownership could not be independently verified")
	}
	unpinned := ownershipTestConfig(t, "unpinned")
	data, _ = os.ReadFile(unpinned)
	data = bytes.Replace(data, []byte(`"genesis_start_unix_millis": 1792155076728`), []byte(`"genesis_start_unix_millis": 0`), 1)
	if err := os.WriteFile(unpinned, data, 0600); err != nil {
		t.Fatal(err)
	}
	if _, _, err := PrepareNodeOwnership(unpinned, owner.PublicKey.String()); err == nil {
		t.Fatal("prepared a signature against a wall-clock-dependent chain identity")
	}
	if err := AttachNodeOwnership(unpinned, record); err == nil {
		t.Fatal("bound an unstable chain identity")
	}
}

func TestNodeOwnershipCanonicalFieldsRejectAmbiguity(t *testing.T) {
	path := ownershipTestConfig(t, "canonical")
	owner := mustStructureKeyPair("owner-canonical")
	valid := ownershipTestProof(t, path, owner)
	for _, field := range []string{"owner-zero", "owner-prefixed", "owner-newline", "peer-empty", "identity-empty", "nonce-empty", "nonce-uppercase", "nonce-short"} {
		t.Run(field, func(t *testing.T) {
			bad := valid
			switch field {
			case "owner-zero":
				bad.OwnerPublicKey = (structure.PublicKey{}).String()
			case "owner-prefixed":
				bad.OwnerPublicKey = "T" + bad.OwnerPublicKey
			case "owner-newline":
				bad.OwnerPublicKey += "\n"
			case "peer-empty":
				bad.NodePeerID = ""
			case "identity-empty":
				bad.ChainIdentityHash = ""
			case "nonce-empty":
				bad.Nonce = ""
			case "nonce-uppercase":
				bad.Nonce = strings.Repeat("AB", 32)
			case "nonce-short":
				bad.Nonce = "aa"
			}
			if _, err := NodeOwnershipSigningMessage(bad); err == nil {
				t.Fatal("ambiguous or malformed signed declaration field accepted")
			}
		})
	}
}
