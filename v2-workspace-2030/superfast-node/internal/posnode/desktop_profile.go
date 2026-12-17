package posnode

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"superfast-node/consensus"
	"superfast-node/internal/strictjson"
	"superfast-node/rpc"
)

// DesktopProfile contains public metadata only. It never returns identity seeds.
type DesktopProfile struct {
	Name          string `json:"name"`
	RPC           string `json:"rpc"`
	ChainID       string `json:"chainID"`
	ChainIdentity string `json:"chainIdentity"`
	ConfigPath    string `json:"configPath"`
	LogsDirectory string `json:"logsDirectory"`
}

// ExportDesktopNetwork reads a selected configuration but neither opens its
// ledger nor copies its keys. Genesis/validator records are projected as public
// manifest fields by the existing authoritative export path.
func ExportDesktopNetwork(configPath string) ([]byte, error) {
	config, err := loadNodeConfig(configPath)
	if err != nil {
		return nil, err
	}
	if err := validateStartupProtocol(config); err != nil {
		return nil, err
	}
	manifest, err := bootstrapManifestFromConfig(config, true, len(config.Genesis.InitialValidators), config.ConsensusPolicy.MultiValidatorThreshold)
	if err != nil {
		return nil, err
	}
	return json.MarshalIndent(manifest, "", "  ")
}

// CreateDesktopProfile creates a fresh full node from a public network manifest.
// Existing directories are rejected; no wallet or original chain is adopted.
func CreateDesktopProfile(networkPath, directory string, rpcPort, p2pPort int) (DesktopProfile, error) {
	var result DesktopProfile
	if !filepath.IsAbs(directory) || filepath.Dir(directory) == directory {
		return result, fmt.Errorf("desktop profile requires a new absolute directory")
	}
	if rpcPort < 1024 || rpcPort > 65535 || p2pPort < 1024 || p2pPort > 65535 || rpcPort == p2pPort {
		return result, fmt.Errorf("desktop ports must be distinct and within 1024..65535")
	}
	data, err := readNodeConfigBytes(networkPath)
	if err != nil {
		return result, err
	}
	var manifest rpc.BootstrapManifestResult
	if err := strictjson.Decode(data, &manifest); err != nil {
		return result, err
	}
	if manifest.NetworkParameters == nil || manifest.NetworkParameters.Version != 2 || manifest.NetworkParameters.ConsensusProtocol != consensus.HotStuff2Protocol {
		return result, fmt.Errorf("desktop requires a HotStuff-2 public network manifest")
	}
	var seed [32]byte
	if _, err := rand.Read(seed[:]); err != nil {
		return result, err
	}
	configData, err := PrepareFullNodeDeploymentConfig(manifest, FullNodeDeploymentOptions{Name: "superfast Node", DataPath: filepath.Join(directory, "data"), PeerSeed: hex.EncodeToString(seed[:]), P2PPort: p2pPort, RPCPort: rpcPort})
	if err != nil {
		return result, err
	}
	// Desktop first release is local-only. Joining a network still uses the
	// manifest's outbound bootstrap addresses; no public listener is opened.
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(configData, &fields); err != nil {
		return result, err
	}
	fields["listen_ip"] = json.RawMessage(`"127.0.0.1"`)
	configData, err = json.MarshalIndent(fields, "", "  ")
	if err != nil {
		return result, err
	}
	path := filepath.Join(directory, "node.json")
	config, err := decodeNodeConfig(configData, path)
	if err != nil {
		return result, err
	}
	if err := validateStartupProtocol(config); err != nil {
		return result, err
	}
	logging, err := config.Logging.Resolve(config.DataPath)
	if err != nil {
		return result, err
	}
	if err := os.Mkdir(directory, 0700); err != nil {
		return result, err
	}
	if err := os.WriteFile(path, append(configData, '\n'), 0600); err != nil {
		return result, err
	}
	if err := os.WriteFile(filepath.Join(directory, "network.json"), data, 0600); err != nil {
		return result, err
	}
	return DesktopProfile{Name: config.NodeName, RPC: fmt.Sprintf("http://127.0.0.1:%d/", rpcPort), ChainID: config.ChainID, ChainIdentity: config.ChainIdentityHash, ConfigPath: path, LogsDirectory: logging.Directory}, nil
}
