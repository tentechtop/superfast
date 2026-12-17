package posnode

import (
	"io"
	"log/slog"
	"net"
	"strconv"
	"sync"
	"testing"
	"time"

	"superfast-node/consensus"
)

func TestNodeStartupRequiresExplicitProtocolAndClock(t *testing.T) {
	config := nodeConfig{ConsensusProtocol: consensus.HotStuff2Protocol, ChainIDExplicit: true, GenesisTimeExplicit: true}
	if err := validateStartupProtocol(config); err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"protocol", "chain", "clock"} {
		c := config
		switch field {
		case "protocol":
			c.ConsensusProtocol = ""
		case "chain":
			c.ChainIDExplicit = false
		case "clock":
			c.GenesisTimeExplicit = false
		}
		if err := validateStartupProtocol(c); err == nil {
			t.Fatalf("accepted implicit %s", field)
		}
	}
}

func TestNodeRPCPortCollisionReturnsBeforeStartup(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	_, port, _ := net.SplitHostPort(listener.Addr().String())
	number, _ := strconv.Atoi(port)
	node := &posNode{config: nodeConfig{RPCEnabled: true, RPCListenIP: "127.0.0.1", RPCPort: number}, logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	if err := node.startRPC(); err == nil {
		t.Fatal("startRPC swallowed bind failure")
	}
	if node.rpcServer != nil {
		t.Fatal("installed unusable RPC server")
	}
}

func TestWorkerShutdownClosesAdmissionAndWaits(t *testing.T) {
	node := &posNode{logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	release := make(chan struct{})
	node.startWorker(func() { <-release })
	if node.waitForWorkers(time.Millisecond) {
		t.Fatal("reported drained with active worker")
	}
	if node.startWorker(func() { t.Error("started after shutdown") }) {
		t.Fatal("accepted worker after shutdown")
	}
	close(release)
	if !node.waitForWorkers(time.Second) {
		t.Fatal("did not drain released worker")
	}
}

func TestWorkerAdmissionConcurrentWithShutdown(t *testing.T) {
	for i := 0; i < 50; i++ {
		node := &posNode{logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
		var senders sync.WaitGroup
		for j := 0; j < 8; j++ {
			senders.Add(1)
			go func() { defer senders.Done(); node.startWorker(func() {}) }()
		}
		if !node.waitForWorkers(time.Second) {
			t.Fatal("workers failed to drain")
		}
		senders.Wait()
		if node.startWorker(func() {}) {
			t.Fatal("admission reopened")
		}
	}
}
