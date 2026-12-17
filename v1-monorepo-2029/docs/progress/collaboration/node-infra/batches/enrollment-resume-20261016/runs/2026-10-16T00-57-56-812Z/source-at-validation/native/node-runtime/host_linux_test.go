//go:build linux

package infraruntime

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type events chan Started

func (e events) Write(b []byte) (int, error) {
	var v Started
	if err := json.Unmarshal(b, &v); err != nil {
		return 0, err
	}
	e <- v
	return len(b), nil
}
func config(t *testing.T) Config {
	t.Helper()
	return Config{DataDir: filepath.Join(t.TempDir(), "node"), Listen: "127.0.0.1:0", NetworkID: strings.Repeat("11", 32), ChainIDLE: "01" + strings.Repeat("00", 31), GenesisHash: strings.Repeat("33", 32)}
}
func startHost(t *testing.T, cfg Config) (Started, context.CancelFunc, <-chan error) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	e := make(events, 1)
	done := make(chan error, 1)
	go func() { done <- Run(ctx, cfg, e) }()
	select {
	case event := <-e:
		return event, cancel, done
	case err := <-done:
		t.Fatalf("startup: %v", err)
	case <-time.After(10 * time.Second):
		t.Fatal("startup timeout")
	}
	return Started{}, nil, nil
}
func stopped(t *testing.T, done <-chan error) {
	t.Helper()
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("shutdown timeout")
	}
}

func TestRealHTTPPreservesReadOnlyContractAndCleanRestart(t *testing.T) {
	cfg := config(t)
	event, cancel, done := startHost(t, cfg)
	if event.Event != "infra_started" || event.ChainInitialized || event.Storage.BootSequence != "1" || event.Storage.Recovery != "new" {
		t.Fatal(event)
	}
	client := &http.Client{Timeout: 3 * time.Second}
	for _, tc := range []struct {
		method, path, host string
		code               int
	}{
		{"GET", "/v1/runtime", "", 200}, {"GET", "/health/live", "", 200}, {"GET", "/health/ready", "", 503},
		{"POST", "/v1/transactions", "", 405}, {"GET", "/v1/runtime", "evil.invalid", 400},
	} {
		req, err := http.NewRequest(tc.method, event.Endpoint+tc.path, nil)
		if err != nil {
			t.Fatal(err)
		}
		if tc.host != "" {
			req.Host = tc.host
		}
		resp, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != tc.code {
			t.Fatalf("%s %s: %d %s", tc.method, tc.path, resp.StatusCode, body)
		}
		if tc.path == "/v1/runtime" && tc.code == 200 {
			var v map[string]any
			if err := json.Unmarshal(body, &v); err != nil {
				t.Fatal(err)
			}
			if v["chain"] != nil || v["instanceId"] != event.InstanceID {
				t.Fatalf("invented chain or wrong process %s", body)
			}
			caps, ok := v["capabilities"].(map[string]any)
			if !ok {
				t.Fatal("missing capabilities")
			}
			for k, value := range caps {
				if value != false {
					t.Fatalf("invented %s capability: %v", k, value)
				}
			}
		}
	}
	cancel()
	stopped(t, done)
	if resp, err := client.Get(event.Endpoint + "/health/live"); err == nil {
		resp.Body.Close()
		t.Fatal("listener survived stop")
	}
	second, cancel2, done2 := startHost(t, cfg)
	if second.Storage.StorageID != event.Storage.StorageID || second.Storage.RunID == event.Storage.RunID || second.InstanceID == event.InstanceID || second.Storage.BootSequence != "2" || second.Storage.Recovery != "clean_restart" {
		t.Fatal(second)
	}
	cancel2()
	stopped(t, done2)
}

type failedOutput struct{}

func (failedOutput) Write([]byte) (int, error) { return 0, io.ErrClosedPipe }
func TestStartupOutputFailureReleasesListenerAndKeepsUnclean(t *testing.T) {
	cfg := config(t)
	if err := Run(context.Background(), cfg, failedOutput{}); !errors.Is(err, io.ErrClosedPipe) {
		t.Fatal(err)
	}
	e, cancel, done := startHost(t, cfg)
	if e.Storage.BootSequence != "2" || e.Storage.Recovery != "unclean_restart" {
		t.Fatal(e)
	}
	cancel()
	stopped(t, done)
}

func TestInvalidOrCancelledStartupHasNoDatabaseSideEffects(t *testing.T) {
	for _, kind := range []string{"cancelled", "network", "listen", "occupied", "no_output"} {
		t.Run(kind, func(t *testing.T) {
			cfg := config(t)
			ctx := context.Background()
			var output io.Writer = io.Discard
			switch kind {
			case "cancelled":
				var cancel context.CancelFunc
				ctx, cancel = context.WithCancel(ctx)
				cancel()
			case "network":
				cfg.NetworkID = ""
			case "listen":
				cfg.Listen = "0.0.0.0:19101"
			case "occupied":
				l, err := net.Listen("tcp", "127.0.0.1:0")
				if err != nil {
					t.Fatal(err)
				}
				defer l.Close()
				cfg.Listen = l.Addr().String()
			case "no_output":
				output = nil
			}
			if err := Run(ctx, cfg, output); err == nil {
				t.Fatal("invalid start accepted")
			}
			if _, err := os.Stat(cfg.DataDir); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("invalid startup touched data directory", err)
			}
		})
	}
}
