package cmd

import (
	"context"
	"strings"
	"testing"
)

func TestManagedShutdown(t *testing.T) {
	for _, input := range []string{"shutdown\n", "unrecognized\nshutdown\n", ""} {
		ctx, cancel := context.WithCancel(context.Background())
		managedShutdown(strings.NewReader(input), cancel)
		if ctx.Err() != context.Canceled {
			t.Fatal("private pipe did not cancel")
		}
	}
}

func TestLoopbackListeners(t *testing.T) {
	for _, address := range []string{"tcp://127.0.0.1:26657", "[::1]:9090"} {
		if err := requireLoopback(address); err != nil {
			t.Error(err)
		}
	}
	for _, address := range []string{"tcp://0.0.0.0:26657", "[::]:9090", "192.168.1.1:9090", "example.com:9090"} {
		if requireLoopback(address) == nil {
			t.Errorf("accepted %s", address)
		}
	}
}

func TestRootCommand(t *testing.T) {
	root := NewRootCmd()
	for _, name := range []string{"init", "start", "keys", "tx", "query", "genesis"} {
		cmd, _, err := root.Find([]string{name})
		if err != nil || cmd == root {
			t.Errorf("missing command %s", name)
		}
	}
}

func TestStrictConfiguration(t *testing.T) {
	for _, data := range []string{"mystery = true", "[rpc]\nunknown = 1", "[rpc]\nladdr = 'a'\nladdr = 'b'"} {
		if decodeStrictTOML([]byte(data), DefaultCometConfig()) == nil {
			t.Errorf("accepted config %s", data)
		}
	}
	if err := decodeStrictTOML([]byte("[rpc]\nladdr = 'tcp://127.0.0.1:12345'"), DefaultCometConfig()); err != nil {
		t.Fatal(err)
	}
}
