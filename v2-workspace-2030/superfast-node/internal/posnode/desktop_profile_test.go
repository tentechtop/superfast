package posnode

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"superfast-node/consensus"
	"superfast-node/rpc"
)

func TestDesktopProfilePinsNetworkAndNeverCopiesValidatorKeys(t *testing.T) {
	fixture := newHS2NativeFixture(t)
	var source *posNode
	for _, node := range fixture.nodes {
		source = node
		break
	}
	config := source.config
	peer, err := PeerIDFromSeed(config.PeerSeed)
	if err != nil {
		t.Fatal(err)
	}
	config.BootstrapPeers = []peerConfig{{PeerID: peer, IP: "127.0.0.1", Port: freeNodeAppPort(t), Network: "tcp"}}
	manifest, err := bootstrapManifestFromConfig(config, true, len(config.Genesis.InitialValidators), config.ConsensusPolicy.MultiValidatorThreshold)
	if err != nil {
		t.Fatal(err)
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "peer_seed") || strings.Contains(string(data), "staker_seed") {
		t.Fatal("network export disclosed node keys")
	}
	root := t.TempDir()
	sourcePath := filepath.Join(root, "source-config.json")
	sourceData, err := json.Marshal(config)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(sourcePath, sourceData, 0600); err != nil {
		t.Fatal(err)
	}
	exported, err := ExportDesktopNetwork(sourcePath)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(exported), "peer_seed") || strings.Contains(string(exported), "staker_seed") {
		t.Fatal("selected-node export disclosed seeds")
	}
	var exportedManifest rpc.BootstrapManifestResult
	if err := json.Unmarshal(exported, &exportedManifest); err != nil {
		t.Fatal(err)
	}
	if exportedManifest.ChainIdentityHash != manifest.ChainIdentityHash {
		t.Fatal("selected-node export changed network identity")
	}
	networkPath := filepath.Join(root, "network.json")
	if err := os.WriteFile(networkPath, data, 0600); err != nil {
		t.Fatal(err)
	}
	profileDir := filepath.Join(root, "new-node")
	profile, err := CreateDesktopProfile(networkPath, profileDir, freeNodeAppPort(t), freeNodeAppPort(t))
	if err != nil {
		t.Fatal(err)
	}
	if err := CheckConfig(profile.ConfigPath); err != nil {
		t.Fatal(err)
	}
	created, err := loadNodeConfig(profile.ConfigPath)
	if err != nil {
		t.Fatal(err)
	}
	if created.ChainIdentityHash != config.ChainIdentityHash || created.GenesisHash != config.GenesisHash || created.ConsensusProtocol != consensus.HotStuff2Protocol {
		t.Fatal("desktop changed network identity")
	}
	if created.validatorEnabled() || created.ConsensusSeed != "" || created.StakerSeed != "" || created.ValidatorSeed != "" || created.PeerSeed == config.PeerSeed || created.RPCListenIP != "127.0.0.1" || created.ListenIP != "127.0.0.1" {
		t.Fatal("desktop copied validator authority or opened public listeners")
	}
	if _, err := os.Stat(created.DataPath); !os.IsNotExist(err) {
		t.Fatal("profile initialization opened a ledger")
	}
	before, err := os.ReadFile(profile.ConfigPath)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := CreateDesktopProfile(networkPath, profileDir, freeNodeAppPort(t), freeNodeAppPort(t)); err == nil {
		t.Fatal("overwrote an existing profile")
	}
	after, _ := os.ReadFile(profile.ConfigPath)
	if string(before) != string(after) {
		t.Fatal("existing config changed")
	}
	manifest.ChainIdentityHash = "forged"
	forged, _ := json.Marshal(manifest)
	_ = os.WriteFile(networkPath, forged, 0600)
	if _, err := CreateDesktopProfile(networkPath, filepath.Join(root, "forged"), 41001, 41002); err == nil {
		t.Fatal("accepted tampered network identity")
	}
	if path := os.Getenv("SUPERFAST_DESKTOP_TEST_MANIFEST"); path != "" {
		if !strings.Contains(filepath.ToSlash(path), "/tmp/superfast-stage-") {
			t.Fatal("fixture output must be isolated")
		}
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
}
