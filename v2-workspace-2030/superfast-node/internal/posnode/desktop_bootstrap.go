package posnode

// The desktop cold-start workflow prepares exactly one identity at a time.
// Before the signed committee is frozen, coordinator-only nodes have no ledger
// and cannot produce blocks. No wallet secret is accepted by this interface.
import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"time"

	"superfast-node/consensus"
	"superfast-node/internal/strictjson"
	"superfast-node/rpc"
	"superfast-node/structure"
)

const desktopBootstrapFormat = "superfast.bootstrap.connection.v1"

type DesktopBootstrapTicket struct {
	Format         string                      `json:"format"`
	CoordinatorRPC string                      `json:"coordinatorRPC"`
	Template       rpc.BootstrapManifestResult `json:"template"`
}

type DesktopBootstrapRequest struct {
	Action          string                                      `json:"action"`
	Directory       string                                      `json:"directory,omitempty"`
	ConfigPath      string                                      `json:"configPath,omitempty"`
	Name            string                                      `json:"name,omitempty"`
	StakerPublicKey string                                      `json:"stakerPublicKey,omitempty"`
	RPCPort         int                                         `json:"rpcPort,omitempty"`
	P2PPort         int                                         `json:"p2pPort,omitempty"`
	Ticket          *DesktopBootstrapTicket                     `json:"ticket,omitempty"`
	Registration    *rpc.BootstrapValidatorRegistrationRequest  `json:"registration,omitempty"`
	Registrations   []rpc.BootstrapValidatorRegistrationRequest `json:"registrations,omitempty"`
	Manifest        *rpc.BootstrapManifestResult                `json:"manifest,omitempty"`
}

type DesktopBootstrapNode struct {
	Profile            DesktopProfile         `json:"profile"`
	PeerID             string                 `json:"peerID"`
	ValidatorPublicKey string                 `json:"validatorPublicKey"`
	ConsensusPublicKey string                 `json:"consensusPublicKey"`
	Ticket             DesktopBootstrapTicket `json:"ticket"`
}

func DesktopBootstrapFromFile(path string) (any, error) {
	data, err := readNodeConfigBytes(path)
	if err != nil {
		return nil, err
	}
	var r DesktopBootstrapRequest
	if err := strictjson.Decode(data, &r); err != nil {
		return nil, err
	}
	switch r.Action {
	case "create":
		return createDesktopBootstrapNode(r)
	case "registration":
		config, err := loadNodeConfig(r.ConfigPath)
		if err != nil {
			return nil, err
		}
		if !config.bootstrapCoordinatorOnly() {
			return nil, fmt.Errorf("node is not awaiting genesis")
		}
		return desktopBootstrapRegistration(config, time.Now().UnixMilli())
	case "verify":
		config, err := loadNodeConfig(r.ConfigPath)
		if err != nil {
			return nil, err
		}
		if r.Registration == nil {
			return nil, fmt.Errorf("registration required")
		}
		return verifyDesktopBootstrapRegistration(config, *r.Registration)
	case "finalize":
		return finalizeDesktopBootstrapNode(r)
	default:
		return nil, fmt.Errorf("unknown desktop bootstrap operation")
	}
}

func createDesktopBootstrapNode(r DesktopBootstrapRequest) (DesktopBootstrapNode, error) {
	var result DesktopBootstrapNode
	if !filepath.IsAbs(r.Directory) || filepath.Dir(r.Directory) == r.Directory {
		return result, fmt.Errorf("new absolute node directory required")
	}
	if err := validateBootstrapText(strings.TrimSpace(r.Name), 1, 128, "name"); err != nil {
		return result, err
	}
	if r.RPCPort < 1024 || r.RPCPort > 65535 || r.P2PPort < 1024 || r.P2PPort > 65535 || r.RPCPort == r.P2PPort {
		return result, fmt.Errorf("invalid local ports")
	}
	staker, err := structure.PublicKeyFromBase58(r.StakerPublicKey)
	if err != nil || staker.String() != r.StakerPublicKey {
		return result, fmt.Errorf("invalid staker public key")
	}
	disabled, enabled := false, true
	c := nodeConfig{NodeMode: "fullnode", Environment: "stage", NodeName: strings.TrimSpace(r.Name), DataPath: filepath.Join(r.Directory, "data"),
		ConsensusProtocol: consensus.HotStuff2Protocol, HotStuff2DelayMillis: 50, HotStuff2ViewTimeoutMillis: 1000,
		ListenIP: "127.0.0.1", ListenPort: r.P2PPort, AdvertisedIP: "127.0.0.1", AdvertisedPort: r.P2PPort, Network: "tcp", RPCEnabled: true, RPCListenIP: "127.0.0.1", RPCPort: r.RPCPort, AllowInsecureP2P: &disabled,
		StakerAddress: r.StakerPublicKey, ValidatorEnabled: &disabled, ConsensusEnabled: &disabled, StakeLamports: 100_000_000,
		NodeFeatures:         nodeFeaturesConfig{BootnodeEnabled: &enabled, WalletPairingEnabled: &disabled},
		BootstrapCoordinator: bootstrapCoordinatorConfig{Enabled: true, MinValidators: 4, FaultTolerance: 1, GenesisStartDelayMillis: 5000, RegistryPath: filepath.Join(r.Directory, "bootstrap-registry.json")},
		SlotMillis:           400, EpochSlots: 8, FinalityDepth: 1, TurbineFanout: 2, TransactionLeaderForwardSlots: 32, GenesisStartMs: time.Now().UnixMilli(),
		ConsensusPolicy: consensusPolicyConfig{MultiValidatorThreshold: 4}, EconomicPolicy: structure.DefaultStageEconomicPolicy(),
	}
	for _, dst := range []*string{&c.PeerSeed, &c.ValidatorSeed, &c.ConsensusSeed} {
		*dst, err = randomDesktopSeed()
		if err != nil {
			return result, err
		}
	}
	peer, err := PeerIDFromSeed(c.PeerSeed)
	if err != nil {
		return result, err
	}
	validator, err := keyPairFromSeed(c.ValidatorSeed)
	if err != nil {
		return result, err
	}
	key, err := keyPairFromSeed(c.ConsensusSeed)
	if err != nil {
		return result, err
	}
	bls, err := genesisBLSPublicKey("", c.ConsensusSeed)
	if err != nil {
		return result, err
	}
	rpcURL := fmt.Sprintf("http://127.0.0.1:%d/", r.RPCPort)
	if r.Ticket == nil {
		suffix, err := randomDesktopSeed()
		if err != nil {
			return result, err
		}
		c.ChainID = "superfast-stage-" + time.Now().UTC().Format("20060102-150405") + "-" + suffix[:16]
		// This public placeholder determines the discovery network only. It is never
		// opened as a ledger or accepted as a final four-validator committee.
		c.Genesis = genesisConfig{InitialSupplyLamports: 10_000_000_000_000_000_000, TreasuryAddress: desktopGenesisTreasury, InitialValidators: []genesisValidatorConfig{{StakerAddress: r.StakerPublicKey, ValidatorAddress: validator.PublicKey.String(), ConsensusPublicKey: key.PublicKey.String(), BLSPublicKeyBase64: base64.StdEncoding.EncodeToString(bls), PeerID: peer, StakeLamports: 100_000_000, CommissionBps: 500}}}
	} else {
		if r.Ticket.Format != desktopBootstrapFormat {
			return result, fmt.Errorf("unsupported connection ticket")
		}
		c, err = applyBootstrapManifest(c, r.Ticket.Template)
		if err != nil {
			return result, err
		}
		if !strings.HasPrefix(c.ChainID, "superfast-stage-") || c.Genesis.TreasuryAddress != desktopGenesisTreasury || c.ConsensusPolicy.MultiValidatorThreshold != 4 || c.EconomicPolicy != structure.DefaultStageEconomicPolicy().Normalize() {
			return result, fmt.Errorf("connection template policy mismatch")
		}
		if len(c.Genesis.InitialValidators) != 1 || c.Genesis.InitialValidators[0].StakerAddress != r.StakerPublicKey || len(c.BootstrapPeers) != 1 || c.BootstrapPeers[0].IP != "127.0.0.1" || r.Ticket.CoordinatorRPC == "" {
			return result, fmt.Errorf("local connection template mismatch")
		}
	}
	path := filepath.Join(r.Directory, "node.json")
	if c.DataRootPath != "" {
		c.DataPath = c.DataRootPath
		c.DataRootPath = ""
	}
	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return result, err
	}
	normalized, err := decodeNodeConfig(data, path)
	if err != nil {
		return result, err
	}
	if err := validateStartupProtocol(normalized); err != nil {
		return result, err
	}
	if !normalized.bootstrapCoordinatorOnly() {
		return result, fmt.Errorf("pre-genesis node must not execute a ledger")
	}
	if r.Ticket == nil {
		first := normalized
		first.BootstrapPeers = []peerConfig{{PeerID: peer, IP: "127.0.0.1", Port: r.P2PPort, Network: "tcp", Role: "bootnode", RPCURL: rpcURL}}
		manifest, err := bootstrapManifestFromConfig(first, true, 1, 4)
		if err != nil {
			return result, err
		}
		result.Ticket = DesktopBootstrapTicket{Format: desktopBootstrapFormat, CoordinatorRPC: rpcURL, Template: manifest}
	} else {
		result.Ticket = *r.Ticket
	}
	if err := os.Mkdir(r.Directory, 0700); err != nil {
		return result, err
	}
	if err := os.WriteFile(path, append(data, '\n'), 0600); err != nil {
		return result, err
	}
	logs, err := normalized.Logging.Resolve(normalized.DataPath)
	if err != nil {
		return result, err
	}
	result.Profile = DesktopProfile{Name: c.NodeName, RPC: rpcURL, ChainID: normalized.ChainID, ChainIdentity: normalized.ChainIdentityHash, ConfigPath: path, LogsDirectory: logs.Directory}
	result.PeerID, result.ValidatorPublicKey, result.ConsensusPublicKey = peer, validator.PublicKey.String(), key.PublicKey.String()
	return result, nil
}

func desktopBootstrapRegistration(c nodeConfig, at int64) (rpc.BootstrapValidatorRegistrationRequest, error) {
	enabled := true
	c.ValidatorEnabled = &enabled
	keys, err := loadLocalValidatorKeyPairs(c)
	if err != nil {
		return rpc.BootstrapValidatorRegistrationRequest{}, err
	}
	peer, err := localOwnershipPeerID(c)
	if err != nil {
		return rpc.BootstrapValidatorRegistrationRequest{}, err
	}
	r := rpc.BootstrapValidatorRegistrationRequest{ChainID: c.ChainID, NodeName: c.NodeName, PeerID: peer, AdvertisedIP: c.AdvertisedIP, AdvertisedPort: c.AdvertisedPort, Network: "tcp", StakerAddress: keys.stakerAddress.String(), ValidatorAddress: keys.validator.PublicKey.String(), ConsensusPublicKey: keys.consensus.PublicKey.String(), BLSPublicKeyBase64: base64.StdEncoding.EncodeToString(keys.bls.PublicKey), StakeLamports: 100_000_000, CommissionBps: 500, RegisteredAtUnixMilli: at}
	sig, err := keys.consensus.Sign(bootstrapRegistrationSignBytes(r))
	r.Signature = sig.String()
	return r, err
}

func verifyDesktopBootstrapRegistration(c nodeConfig, r rpc.BootstrapValidatorRegistrationRequest) (rpc.BootstrapValidatorRegistrationRequest, error) {
	normalized, err := normalizeBootstrapRegistration(r, c.ChainID)
	if err != nil {
		return normalized, err
	}
	expected, err := desktopBootstrapRegistration(c, r.RegisteredAtUnixMilli)
	if err != nil {
		return normalized, err
	}
	expected.StakerSignature = r.StakerSignature
	if expected != normalized {
		return normalized, fmt.Errorf("signed registration does not match local node")
	}
	return normalized, nil
}

func finalizeDesktopBootstrapNode(r DesktopBootstrapRequest) (DesktopProfile, error) {
	var result DesktopProfile
	data, err := readNodeConfigBytes(r.ConfigPath)
	if err != nil {
		return result, err
	}
	c, err := decodeNodeConfig(data, r.ConfigPath)
	if err != nil {
		return result, err
	}
	if r.Manifest == nil || !r.Manifest.Ready || r.Manifest.ChainID != c.ChainID || r.Manifest.MinValidators != 4 || r.Manifest.ValidatorCount != 4 || len(r.Registrations) != 4 {
		return result, fmt.Errorf("four verified registrations and frozen manifest required")
	}
	if len(c.StakerSeed) > 0 || c.StakerKeyPath != "" || c.NodeOwner != nil {
		return result, fmt.Errorf("cannot adopt existing wallet or ownership")
	}
	if !c.bootstrapCoordinatorOnly() && c.ChainIdentityHash != r.Manifest.ChainIdentityHash {
		return result, fmt.Errorf("node is not awaiting this genesis")
	}
	// Rebuild from signed registrations and pinned policy. An untrusted public
	// manifest cannot substitute a committee, economics, amount or endpoint.
	check := &bootstrapCoordinator{config: c, registrations: make(map[string]rpc.BootstrapValidatorRegistrationRequest)}
	local := false
	for _, request := range r.Registrations {
		reg, err := normalizeBootstrapRegistration(request, c.ChainID)
		if err != nil {
			return result, err
		}
		if reg.StakerAddress != c.StakerAddress || reg.StakeLamports != 100_000_000 || reg.CommissionBps != 500 || reg.AdvertisedIP != "127.0.0.1" {
			return result, fmt.Errorf("bootstrap stake policy mismatch")
		}
		if _, exists := check.registrations[reg.PeerID]; exists {
			return result, fmt.Errorf("duplicate registration")
		}
		if err := check.ensureRegistrationUniqueLocked(reg); err != nil {
			return result, err
		}
		check.registrations[reg.PeerID] = reg
		if reg.PeerID == mustRawKeyPair(c.PeerSeed).peerID {
			if _, err := verifyDesktopBootstrapRegistration(c, reg); err != nil {
				return result, err
			}
			local = true
		}
	}
	if !local {
		return result, fmt.Errorf("local node missing from signed committee")
	}
	enabled := true
	c.ValidatorEnabled = &enabled
	c.ConsensusEnabled = &enabled
	c.BootstrapCoordinator = bootstrapCoordinatorConfig{}
	joined, err := applyBootstrapManifest(c, *r.Manifest)
	if err != nil {
		return result, err
	}
	// Use the coordinator builder with the frozen time to authenticate all other
	// manifest fields, including treasury, supply and the eight-purpose budget.
	public := c
	public.GenesisStartMs = r.Manifest.GenesisStartUnixMilli
	public.Genesis.InitialValidators = nil
	public.BootstrapPeers = nil
	for _, reg := range check.sortedRegistrationsLocked() {
		public.Genesis.InitialValidators = append(public.Genesis.InitialValidators, genesisValidatorConfig{StakerAddress: reg.StakerAddress, ValidatorAddress: reg.ValidatorAddress, ConsensusPublicKey: reg.ConsensusPublicKey, BLSPublicKeyBase64: reg.BLSPublicKeyBase64, PeerID: reg.PeerID, StakeLamports: reg.StakeLamports, CommissionBps: reg.CommissionBps})
		public.BootstrapPeers = append(public.BootstrapPeers, peerConfig{PeerID: reg.PeerID, IP: reg.AdvertisedIP, Port: reg.AdvertisedPort, Network: reg.Network, Role: "validator", Capabilities: []string{"validator", "relay", "state_sync", "dht"}})
	}
	public, err = normalizeNodeConfig(public)
	if err != nil {
		return result, err
	}
	expected, err := bootstrapManifestFromConfig(public, true, 4, 4)
	if err != nil {
		return result, err
	}
	if !reflect.DeepEqual(expected, *r.Manifest) {
		return result, fmt.Errorf("manifest differs from signed committee and pinned policy")
	}
	if c.ChainIdentityHash != joined.ChainIdentityHash {
		entries, err := os.ReadDir(c.DataPath)
		if err != nil && !os.IsNotExist(err) {
			return result, err
		}
		for _, entry := range entries {
			if entry.Name() != "logs" || !entry.IsDir() {
				return result, fmt.Errorf("refusing to replace an existing ledger directory")
			}
		}
	}
	var fields map[string]json.RawMessage
	_ = json.Unmarshal(data, &fields)
	updates := map[string]any{"genesis": joined.Genesis, "genesis_start_unix_millis": joined.GenesisStartMs, "bootstrap_peers": joined.BootstrapPeers, "bootstrap_coordinator": bootstrapCoordinatorConfig{}, "validator_enabled": true, "consensus_enabled": true}
	for key, value := range updates {
		fields[key], err = json.Marshal(value)
		if err != nil {
			return result, err
		}
	}
	// Manual field assembly preserves each original RawMessage byte-for-byte,
	// particularly extensions; encoding/json.Marshal would compact its contents.
	keys := make([]string, 0, len(fields))
	for key := range fields {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	var output bytes.Buffer
	output.WriteString("{\n")
	for i, key := range keys {
		if i > 0 {
			output.WriteString(",\n")
		}
		encoded, _ := json.Marshal(key)
		output.Write(encoded)
		output.WriteString(": ")
		output.Write(fields[key])
	}
	output.WriteString("\n}\n")
	if _, err := decodeNodeConfig(output.Bytes(), r.ConfigPath); err != nil {
		return result, err
	}
	info, err := os.Stat(r.ConfigPath)
	if err != nil {
		return result, err
	}
	temp, err := os.CreateTemp(filepath.Dir(r.ConfigPath), ".bootstrap-*.tmp")
	if err != nil {
		return result, err
	}
	defer os.Remove(temp.Name())
	if err := protectOwnershipTemp(temp.Name(), r.ConfigPath, info.Mode()); err != nil {
		temp.Close()
		return result, err
	}
	if _, err = temp.Write(output.Bytes()); err == nil {
		err = temp.Sync()
	}
	closeErr := temp.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		return result, err
	}
	current, err := readNodeConfigBytes(r.ConfigPath)
	if err != nil || !bytes.Equal(current, data) {
		return result, fmt.Errorf("configuration changed during genesis activation")
	}
	if err := replaceOwnershipConfig(temp.Name(), r.ConfigPath, info.Mode()); err != nil {
		return result, err
	}
	logs, err := joined.Logging.Resolve(joined.DataPath)
	if err != nil {
		return result, err
	}
	return DesktopProfile{Name: joined.NodeName, RPC: fmt.Sprintf("http://127.0.0.1:%d/", joined.RPCPort), ChainID: joined.ChainID, ChainIdentity: joined.ChainIdentityHash, ConfigPath: r.ConfigPath, LogsDirectory: logs.Directory}, nil
}
