package cmd

import (
	"strings"
	"testing"
	"time"
)

func TestPeerTransportBoundaries(t *testing.T) {
	id := strings.Repeat("ab", 20)
	for _, tc := range []struct {
		name, peer    string
		public, valid bool
	}{
		{"local", id + "@127.0.0.1:26656", false, true},
		{"local IPv6", id + "@[::1]:26656", false, true},
		{"remote denied", id + "@192.0.2.1:26656", false, false},
		{"public remote", id + "@192.0.2.1:26656", true, true},
		{"public DNS", id + "@seed.example.org:26656", true, true},
		{"wildcard destination", id + "@0.0.0.0:26656", true, false},
		{"bad ID", "abc@127.0.0.1:26656", false, false},
		{"zero port", id + "@127.0.0.1:0", false, false},
		{"duplicate ID", id + "@127.0.0.1:10001," + id + "@127.0.0.1:10002", false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg := DefaultCometConfig()
			cfg.P2P.PersistentPeers = tc.peer
			if err := validatePeers(cfg, tc.public); (err == nil) != tc.valid {
				t.Fatalf("valid=%v, error=%v", tc.valid, err)
			}
		})
	}
	cfg := DefaultCometConfig()
	cfg.P2P.ListenAddress = "tcp://0.0.0.0:26656"
	if validatePeers(cfg, false) == nil {
		t.Fatal("public bind without opt-in")
	}
	if err := validatePeers(cfg, true); err != nil {
		t.Fatal(err)
	}
}

func TestStateSyncTrust(t *testing.T) {
	cfg := DefaultCometConfig()
	cfg.StateSync.Enable = true
	if validatePeers(cfg, false) == nil {
		t.Fatal("missing trust was accepted")
	}
	cfg.StateSync.RPCServers = []string{"http://127.0.0.1:10001", "http://127.0.0.1:10002"}
	cfg.StateSync.TrustHeight = 12
	cfg.StateSync.TrustHash = strings.Repeat("ab", 32)
	cfg.StateSync.TrustPeriod = 24 * time.Hour
	if err := validatePeers(cfg, false); err != nil {
		t.Fatal(err)
	}
	cfg.StateSync.TrustPeriod = 7 * 24 * time.Hour
	if validatePeers(cfg, false) == nil {
		t.Fatal("trust outlives unbonding")
	}
	cfg.StateSync.TrustPeriod = time.Hour
	cfg.StateSync.RPCServers[1] = cfg.StateSync.RPCServers[0]
	if validatePeers(cfg, false) == nil {
		t.Fatal("one trust provider masquerades as two")
	}
}
