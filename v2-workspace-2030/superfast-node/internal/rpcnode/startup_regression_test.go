package rpcnode

import (
	"io"
	"log/slog"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

func TestGatewayBindFailureIsSynchronous(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	_, port, _ := net.SplitHostPort(l.Addr().String())
	n, _ := strconv.Atoi(port)
	node := &rpcNode{config: rpcNodeConfig{RPCListenIP: "127.0.0.1", RPCPort: n}, logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	if err := node.startRPC(make(chan error, 1)); err == nil {
		t.Fatal("ignored bind failure")
	}
	if node.rpcServer != nil {
		t.Fatal("installed unusable server")
	}
}

func TestGatewayConfigRejectsUnknownDuplicateAndOversizedInput(t *testing.T) {
	path := filepath.Join(t.TempDir(), "node.json")
	for _, data := range []string{`{"node_name":"a","node_name":"b"}`, `{"unknown":1}`, string(make([]byte, (1<<20)+1))} {
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := loadConfig(path); err == nil {
			t.Fatal("accepted ambiguous or oversized config")
		}
	}
}
