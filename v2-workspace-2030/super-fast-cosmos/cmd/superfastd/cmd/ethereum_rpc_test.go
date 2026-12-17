package cmd

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRPCSigningBoundary(t *testing.T) {
	var forwarded []byte
	handler := rpcBoundary(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { forwarded, _ = io.ReadAll(r.Body); w.WriteHeader(200) }))
	for _, body := range []string{
		`{"jsonrpc":"2.0","id":17,"method":"eth_sign","params":[]}`,
		`{"jsonrpc":"2.0","id":17,"Method":"eth_sign","params":[]}`,
		`[123,{"jsonrpc":"2.0","id":1,"method":"eth_sendRawTransaction","params":["0x1234"]},{"id":2,"METHOD":"eth_signTransaction"}]`,
		`[{"jsonrpc":"2.0","id":1,"method":"eth_sendRawTransaction","params":["0x1234"]},{"jsonrpc":"2.0","id":2,"method":"eth_sendTransaction","params":[]}]`,
	} {
		req := httptest.NewRequest("POST", "http://127.0.0.1:8545", strings.NewReader(body))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != 200 || !json.Valid(forwarded) {
			t.Fatalf("invalid forwarding: %s", forwarded)
		}
		if strings.Contains(string(forwarded), `"eth_sign"`) || strings.Contains(string(forwarded), `"eth_sendTransaction"`) {
			t.Fatalf("wallet RPC exposed: %s", forwarded)
		}
		if !strings.Contains(string(forwarded), `disabled_method`) {
			t.Fatal("missing rejection")
		}
		if strings.HasPrefix(body, "[") && !strings.Contains(string(forwarded), `eth_sendRawTransaction`) {
			t.Fatal("signed transaction blocked")
		}
	}
}

func TestRPCRejectsTrailingJSON(t *testing.T) {
	handler := rpcBoundary(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Fatal("malformed JSON forwarded") }))
	req := httptest.NewRequest("POST", "http://127.0.0.1:8545", strings.NewReader(`{"method":"eth_sign"} {}`))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if !strings.Contains(rec.Body.String(), "-32700") {
		t.Fatal(rec.Body.String())
	}
}

func TestRPCHostOrigin(t *testing.T) {
	handler := rpcBoundary(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) }))
	for _, tc := range []struct {
		host, origin string
		want         int
	}{
		{"127.0.0.1:8545", "", 200}, {"localhost:8545", "http://localhost:3000", 200}, {"[::1]:8545", "", 200},
		{"example.com:8545", "", 403}, {"127.0.0.1:8545", "https://example.com", 403}, {"127.0.0.1:8545", "null", 403},
		{"127.0.0.1:8545", "http://localhost.evil.example", 403},
	} {
		req := httptest.NewRequest("POST", "http://"+tc.host, strings.NewReader(`{}`))
		req.Header.Set("Origin", tc.origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != tc.want {
			t.Errorf("%s %s: %d want %d", tc.host, tc.origin, rec.Code, tc.want)
		}
	}
}
