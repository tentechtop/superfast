package p2p

import (
	"context"
	"crypto/tls"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/quic-go/quic-go"
)

func TestQUICTLSUsesOnlySuperfast(t *testing.T) {
	want := []string{quicApplicationProtocol}
	for _, protocols := range [][]string{nil, {"unrelated-p2p/1", quicApplicationProtocol}} {
		original := &tls.Config{NextProtos: protocols, ServerName: "node.example"}
		server, err := normalizeQUICTLSConfig(QUICTransportConfig{TLSConfig: original})
		if err != nil {
			t.Fatal(err)
		}
		client, err := (&QUICTransport{tlsConfig: server}).clientTLSConfig()
		if err != nil {
			t.Fatal(err)
		}
		for _, config := range []*tls.Config{server, client} {
			if !reflect.DeepEqual(config.NextProtos, want) || config.ServerName != original.ServerName {
				t.Fatalf("normalized TLS: ALPN %v, server name %q", config.NextProtos, config.ServerName)
			}
		}
		if !reflect.DeepEqual(original.NextProtos, protocols) {
			t.Fatal("normalization changed the caller's TLS config")
		}
	}
}

func TestQUICTLSClientConfigCallback(t *testing.T) {
	selected := &tls.Config{NextProtos: []string{"unrelated-p2p/1"}}
	wantErr := errors.New("certificate selection failed")
	for _, test := range []struct {
		name     string
		selected *tls.Config
		err      error
	}{
		{name: "selected-config", selected: selected},
		{name: "inherit-current-config"},
		{name: "preserve-callback-error", err: wantErr},
	} {
		t.Run(test.name, func(t *testing.T) {
			hello := &tls.ClientHelloInfo{ServerName: "node.example"}
			original := &tls.Config{GetConfigForClient: func(info *tls.ClientHelloInfo) (*tls.Config, error) {
				if info != hello {
					t.Error("client hello was not forwarded")
				}
				return test.selected, test.err
			}}
			normalized, err := normalizeQUICTLSConfig(QUICTransportConfig{TLSConfig: original})
			if err != nil {
				t.Fatal(err)
			}
			config, err := normalized.GetConfigForClient(hello)
			if !errors.Is(err, test.err) {
				t.Fatalf("callback error %v, want %v", err, test.err)
			}
			if test.selected == nil {
				if config != nil {
					t.Fatal("nil callback config should inherit the normalized config")
				}
				return
			}
			if config == selected || !reflect.DeepEqual(config.NextProtos, []string{quicApplicationProtocol}) {
				t.Fatalf("callback did not return a copy using the current ALPN: %+v", config)
			}
			if !reflect.DeepEqual(selected.NextProtos, []string{"unrelated-p2p/1"}) {
				t.Fatal("normalization changed the callback's shared TLS config")
			}
		})
	}
}

func TestQUICCurrentProtocolHandshake(t *testing.T) {
	defaults := newQUICProtocolTestTLS(t)
	t.Run("default-config", func(t *testing.T) {
		testQUICProtocolHandshake(t, defaults, nil, nil, false)
	})
	t.Run("dynamic-config", func(t *testing.T) {
		selected := defaults.Clone()
		selected.NextProtos = []string{"unrelated-p2p/1"}
		custom := defaults.Clone()
		custom.GetConfigForClient = func(*tls.ClientHelloInfo) (*tls.Config, error) { return selected, nil }
		normalized, err := normalizeQUICTLSConfig(QUICTransportConfig{TLSConfig: custom})
		if err != nil {
			t.Fatal(err)
		}
		testQUICProtocolHandshake(t, normalized, nil, nil, false)
	})
}

func TestQUICRejectsObsoleteProtocols(t *testing.T) {
	defaults := newQUICProtocolTestTLS(t)
	// These values are rejected peer inputs, never runtime protocol offers.
	for _, test := range []struct{ name, protocol string }{
		{name: "previous-brand", protocol: "ordexus-p2p/1"},
		{name: "initial-brand", protocol: "solana-golang-p2p/1"},
	} {
		t.Run(test.name+"/obsolete-client", func(t *testing.T) {
			testQUICProtocolHandshake(t, defaults, nil, []string{test.protocol}, true)
		})
		t.Run(test.name+"/obsolete-server", func(t *testing.T) {
			testQUICProtocolHandshake(t, defaults, []string{test.protocol}, nil, true)
		})
	}
}

func newQUICProtocolTestTLS(t *testing.T) *tls.Config {
	t.Helper()
	config, err := normalizeQUICTLSConfig(QUICTransportConfig{})
	if err != nil {
		t.Fatal(err)
	}
	return config
}

func testQUICProtocolHandshake(t *testing.T, defaults *tls.Config, serverProtocols, clientProtocols []string, wantRejected bool) {
	t.Helper()
	serverTLS := defaults.Clone()
	if serverProtocols != nil {
		serverTLS.NextProtos = serverProtocols
	}
	clientTLS, err := (&QUICTransport{tlsConfig: defaults}).clientTLSConfig()
	if err != nil {
		t.Fatal(err)
	}
	if clientProtocols != nil {
		clientTLS.NextProtos = clientProtocols
	}
	listener, err := quic.ListenAddr("127.0.0.1:0", serverTLS, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	type acceptedConnection struct {
		connection *quic.Conn
		err        error
	}
	accepted := make(chan acceptedConnection, 1)
	go func() {
		server, err := listener.Accept(ctx)
		accepted <- acceptedConnection{connection: server, err: err}
		if err == nil {
			defer server.CloseWithError(0, "test complete")
			<-ctx.Done()
		}
	}()
	client, err := quic.DialAddr(ctx, listener.Addr().String(), clientTLS, nil)
	if client != nil {
		defer client.CloseWithError(0, "test complete")
	}
	if wantRejected {
		var transportErr *quic.TransportError
		// QUIC CRYPTO_ERROR (0x100) + TLS no_application_protocol alert (120).
		if !errors.As(err, &transportErr) || transportErr.ErrorCode != 0x178 {
			t.Fatalf("want TLS ALPN rejection, got %v", err)
		}
		cancel()
		if server := <-accepted; server.err == nil {
			t.Fatal("server accepted an obsolete protocol")
		}
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	server := <-accepted
	if server.err != nil {
		t.Fatalf("server accept: %v", server.err)
	}
	for _, connection := range []*quic.Conn{client, server.connection} {
		if got := connection.ConnectionState().TLS.NegotiatedProtocol; got != quicApplicationProtocol {
			t.Errorf("negotiated %q, want %q", got, quicApplicationProtocol)
		}
	}
}
