package rpc

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAccessLogCapturesFinalHTTPStatus(t *testing.T) {
	for _, code := range []int{http.StatusNotFound, http.StatusMethodNotAllowed, http.StatusRequestEntityTooLarge, http.StatusNoContent} {
		t.Run(http.StatusText(code), func(t *testing.T) {
			var logs bytes.Buffer
			s := NewServer(ServerConfig{Logger: slog.New(slog.NewJSONHandler(&logs, nil)), MaxBodyBytes: 100}, NewDefaultRouter(testLedgerBackend{}))
			r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"jsonrpc":"2.0","method":"getBalance","params":["a"]}`))
			switch code {
			case http.StatusNotFound:
				r.URL.Path = "/missing"
			case http.StatusMethodNotAllowed:
				r.Method = http.MethodGet
			case http.StatusRequestEntityTooLarge:
				r.Body = ioBody(strings.Repeat("x", 101))
			}
			w := httptest.NewRecorder()
			s.ServeHTTP(w, r)
			var record struct {
				Status int `json:"status"`
			}
			if err := json.Unmarshal(logs.Bytes(), &record); err != nil {
				t.Fatal(err)
			}
			if w.Code != code || record.Status != code {
				t.Fatalf("response=%d log=%d want=%d", w.Code, record.Status, code)
			}
		})
	}
}

type testBody struct{ *strings.Reader }

func (testBody) Close() error  { return nil }
func ioBody(s string) testBody { return testBody{strings.NewReader(s)} }

func TestRPCBindFailureIsReturned(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	server := NewServer(ServerConfig{Address: listener.Addr().String()}, nil)
	if err := server.ListenAndServe(); err == nil {
		t.Fatal("occupied port reported ready")
	}
}
