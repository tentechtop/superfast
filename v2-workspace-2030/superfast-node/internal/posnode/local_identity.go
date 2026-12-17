package posnode

import (
	"fmt"
	"strings"
	"superfast-node/structure"
)

// keyMaterialSource 标识密钥来源 + 日志只暴露来源类型避免泄露 seed 或私钥。
func keyMaterialSource(keyPath string, seedText string, enabled bool) string {
	if !enabled {
		return "disabled"
	}
	if strings.TrimSpace(keyPath) != "" {
		return "keystore_file"
	}
	if strings.TrimSpace(seedText) != "" {
		return "config_seed"
	}
	return "missing"
}

// keyMaterialLocation 标识密钥位置 + 用户排查登录材料时只需要位置不需要日志明文。
func keyMaterialLocation(config nodeConfig, keyPath string, seedText string, enabled bool) string {
	if !enabled {
		return ""
	}
	if strings.TrimSpace(keyPath) != "" {
		return strings.TrimSpace(keyPath)
	}
	if strings.TrimSpace(seedText) != "" {
		return config.ConfigPath
	}
	return ""
}

// stakerKeyMaterialSource 标识 staker 来源 + 钱包配对后节点只保存公开地址不保存钱包私钥。
func stakerKeyMaterialSource(config nodeConfig) string {
	if !config.validatorEnabled() {
		return "disabled"
	}
	if strings.TrimSpace(config.StakerKeyPath) != "" || strings.TrimSpace(config.StakerSeed) != "" {
		return keyMaterialSource(config.StakerKeyPath, config.StakerSeed, true)
	}
	if strings.TrimSpace(config.StakerAddress) != "" {
		return "public_address"
	}
	return "missing"
}

// stakerKeyMaterialLocation 标识 staker 位置 + 只输出地址或路径，避免日志出现私钥材料。
func stakerKeyMaterialLocation(config nodeConfig) string {
	if !config.validatorEnabled() {
		return ""
	}
	if strings.TrimSpace(config.StakerKeyPath) != "" || strings.TrimSpace(config.StakerSeed) != "" {
		return keyMaterialLocation(config, config.StakerKeyPath, config.StakerSeed, true)
	}
	return strings.TrimSpace(config.StakerAddress)
}

// loadLocalValidatorKeyPairs 加载本地验证者密钥 + 公网 RPC 节点不应持有共识私钥。
func loadLocalValidatorKeyPairs(config nodeConfig) (localValidatorKeyPairs, error) {
	if !config.validatorEnabled() {
		return localValidatorKeyPairs{}, nil
	}
	stakerKeyPair, stakerAddress, err := loadLocalStakerIdentity(config)
	if err != nil {
		return localValidatorKeyPairs{}, err
	}
	validatorKeyPair, err := loadStructureKeyPair(config.ValidatorSeed, config.ValidatorKeyPath, config, "validator")
	if err != nil {
		return localValidatorKeyPairs{}, err
	}
	consensusKeyPair, err := loadStructureKeyPair(config.ConsensusSeed, config.ConsensusKeyPath, config, "consensus")
	if err != nil {
		return localValidatorKeyPairs{}, err
	}
	blsKeyPair, err := loadBLSKeyPair(config.ConsensusSeed, config.BLSKeyPath, config)
	if err != nil {
		return localValidatorKeyPairs{}, err
	}
	return localValidatorKeyPairs{
		stakerAddress: stakerAddress,
		staker:        stakerKeyPair,
		validator:     validatorKeyPair,
		consensus:     consensusKeyPair,
		bls:           blsKeyPair,
	}, nil
}

// loadLocalStakerIdentity 加载质押控制者身份 + 验证者运行只需 staker 公钥，质押签名留在钱包。
func loadLocalStakerIdentity(config nodeConfig) (structure.SuperfastKeyPair, structure.PublicKey, error) {
	if strings.TrimSpace(config.StakerKeyPath) != "" || strings.TrimSpace(config.StakerSeed) != "" {
		keyPair, err := loadStructureKeyPair(config.StakerSeed, config.StakerKeyPath, config, "staker")
		if err != nil {
			return structure.SuperfastKeyPair{}, structure.PublicKey{}, err
		}
		return keyPair, keyPair.PublicKey, nil
	}
	addressText := strings.TrimSpace(config.StakerAddress)
	if addressText == "" {
		return structure.SuperfastKeyPair{}, structure.PublicKey{}, fmt.Errorf("posnode: staker address is required")
	}
	address, err := structure.PublicKeyFromBase58(addressText)
	if err != nil {
		return structure.SuperfastKeyPair{}, structure.PublicKey{}, fmt.Errorf("posnode: decode staker address: %w", err)
	}
	return structure.SuperfastKeyPair{}, address, nil
}
