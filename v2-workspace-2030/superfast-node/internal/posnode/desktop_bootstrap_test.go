package posnode

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"superfast-node/rpc"
	"superfast-node/structure"
)

func TestDesktopSequentialBootstrapUsesOneStakerAndAuthenticatesGenesis(t *testing.T) {
	root := t.TempDir()
	owner := mustStructureKeyPair("synthetic-desktop-shared-staker")
	var nodes []DesktopBootstrapNode
	var ticket *DesktopBootstrapTicket
	for i := 0; i < 4; i++ {
		node, err := createDesktopBootstrapNode(DesktopBootstrapRequest{Directory: filepath.Join(root, string(rune('a'+i))), Name: "Sequential node", StakerPublicKey: owner.PublicKey.String(), RPCPort: 21000 + i, P2PPort: 22000 + i, Ticket: ticket})
		if err != nil {
			t.Fatal(err)
		}
		nodes = append(nodes, node)
		ticket = &nodes[0].Ticket
		c, err := loadNodeConfig(node.Profile.ConfigPath)
		if err != nil {
			t.Fatal(err)
		}
		if !c.bootstrapCoordinatorOnly() {
			t.Fatal("premature validator")
		}
		if _, err := os.Stat(c.DataPath); !os.IsNotExist(err) {
			t.Fatal("ledger created")
		}
	}
	c, err := loadNodeConfig(nodes[0].Profile.ConfigPath)
	if err != nil {
		t.Fatal(err)
	}
	coordinator, err := newBootstrapCoordinator(c, testBootstrapLogger())
	if err != nil {
		t.Fatal(err)
	}
	regs := make([]rpc.BootstrapValidatorRegistrationRequest, 0, 4)
	for i, node := range nodes {
		c, err := loadNodeConfig(node.Profile.ConfigPath)
		if err != nil {
			t.Fatal(err)
		}
		r, err := desktopBootstrapRegistration(c, 1234567890+int64(i))
		if err != nil {
			t.Fatal(err)
		}
		sig, err := owner.Sign(bootstrapRegistrationSignBytes(r))
		if err != nil {
			t.Fatal(err)
		}
		r.StakerSignature = sig.String()
		if _, err := verifyDesktopBootstrapRegistration(c, r); err != nil {
			t.Fatal(err)
		}
		bad := r
		bad.StakeLamports++
		if _, err := verifyDesktopBootstrapRegistration(c, bad); err == nil {
			t.Fatal("altered amount accepted")
		}
		outcome, err := coordinator.BootstrapRegisterValidator(context.Background(), r)
		if err != nil {
			t.Fatal(err)
		}
		if outcome.Ready != (i == 3) {
			t.Fatal("wrong readiness")
		}
		regs = append(regs, r)
	}
	manifest, err := coordinator.GetBootstrapManifest(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	changed := manifest
	changed.GenesisHash = structure.PublicKey{}.String()
	if _, err := finalizeDesktopBootstrapNode(DesktopBootstrapRequest{ConfigPath: nodes[0].Profile.ConfigPath, Manifest: &changed, Registrations: regs}); err == nil {
		t.Fatal("forged manifest accepted")
	}
	for _, node := range nodes {
		result, err := finalizeDesktopBootstrapNode(DesktopBootstrapRequest{ConfigPath: node.Profile.ConfigPath, Manifest: &manifest, Registrations: regs})
		if err != nil {
			t.Fatal(err)
		}
		if result.ChainIdentity != manifest.ChainIdentityHash {
			t.Fatal("chain mismatch")
		}
		c, err := loadNodeConfig(node.Profile.ConfigPath)
		if err != nil {
			t.Fatal(err)
		}
		if !c.validatorEnabled() || c.StakerSeed != "" || c.StakerAddress != owner.PublicKey.String() {
			t.Fatal("wrong identity/authority")
		}
		// A disk failure after finalizing one node can safely retry the same proof.
		if _, err := finalizeDesktopBootstrapNode(DesktopBootstrapRequest{ConfigPath: node.Profile.ConfigPath, Manifest: &manifest, Registrations: regs}); err != nil {
			t.Fatal(err)
		}
	}
}

func TestBootstrapRegistryRejectsForgedFrozenManifestAndDuplicateEntries(t *testing.T) {
	c := testBootstrapCoordinatorConfig(t, 1)
	coordinator, err := newBootstrapCoordinator(c, testBootstrapLogger())
	if err != nil {
		t.Fatal(err)
	}
	r := testBootstrapRegistration(t, c, 1)
	if _, err := coordinator.BootstrapRegisterValidator(context.Background(), r); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(c.BootstrapCoordinator.RegistryPath)
	if err != nil {
		t.Fatal(err)
	}
	var registry bootstrapRegistryFile
	if err := json.Unmarshal(raw, &registry); err != nil {
		t.Fatal(err)
	}
	registry.FrozenManifest.GenesisHash = "forged"
	modified, _ := json.Marshal(registry)
	if err := os.WriteFile(c.BootstrapCoordinator.RegistryPath, modified, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := newBootstrapCoordinator(c, testBootstrapLogger()); err == nil {
		t.Fatal("forged registry accepted")
	}
	modified = []byte(strings.Replace(string(raw), `"registrations": [`, `"registrations": [`+mustRegistrationJSON(t, r)+`,`, 1))
	if err := os.WriteFile(c.BootstrapCoordinator.RegistryPath, modified, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := newBootstrapCoordinator(c, testBootstrapLogger()); err == nil {
		t.Fatal("duplicate registry accepted")
	}
}
func mustRegistrationJSON(t *testing.T, r rpc.BootstrapValidatorRegistrationRequest) string {
	t.Helper()
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
