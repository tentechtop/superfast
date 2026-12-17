package posnode

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"superfast-node/rpc"
	"superfast-node/structure"
)

func desktopGenesisTestOptions(t *testing.T) (DesktopGenesisOptions, structure.SuperfastKeyPair) {
	t.Helper()
	seed, err := randomDesktopSeed()
	if err != nil {
		t.Fatal(err)
	}
	owner, err := keyPairFromSeed(seed)
	if err != nil {
		t.Fatal(err)
	}
	return DesktopGenesisOptions{Name: "桌面新网络", OwnerPublicKey: owner.PublicKey.String(), RPCPorts: []int{32131, 32132, 32133, 32134}, P2PPorts: []int{32231, 32232, 32233, 32234}}, owner
}

func TestDesktopGenesisTemplateAndSignedCompletion(t *testing.T) {
	options, owner := desktopGenesisTestOptions(t)
	directory := filepath.Join(t.TempDir(), "新链 带空格")
	network, err := CreateDesktopGenesis(directory, options)
	if err != nil {
		t.Fatal(err)
	}
	if len(network.Nodes) != 4 || len(network.Ownership) != 4 || !strings.HasPrefix(network.ChainID, "superfast-stage-") {
		t.Fatal("invalid generated network")
	}
	var manifest rpc.BootstrapManifestResult
	public, err := os.ReadFile(network.ManifestPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(public, &manifest); err != nil {
		t.Fatal(err)
	}
	if len(manifest.BootstrapPeers) != 4 || manifest.ChainIdentityHash != network.ChainIdentity || manifest.Genesis.TreasuryAddress != desktopGenesisTreasury {
		t.Fatal("manifest did not pin genesis")
	}
	if strings.Contains(string(public), "seed") || strings.Contains(string(public), "private") {
		t.Fatal("public export contains private fields")
	}
	for i, profile := range network.Nodes {
		config, err := loadNodeConfig(profile.ConfigPath)
		if err != nil {
			t.Fatal(err)
		}
		if config.Genesis.InitialSupplyLamports != structure.StageGenesisSupplyLamports || config.EconomicPolicy != structure.DefaultStageEconomicPolicy() || config.ConsensusPolicy.MultiValidatorThreshold != 4 || config.Production || config.ListenIP != "127.0.0.1" {
			t.Fatal("template changed consensus/economic or local boundary")
		}
		if config.NodeOwner != nil {
			t.Fatal("draft already bound")
		}
		if _, err := os.Stat(config.DataPath); !os.IsNotExist(err) {
			t.Fatal("preparation opened ledger")
		}
		data, _ := os.ReadFile(profile.ConfigPath)
		for j, other := range network.Nodes {
			if i == j {
				continue
			}
			otherConfig, err := loadNodeConfig(other.ConfigPath)
			if err != nil {
				t.Fatal(err)
			}
			if strings.Contains(string(data), otherConfig.ConsensusSeed) || strings.Contains(string(data), otherConfig.PeerSeed) {
				t.Fatal("another validator's private identity was copied")
			}
		}
		message, err := NodeOwnershipSigningMessage(network.Ownership[i])
		if err != nil {
			t.Fatal(err)
		}
		sig, err := owner.Sign(message)
		if err != nil {
			t.Fatal(err)
		}
		network.Ownership[i].SignatureBase64 = base64.StdEncoding.EncodeToString(sig[:])
	}
	bad := append([]NodeOwnership(nil), network.Ownership...)
	bad[3].NodePeerID = bad[0].NodePeerID
	if err := CompleteDesktopGenesis(directory, bad); err == nil {
		t.Fatal("cross-node proof accepted")
	}
	for _, profile := range network.Nodes {
		c, _ := loadNodeConfig(profile.ConfigPath)
		if c.NodeOwner != nil {
			t.Fatal("partial writes before validation")
		}
	}
	if err := CompleteDesktopGenesis(directory, network.Ownership); err != nil {
		t.Fatal(err)
	}
	if err := CompleteDesktopGenesis(directory, network.Ownership); err != nil {
		t.Fatalf("same proof retry failed: %v", err)
	}
	for _, profile := range network.Nodes {
		c, err := loadNodeConfig(profile.ConfigPath)
		if err != nil || c.NodeOwner == nil || c.ChainIdentityHash != network.ChainIdentity {
			t.Fatalf("ownership binding changed chain: %v", err)
		}
	}
	before, _ := os.ReadFile(network.Nodes[0].ConfigPath)
	if _, err := CreateDesktopGenesis(directory, options); err == nil {
		t.Fatal("existing directory overwritten")
	}
	after, _ := os.ReadFile(network.Nodes[0].ConfigPath)
	if string(before) != string(after) {
		t.Fatal("old node modified")
	}
}

func TestDesktopGenesisRejectsIncompleteAndAmbiguousInputs(t *testing.T) {
	options, _ := desktopGenesisTestOptions(t)
	root := t.TempDir()
	for _, mutate := range []func(*DesktopGenesisOptions){
		func(o *DesktopGenesisOptions) { o.P2PPorts[0] = o.RPCPorts[0] },
		func(o *DesktopGenesisOptions) { o.RPCPorts = o.RPCPorts[:1] },
		func(o *DesktopGenesisOptions) { o.OwnerPublicKey = "11111111111111111111111111111111" },
		func(o *DesktopGenesisOptions) { o.Name = "bad\nnetwork" },
	} {
		input := options
		input.RPCPorts = append([]int(nil), options.RPCPorts...)
		input.P2PPorts = append([]int(nil), options.P2PPorts...)
		mutate(&input)
		path := filepath.Join(root, "rejected")
		if _, err := CreateDesktopGenesis(path, input); err == nil {
			t.Fatal("unsafe input accepted")
		}
		if _, err := os.Stat(path); !os.IsNotExist(err) {
			t.Fatal("invalid input created destination")
		}
	}
	for _, raw := range []string{`{"name":"a","name":"b"}`, `{"name":"a","treasury_address":"replacement"}`} {
		path := filepath.Join(root, "options.json")
		if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := ReadDesktopGenesisOptions(path); err == nil {
			t.Fatal("unknown/duplicate field accepted")
		}
	}
}
