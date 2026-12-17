package posnode

import (
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"superfast-node/consensus"
	"testing"
)

func TestConstructorRejectsLegacyRuntimeBeforeOpeningResources(t *testing.T) {
	tests := []struct {
		name   string
		config nodeConfig
	}{
		{name: "omitted"},
		{name: "old protocol", config: nodeConfig{ConsensusProtocol: "legacy"}},
		{name: "elder recovery", config: nodeConfig{ConsensusProtocol: consensus.HotStuff2Protocol, EmergencyRecovery: emergencyRecoveryConfig{Enabled: true}}},
		{name: "old signer fault", config: nodeConfig{ConsensusProtocol: consensus.HotStuff2Protocol, FaultInjection: faultInjectionConfig{DoubleVoteOnce: true}}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.config.DataPath = filepath.Join(t.TempDir(), "must-not-open")
			node, err := newPosNode(tt.config, slog.New(slog.NewTextHandler(io.Discard, nil)))
			if err == nil || node != nil {
				t.Fatal("constructed a retired runtime")
			}
			if _, err := os.Stat(tt.config.DataPath); !os.IsNotExist(err) {
				t.Fatalf("constructor touched data path before rejecting protocol: %v", err)
			}
		})
	}
}
