package posnode

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode"

	"superfast-node/consensus"
	"superfast-node/internal/strictjson"
	"superfast-node/structure"
	"superfast-node/utils"
)

// DesktopGenesisOptions is a public request, never a wallet or node key file.
// The first desktop template deliberately describes a local four-validator
// network. It cannot change the treasury, economic policy or quorum threshold.
type DesktopGenesisOptions struct {
	Name           string `json:"name"`
	OwnerPublicKey string `json:"ownerPublicKey"`
	RPCPorts       []int  `json:"rpcPorts"`
	P2PPorts       []int  `json:"p2pPorts"`
}

type DesktopGenesis struct {
	Name               string           `json:"name"`
	ChainID            string           `json:"chainID"`
	ChainIdentity      string           `json:"chainIdentity"`
	GenesisHash        string           `json:"genesisHash"`
	GenesisStartMillis int64            `json:"genesisStartMillis"`
	TreasuryPublicKey  string           `json:"treasuryPublicKey"`
	ManifestPath       string           `json:"manifestPath"`
	Directory          string           `json:"directory"`
	Nodes              []DesktopProfile `json:"nodes"`
	Ownership          []NodeOwnership  `json:"ownership"`
}

const desktopGenesisTreasury = "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP"

func randomDesktopSeed() (string, error) {
	var value [32]byte
	if _, err := rand.Read(value[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(value[:]), nil
}

// CreateDesktopGenesis only prepares new files. It opens no ledger/listener and
// reads no existing wallet. Each node receives only its own private identities;
// the shared genesis and exported manifest contain public validator records.
func CreateDesktopGenesis(directory string, options DesktopGenesisOptions) (DesktopGenesis, error) {
	var result DesktopGenesis
	name := strings.TrimSpace(options.Name)
	if !filepath.IsAbs(directory) || filepath.Dir(directory) == directory || name == "" || len([]rune(name)) > 48 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return result, fmt.Errorf("invalid new network directory or name")
	}
	owner, err := structure.PublicKeyFromBase58(options.OwnerPublicKey)
	if err != nil || owner.String() != options.OwnerPublicKey || !utils.ValidEd25519OwnershipPublicKey(owner[:]) {
		return result, fmt.Errorf("invalid network node owner public key")
	}
	if len(options.RPCPorts) != 4 || len(options.P2PPorts) != 4 {
		return result, fmt.Errorf("local template requires four validators")
	}
	ports := map[int]bool{}
	for _, list := range [][]int{options.RPCPorts, options.P2PPorts} {
		for _, port := range list {
			if port < 1024 || port > 65535 || ports[port] {
				return result, fmt.Errorf("invalid or overlapping network ports")
			}
			ports[port] = true
		}
	}
	if _, err := os.Lstat(directory); err == nil || !os.IsNotExist(err) {
		return result, fmt.Errorf("new network directory must not exist")
	}
	suffix, err := randomDesktopSeed()
	if err != nil {
		return result, err
	}
	result = DesktopGenesis{Name: name, ChainID: "superfast-stage-" + time.Now().UTC().Format("20060102-150405") + "-" + suffix[:16], GenesisStartMillis: time.Now().UnixMilli(), TreasuryPublicKey: desktopGenesisTreasury, Directory: directory, ManifestPath: filepath.Join(directory, "network.json")}
	seeds := make([][4]string, 4)
	validators := make([]genesisValidatorConfig, 4)
	peers := make([]peerConfig, 4)
	for i := range seeds {
		for j := range seeds[i] {
			seeds[i][j], err = randomDesktopSeed()
			if err != nil {
				return DesktopGenesis{}, err
			}
		}
		peer, err := PeerIDFromSeed(seeds[i][0])
		if err != nil {
			return DesktopGenesis{}, err
		}
		staker, err := keyPairFromSeed(seeds[i][1])
		if err != nil {
			return DesktopGenesis{}, err
		}
		validator, err := keyPairFromSeed(seeds[i][2])
		if err != nil {
			return DesktopGenesis{}, err
		}
		key, err := keyPairFromSeed(seeds[i][3])
		if err != nil {
			return DesktopGenesis{}, err
		}
		bls, err := genesisBLSPublicKey("", seeds[i][3])
		if err != nil {
			return DesktopGenesis{}, err
		}
		validators[i] = genesisValidatorConfig{StakerAddress: staker.PublicKey.String(), ValidatorAddress: validator.PublicKey.String(), ConsensusPublicKey: key.PublicKey.String(), BLSPublicKeyBase64: base64.StdEncoding.EncodeToString(bls), PeerID: peer, StakeLamports: 100_000_000, CommissionBps: 500}
		peers[i] = peerConfig{PeerID: peer, IP: "127.0.0.1", Port: options.P2PPorts[i], Network: "tcp", Role: "bootnode", Roles: []string{"bootnode"}, Capabilities: []string{"relay", "dht"}, RPCURL: fmt.Sprintf("http://127.0.0.1:%d/", options.RPCPorts[i])}
	}
	// mkdir (not MkdirAll) reserves a fresh destination, never an old chain.
	if err := os.Mkdir(directory, 0700); err != nil {
		return DesktopGenesis{}, err
	}
	disabled, enabled := false, true
	for i := range seeds {
		nodeDir := filepath.Join(directory, fmt.Sprintf("node%d", i+1))
		if err := os.Mkdir(nodeDir, 0700); err != nil {
			return DesktopGenesis{}, err
		}
		others := append([]peerConfig(nil), peers[:i]...)
		others = append(others, peers[i+1:]...)
		config := nodeConfig{
			NodeMode: "fullnode", Environment: "stage", ChainID: result.ChainID, NodeName: fmt.Sprintf("%s · 创世节点 %d", name, i+1), DataPath: filepath.Join(nodeDir, "data"),
			ConsensusProtocol: consensus.HotStuff2Protocol, HotStuff2DelayMillis: 50, HotStuff2ViewTimeoutMillis: 1000,
			ListenIP: "127.0.0.1", ListenPort: options.P2PPorts[i], AdvertisedIP: "127.0.0.1", AdvertisedPort: options.P2PPorts[i], Network: "tcp", RPCEnabled: true, RPCListenIP: "127.0.0.1", RPCPort: options.RPCPorts[i], AllowInsecureP2P: &disabled,
			PeerSeed: seeds[i][0], StakerSeed: seeds[i][1], ValidatorSeed: seeds[i][2], ConsensusSeed: seeds[i][3],
			NodeFeatures: nodeFeaturesConfig{BootnodeEnabled: &enabled, WalletPairingEnabled: &disabled}, ValidatorEnabled: &enabled, ConsensusEnabled: &enabled, StakeLamports: 100_000_000,
			SlotMillis: 400, EpochSlots: 8, FinalityDepth: 1, TurbineFanout: 2, TransactionLeaderForwardSlots: 32, GenesisStartMs: result.GenesisStartMillis,
			ConsensusPolicy: consensusPolicyConfig{MultiValidatorThreshold: 4}, EconomicPolicy: structure.DefaultStageEconomicPolicy(),
			Genesis: genesisConfig{InitialSupplyLamports: 10_000_000_000_000_000_000, TreasuryAddress: desktopGenesisTreasury, InitialValidators: validators}, BootstrapPeers: others,
		}
		path := filepath.Join(nodeDir, "node.json")
		data, err := json.MarshalIndent(config, "", "  ")
		if err != nil {
			return DesktopGenesis{}, err
		}
		normalized, err := decodeNodeConfig(data, path)
		if err != nil {
			return DesktopGenesis{}, err
		}
		if err := validateStartupProtocol(normalized); err != nil {
			return DesktopGenesis{}, err
		}
		if i == 0 {
			result.ChainIdentity, result.GenesisHash = normalized.ChainIdentityHash, normalized.GenesisHash
		} else if result.ChainIdentity != normalized.ChainIdentityHash {
			return DesktopGenesis{}, fmt.Errorf("genesis identity mismatch")
		}
		if err := os.WriteFile(path, append(data, '\n'), 0600); err != nil {
			return DesktopGenesis{}, err
		}
		logging, err := normalized.Logging.Resolve(normalized.DataPath)
		if err != nil {
			return DesktopGenesis{}, err
		}
		result.Nodes = append(result.Nodes, DesktopProfile{Name: config.NodeName, RPC: peers[i].RPCURL, ChainID: result.ChainID, ChainIdentity: result.ChainIdentity, ConfigPath: path, LogsDirectory: logging.Directory})
		record, _, err := PrepareNodeOwnership(path, options.OwnerPublicKey)
		if err != nil {
			return DesktopGenesis{}, err
		}
		result.Ownership = append(result.Ownership, record)
	}
	// Include all four peers in the public invitation, not just the first
	// node's other-three outbound list. This does not change chain identity.
	first, err := loadNodeConfig(result.Nodes[0].ConfigPath)
	if err != nil {
		return DesktopGenesis{}, err
	}
	first.BootstrapPeers = peers
	manifest, err := bootstrapManifestFromConfig(first, true, 4, 4)
	if err != nil {
		return DesktopGenesis{}, err
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return DesktopGenesis{}, err
	}
	if err := os.WriteFile(result.ManifestPath, append(data, '\n'), 0600); err != nil {
		return DesktopGenesis{}, err
	}
	return result, nil
}

// CompleteDesktopGenesis validates every signature before any binding write.
// Retrying the same proof is safe after a partial disk failure.
func CompleteDesktopGenesis(directory string, proofs []NodeOwnership) error {
	if !filepath.IsAbs(directory) || len(proofs) != 4 {
		return fmt.Errorf("four ownership proofs required")
	}
	paths := make([]string, 4)
	for i, proof := range proofs {
		paths[i] = filepath.Join(directory, fmt.Sprintf("node%d", i+1), "node.json")
		config, err := loadNodeConfig(paths[i])
		if err != nil {
			return err
		}
		if err := validateStartupProtocol(config); err != nil {
			return err
		}
		peer, err := localOwnershipPeerID(config)
		if err != nil {
			return err
		}
		if err := VerifyNodeOwnership(proof, peer, config.ChainIdentityHash); err != nil {
			return err
		}
		if i > 0 && (proof.ChainIdentityHash != proofs[0].ChainIdentityHash || proof.OwnerPublicKey != proofs[0].OwnerPublicKey) {
			return fmt.Errorf("network ownership identity mismatch")
		}
		if config.NodeOwner != nil && *config.NodeOwner != proof {
			return fmt.Errorf("existing ownership cannot be replaced")
		}
	}
	for i, path := range paths {
		config, err := loadNodeConfig(path)
		if err != nil {
			return err
		}
		if config.NodeOwner == nil {
			if err := AttachNodeOwnership(path, proofs[i]); err != nil {
				return err
			}
		}
	}
	return nil
}

func ReadDesktopGenesisOptions(path string) (DesktopGenesisOptions, error) {
	var options DesktopGenesisOptions
	data, err := readNodeConfigBytes(path)
	if err != nil {
		return options, err
	}
	err = strictjson.Decode(data, &options)
	return options, err
}

func ReadDesktopGenesisProofs(path string) ([]NodeOwnership, error) {
	var proofs []NodeOwnership
	data, err := readNodeConfigBytes(path)
	if err != nil {
		return nil, err
	}
	err = strictjson.Decode(data, &proofs)
	return proofs, err
}
