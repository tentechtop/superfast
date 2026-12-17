package posnode

// LocalNodeConfigSummary exposes public configuration and computed chain
// identity to the local console. It never includes signing or wallet secrets.
type LocalNodeConfigSummary struct {
	NodePeerID        string
	OwnerPublicKey    string
	OwnerVerified     bool
	ChainID           string
	ConsensusProtocol string
	GenesisHash       string
	ChainIdentityHash string
	DataPath          string
	RPCEnabled        bool
	RPCListenIP       string
	RPCPort           int
}

// InspectLocalNodeConfig validates exactly as the node does, without opening a
// database, listening on a socket, changing configuration or starting workers.
func InspectLocalNodeConfig(path string) (LocalNodeConfigSummary, error) {
	config, err := loadNodeConfig(path)
	if err != nil {
		return LocalNodeConfigSummary{}, err
	}
	peer, err := localOwnershipPeerID(config)
	if err != nil {
		return LocalNodeConfigSummary{}, err
	}
	owner := ""
	if config.NodeOwner != nil {
		owner = config.NodeOwner.OwnerPublicKey
	}
	return LocalNodeConfigSummary{
		NodePeerID: peer, OwnerPublicKey: owner, OwnerVerified: config.NodeOwner != nil,
		ChainID: config.ChainID, ConsensusProtocol: config.ConsensusProtocol,
		GenesisHash: config.GenesisHash, ChainIdentityHash: config.ChainIdentityHash,
		DataPath: config.DataPath, RPCEnabled: config.RPCEnabled,
		RPCListenIP: config.RPCListenIP, RPCPort: config.RPCPort,
	}, nil
}
