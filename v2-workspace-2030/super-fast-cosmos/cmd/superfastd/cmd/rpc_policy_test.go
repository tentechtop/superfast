package cmd

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func TestPublicRPCPolicy(t *testing.T) {
	for _, policy := range []RPCPolicy{{Public: true}, {Hosts: []string{"*"}}, {Hosts: []string{"https://rpc.example.org"}}, {Origins: []string{"https://wallet.example.org/path"}}, {Origins: []string{"https://user:pass@wallet.example.org"}}, {Origins: []string{"null"}}} {
		if policy.Validate() == nil {
			t.Fatalf("invalid policy accepted: %+v", policy)
		}
	}
	p := RPCPolicy{Public: true, Hosts: []string{"rpc.example.org"}, Origins: []string{"https://wallet.example.org"}}
	if err := p.Validate(); err != nil {
		t.Fatal(err)
	}
	h := rpcBoundaryWithPolicy(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) }), p)
	for _, tc := range []struct {
		host, origin, method string
		want                 int
	}{
		{"rpc.example.org", "", "POST", 200},
		{"rpc.example.org", "https://wallet.example.org", "POST", 200},
		{"rpc.example.org", "https://wallet.example.org", "OPTIONS", 204},
		{"rpc.example.org.evil.org", "", "POST", 403},
		{"rpc.example.org", "https://wallet.example.org.evil.org", "POST", 403},
		{"rpc.example.org", "http://localhost:3000", "POST", 403},
	} {
		r := httptest.NewRequest(tc.method, "http://"+tc.host, strings.NewReader(`{"method":"eth_chainId"}`))
		r.Header.Set("Origin", tc.origin)
		r.Header.Set("Access-Control-Request-Method", "POST")
		r.Header.Set("Access-Control-Request-Headers", "content-type")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Fatalf("%+v got %d", tc, w.Code)
		}
		if tc.want < 300 && tc.origin != "" && w.Header().Get("Access-Control-Allow-Origin") != tc.origin {
			t.Fatal("missing exact CORS origin")
		}
	}
}

func TestRPCWorkLimits(t *testing.T) {
	entered := make(chan struct{}, 32)
	release := make(chan struct{})
	h := rpcAdmission(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { entered <- struct{}{}; <-release }), RPCPolicy{})
	var wg sync.WaitGroup
	for i := 0; i < 32; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("POST", "http://localhost", nil))
		}()
	}
	for i := 0; i < 32; i++ {
		<-entered
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", "http://localhost", nil))
	close(release)
	wg.Wait()
	if w.Code != 429 {
		t.Fatalf("unbounded concurrent RPC: %d", w.Code)
	}
	boundary := rpcBoundary(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { t.Fatal("oversized batch forwarded") }))
	w = httptest.NewRecorder()
	boundary.ServeHTTP(w, httptest.NewRequest("POST", "http://localhost", strings.NewReader("["+strings.Repeat("{},", 100)+"{}]")))
	if w.Code != 413 {
		t.Fatal("oversized batch accepted")
	}
}

func TestChromeExtensionOriginValidation(t *testing.T) {
	const id = "abcdefghijklmnopabcdefghijklmnop"
	const prefix = "chrome-extension://"
	for _, origin := range []string{prefix + id, prefix + strings.Repeat("a", 32), prefix + strings.Repeat("p", 32)} {
		if !validOrigin(origin) {
			t.Errorf("valid extension origin rejected: %q", origin)
		}
		if err := (RPCPolicy{Origins: []string{origin}}).Validate(); err != nil {
			t.Errorf("valid extension policy rejected: %v", err)
		}
	}
	for _, origin := range []string{
		prefix, prefix + strings.Repeat("a", 31), prefix + strings.Repeat("a", 33),
		prefix + strings.Repeat("q", 32), prefix + strings.Repeat("A", 32),
		prefix + strings.Repeat("0", 32), prefix + "*", prefix + id + ".example.org",
		prefix + "localhost", prefix + "127.0.0.1", prefix + "[::1]",
		prefix + id + ":80", prefix + id + ":", prefix + id + "/",
		prefix + id + "/path", prefix + id + "?", prefix + id + "?x=1",
		prefix + id + "#", prefix + id + "#fragment", prefix + "user@" + id,
		prefix + "user:pass@" + id, prefix + "%61" + strings.Repeat("a", 31),
		prefix + id + " ", " " + prefix + id, "Chrome-Extension://" + id,
		"chrome-extension:" + id, "chrome-extension:///" + id, "moz-extension://" + id,
		prefix + id + "\n", prefix + strings.Repeat("é", 16),
	} {
		t.Run(origin, func(t *testing.T) {
			if validOrigin(origin) {
				t.Fatalf("invalid extension origin accepted: %q", origin)
			}
			if err := (RPCPolicy{Origins: []string{origin}}).Validate(); err == nil {
				t.Fatal("invalid extension origin accepted in configuration")
			}
		})
	}
}

func TestChromeExtensionAdmissionRequiresExactOptIn(t *testing.T) {
	const allowed = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
	const other = "chrome-extension://pppppppppppppppppppppppppppppppp"
	for _, public := range []bool{false, true} {
		for _, configured := range []bool{false, true} {
			policy := RPCPolicy{Public: public, Hosts: []string{"rpc.example.org"}}
			if configured {
				policy.Origins = []string{allowed}
			}
			if err := policy.Validate(); err != nil {
				t.Fatal(err)
			}
			forwarded := 0
			handler := rpcBoundaryWithPolicy(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				forwarded++
				w.WriteHeader(http.StatusOK)
			}), policy)
			for _, host := range []string{"localhost:8545", "rpc.example.org"} {
				for _, origin := range []string{allowed, other, allowed + "/", "chrome-extension://localhost"} {
					for _, method := range []string{http.MethodPost, http.MethodOptions} {
						before := forwarded
						r := httptest.NewRequest(method, "http://"+host, strings.NewReader(`{"method":"eth_chainId"}`))
						r.Header.Set("Origin", origin)
						r.Header.Set("Access-Control-Request-Method", http.MethodPost)
						r.Header.Set("Access-Control-Request-Headers", "content-type")
						w := httptest.NewRecorder()
						handler.ServeHTTP(w, r)
						want := http.StatusForbidden
						if configured && origin == allowed {
							want = http.StatusOK
							if method == http.MethodOptions {
								want = http.StatusNoContent
							}
						}
						if w.Code != want {
							t.Fatalf("public=%v configured=%v host=%q origin=%q method=%s: got %d want %d", public, configured, host, origin, method, w.Code, want)
						}
						if want == http.StatusForbidden {
							if forwarded != before || w.Header().Get("Access-Control-Allow-Origin") != "" {
								t.Fatal("rejected extension reached RPC or received CORS permission")
							}
						} else if w.Header().Get("Access-Control-Allow-Origin") != allowed || w.Header().Get("Vary") != "Origin" {
							t.Fatal("missing exact CORS response")
						}
					}
				}
			}
		}
	}
}
