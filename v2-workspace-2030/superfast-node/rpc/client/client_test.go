package client

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestRejectUnboundOrOversizedResponses(t *testing.T) {
	for _, mode := range []string{"wrong-id", "missing-id", "wrong-version", "both", "missing-result", "oversized", "duplicate"} {
		t.Run(mode, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var request struct {
					ID uint64 `json:"id"`
				}
				_ = json.NewDecoder(r.Body).Decode(&request)
				switch mode {
				case "wrong-id":
					fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%d,"result":true}`, request.ID+1)
				case "missing-id":
					fmt.Fprint(w, `{"jsonrpc":"2.0","result":true}`)
				case "wrong-version":
					fmt.Fprintf(w, `{"jsonrpc":"1.0","id":%d,"result":true}`, request.ID)
				case "both":
					fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%d,"result":true,"error":{"code":1,"message":"bad"}}`, request.ID)
				case "missing-result":
					fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%d}`, request.ID)
				case "oversized":
					fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%d,"result":true}%s`, request.ID, strings.Repeat(" ", 256))
				case "duplicate":
					fmt.Fprintf(w, `{"jsonrpc":"1.0","jsonrpc":"2.0","id":%d,"result":true}`, request.ID)
				}
			}))
			defer server.Close()
			var result bool
			if err := New(128).Call(context.Background(), server.URL, "getHealth", []any{}, &result); err == nil {
				t.Fatal("accepted invalid response")
			}
		})
	}
}

func TestExactNativeAmountAndCancellation(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request struct {
			ID uint64 `json:"id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&request)
		fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%d,"result":10000000000000000000}`, request.ID)
	}))
	defer server.Close()
	var result uint64
	c := New(1024)
	if err := c.Call(context.Background(), server.URL, "getSupply", []any{}, &result); err != nil {
		t.Fatal(err)
	}
	if result != 10_000_000_000_000_000_000 {
		t.Fatal("amount rounded")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	cancel()
	if err := c.Call(ctx, server.URL, "getSupply", nil, &result); err == nil {
		t.Fatal("ignored cancellation")
	}
}

func TestSignedSubmissionDoesNotFollowRedirect(t *testing.T) {
	called := false
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { called = true }))
	defer target.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL, http.StatusTemporaryRedirect)
	}))
	defer server.Close()
	if err := New(1024).Call(context.Background(), server.URL, "sendTransaction", []any{"signed"}, nil); err == nil {
		t.Fatal("accepted redirect")
	}
	if called {
		t.Fatal("forwarded signed request to redirect target")
	}
}
