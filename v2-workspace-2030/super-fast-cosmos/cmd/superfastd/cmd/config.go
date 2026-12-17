package cmd

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	cmtcfg "github.com/cometbft/cometbft/config"
	serverconfig "github.com/cosmos/cosmos-sdk/server/config"
	evmconfig "github.com/cosmos/evm/server/config"
	"github.com/go-viper/mapstructure/v2"
	"github.com/pelletier/go-toml/v2"
)

func decodeStrictTOML(data []byte, target any) error {
	var fields map[string]any
	if err := toml.Unmarshal(data, &fields); err != nil {
		return err
	}
	// The upstream SDK parses this field separately (its struct tag is "-").
	// Only the empty routing table is supported by this isolated local node.
	switch target.(type) {
	case *serverconfig.Config, *evmconfig.Config:
		if grpc, ok := fields["grpc"].(map[string]any); ok {
			if routing, exists := grpc["historical-grpc-address-block-range"]; exists {
				if text, ok := routing.(string); !ok || strings.TrimSpace(text) != "{}" {
					return fmt.Errorf("historical gRPC routing is not supported")
				}
				delete(grpc, "historical-grpc-address-block-range")
			}
		}
	}
	decoder, err := mapstructure.NewDecoder(&mapstructure.DecoderConfig{
		Result: target, TagName: "mapstructure", ErrorUnused: true, WeaklyTypedInput: true,
		DecodeHook: mapstructure.ComposeDecodeHookFunc(mapstructure.StringToTimeDurationHookFunc(), mapstructure.StringToSliceHookFunc(",")),
	})
	if err != nil {
		return err
	}
	return decoder.Decode(fields)
}

func validateConfigFiles(home string) error {
	for _, file := range []struct {
		name   string
		target any
	}{
		{"config.toml", cmtcfg.DefaultConfig()},
		{"app.toml", DefaultServerConfig()},
	} {
		data, err := os.ReadFile(filepath.Join(home, "config", file.name))
		if err != nil {
			return err
		}
		if err := decodeStrictTOML(data, file.target); err != nil {
			return fmt.Errorf("invalid %s: %w", file.name, err)
		}
	}
	return nil
}
