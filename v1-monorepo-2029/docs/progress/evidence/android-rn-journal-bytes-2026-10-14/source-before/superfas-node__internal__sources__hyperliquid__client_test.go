package hyperliquid_test

import (
	"context"
	"crypto/tls"
	"errors"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"superfast.local/node/internal/sources/hyperliquid"
)

const validBody = `[{"universe":[{"name":"ALPHA"},{"name":"BETA"}],"unknown":{"items":[1,true,null]}},[{"oraclePx":"1.2300","markPx":"999"},{"oraclePx":"0.0045"}]]`

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func localLimits() hyperliquid.Limits {
	l := hyperliquid.DefaultLimits()
	l.AllowLoopbackHTTP = true
	return l
}
func request() []hyperliquid.Request { return []hyperliquid.Request{{Coin: "ALPHA", PriceDecimals: 2}} }
func server(t *testing.T, body string) *httptest.Server {
	t.Helper()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		io.WriteString(w, body)
	}))
	t.Cleanup(s.Close)
	return s
}
func failure(t *testing.T, body string, l hyperliquid.Limits, requests []hyperliquid.Request) {
	t.Helper()
	s := server(t, body)
	out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, l, requests)
	if err == nil || out != nil {
		t.Fatalf("failed response exposed observations: %v %#v", err, out)
	}
}

func TestExactPOSTObservationsAndCallerIsolation(t *testing.T) {
	var calls atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		body, _ := io.ReadAll(io.LimitReader(r.Body, 128))
		if r.Method != "POST" || r.URL.Path != "/info" || string(body) != `{"type":"metaAndAssetCtxs"}` || r.Header.Get("Content-Type") != "application/json" || r.Header.Get("Cookie") != "" || r.Header.Get("Authorization") != "" || r.Header.Get("Accept-Encoding") != "identity" {
			t.Errorf("unexpected collection request: %s %s %s", r.Method, r.URL.Path, body)
		}
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, validBody)
	}))
	defer s.Close()
	jar, _ := cookiejar.New(nil)
	u, _ := url.Parse(s.URL)
	jar.SetCookies(u, []*http.Cookie{{Name: "synthetic", Value: "test-only"}})
	var redirects atomic.Int32
	client := &http.Client{Timeout: 3 * time.Second, Jar: jar, CheckRedirect: func(*http.Request, []*http.Request) error { redirects.Add(1); return errors.New("caller policy") }}
	inputs := request()
	before := append([]hyperliquid.Request(nil), inputs...)
	out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", client, localLimits(), inputs)
	if err != nil || len(out) != 1 {
		t.Fatal(err, out)
	}
	if out[0].Coin != "ALPHA" || out[0].RawOraclePx != "1.2300" || new(big.Int).SetBytes(out[0].Price[:]).String() != "123" || out[0].PriceDecimals != 2 || out[0].Origin != s.URL+"/info" {
		t.Fatalf("wrong observation: %#v", out)
	}
	if calls.Load() != 1 || redirects.Load() != 0 || client.Timeout != 3*time.Second || client.Jar != jar || len(jar.Cookies(u)) != 1 || !reflect.DeepEqual(inputs, before) {
		t.Fatal("caller config/input or one-call boundary changed")
	}
}

func TestOnlySelectedOracleAndRequestOrder(t *testing.T) {
	s := server(t, validBody)
	reqs := []hyperliquid.Request{{Coin: "BETA", PriceDecimals: 4}, {Coin: "ALPHA", PriceDecimals: 2}}
	out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, localLimits(), reqs)
	if err != nil || len(out) != 2 || out[0].Coin != "BETA" || out[1].Coin != "ALPHA" || new(big.Int).SetBytes(out[0].Price[:]).String() != "45" {
		t.Fatal(err, out)
	}
	unknownNull := `[{"universe":[{"name":"ALPHA"},{"name":"BETA"}]},[{"oraclePx":"1.23"},{"oraclePx":null,"markPx":"100"}]]`
	s2 := server(t, unknownNull)
	out, err = hyperliquid.Fetch(context.Background(), s2.URL+"/info", nil, localLimits(), request())
	if err != nil || len(out) != 1 {
		t.Fatal("unselected null must not block selected oracle", err)
	}
	failure(t, unknownNull, localLimits(), reqs)
	failure(t, `[{"universe":[{"name":"ALPHA"}]},[{"markPx":"1.23"}]]`, localLimits(), request())
}

func TestMalformedWholeResponseAndPricesReject(t *testing.T) {
	for name, body := range map[string]string{
		"trailing": validBody + ` {}`, "outer": `{}`, "slot-count": `[{},[],0]`, "length": `[{"universe":[{"name":"ALPHA"}]},[]]`,
		"duplicate-coin": `[{"universe":[{"name":"ALPHA"},{"name":"ALPHA"}]},[{},{}]]`, "missing-name": `[{"universe":[{}]},[{}]]`, "context-type": `[{"universe":[{"name":"ALPHA"}]},[42]]`,
		"duplicate-decoded-key": `[{"universe":[{"name":"ALPHA"}]},[{"oraclePx":"1","\u006fraclePx":"2"}]]`,
		"unknown-duplicate":     `[{"universe":[{"name":"ALPHA"}],"unused":{"x":1,"x":2}},[{"oraclePx":"1"}]]`,
		"surrogate":             `[{"universe":[{"name":"ALPHA"}],"unused":"\ud800"},[{"oraclePx":"1"}]]`,
		"number-price":          `[{"universe":[{"name":"ALPHA"}]},[{"oraclePx":1.23}]]`, "zero": `[{"universe":[{"name":"ALPHA"}]},[{"oraclePx":"0"}]]`,
		"precision": `[{"universe":[{"name":"ALPHA"}]},[{"oraclePx":"1.234"}]]`, "exponent": `[{"universe":[{"name":"ALPHA"}]},[{"oraclePx":"1e2"}]]`,
		"invalid-utf8": `[{"universe":[{"name":"ALPHA"}],"unused":"` + string([]byte{0xff}) + `"},[{"oraclePx":"1"}]]`,
	} {
		t.Run(name, func(t *testing.T) { failure(t, body, localLimits(), request()) })
	}
	failure(t, validBody, localLimits(), []hyperliquid.Request{{Coin: "UNKNOWN", PriceDecimals: 2}})
}

func TestBudgetsAndHTTPMetadata(t *testing.T) {
	for _, body := range []string{validBody, strings.Replace(validBody, `"items":[1,true,null]`, `"emoji":"\ud83d\ude00"`, 1)} {
		s := server(t, body)
		l := localLimits()
		l.MaxResponseBytes = uint32(len(body))
		out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, l, request())
		if err != nil || len(out) != 1 {
			t.Fatal("exact byte budget or valid surrogate rejected", err)
		}
		l.MaxResponseBytes--
		out, err = hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, l, request())
		if err == nil || out != nil {
			t.Fatal("one byte over budget accepted")
		}
	}
	for name, modify := range map[string]func(*hyperliquid.Limits){"bytes": func(l *hyperliquid.Limits) { l.MaxResponseBytes = 12 }, "assets": func(l *hyperliquid.Limits) { l.MaxAssets = 1 }, "depth": func(l *hyperliquid.Limits) { l.MaxDepth = 2 }} {
		t.Run(name, func(t *testing.T) { l := localLimits(); modify(&l); failure(t, validBody, l, request()) })
	}
	for _, header := range []string{"text/plain", "application/json; charset=iso-8859-1", "application/json; bad"} {
		t.Run(header, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", header)
				io.WriteString(w, validBody)
			}))
			defer s.Close()
			out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, localLimits(), request())
			if err == nil || out != nil {
				t.Fatal("bad media accepted")
			}
		})
	}
	for _, mode := range []string{"compressed", "http-error", "streamed-too-big"} {
		t.Run(mode, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				if mode == "compressed" {
					w.Header().Set("Content-Encoding", "gzip")
				}
				if mode == "http-error" {
					w.WriteHeader(http.StatusServiceUnavailable)
				}
				w.(http.Flusher).Flush()
				io.WriteString(w, validBody)
			}))
			defer s.Close()
			l := localLimits()
			if mode == "streamed-too-big" {
				l.MaxResponseBytes = 12
			}
			out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, l, request())
			if err == nil || out != nil {
				t.Fatal("bad transport accepted")
			}
		})
	}
}

func TestInvalidLocalArgumentsNeverRequest(t *testing.T) {
	var calls atomic.Int32
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1) }))
	defer s.Close()
	if out, err := hyperliquid.Fetch(nil, s.URL+"/info", nil, localLimits(), request()); err == nil || out != nil {
		t.Fatal("nil context accepted")
	}
	for name, requests := range map[string][]hyperliquid.Request{"empty": nil, "duplicate": {{Coin: "ALPHA", PriceDecimals: 2}, {Coin: "ALPHA", PriceDecimals: 2}}, "precision19": {{Coin: "ALPHA", PriceDecimals: 19}}, "hip3": {{Coin: "dex:ALPHA", PriceDecimals: 2}}, "empty-name": {{Coin: "", PriceDecimals: 2}}} {
		t.Run(name, func(t *testing.T) {
			out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, localLimits(), requests)
			if err == nil || out != nil {
				t.Fatal("invalid request accepted")
			}
		})
	}
	for _, endpoint := range []string{s.URL + "/info?key=synthetic", s.URL + "/info#fragment", "ftp://127.0.0.1/info", "http://synthetic@127.0.0.1/info", "http://192.0.2.1/info"} {
		out, err := hyperliquid.Fetch(context.Background(), endpoint, nil, localLimits(), request())
		if err == nil || out != nil {
			t.Fatal("invalid endpoint accepted", endpoint)
		}
	}
	for _, limits := range []hyperliquid.Limits{{}, hyperliquid.DefaultLimits()} {
		out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, limits, request())
		if err == nil || out != nil {
			t.Fatal("default HTTP or zero limits accepted")
		}
	}
	l := localLimits()
	l.MaxRequested = 1
	out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, l, []hyperliquid.Request{{Coin: "ALPHA"}, {Coin: "BETA"}})
	if err == nil || out != nil {
		t.Fatal("request budget ignored")
	}
	if calls.Load() != 0 {
		t.Fatalf("local invalid args sent %d requests", calls.Load())
	}
}

func TestRedirectNeverSendsSecondRequest(t *testing.T) {
	var targetCalls atomic.Int32
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { targetCalls.Add(1) }))
	defer target.Close()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL+"/info", http.StatusTemporaryRedirect)
	}))
	defer s.Close()
	out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, localLimits(), request())
	if !errors.Is(err, hyperliquid.ErrRedirect) || out != nil || targetCalls.Load() != 0 {
		t.Fatalf("redirect escape: %v %d", err, targetCalls.Load())
	}
}

func TestHTTPSVerificationAndUnsafeClientRejected(t *testing.T) {
	s := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, validBody)
	}))
	defer s.Close()
	out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", s.Client(), hyperliquid.DefaultLimits(), request())
	if err != nil || len(out) != 1 {
		t.Fatal("trusted synthetic test CA failed", err)
	}
	out, err = hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, hyperliquid.DefaultLimits(), request())
	if err == nil || out != nil {
		t.Fatal("untrusted synthetic certificate accepted")
	}
	unsafe := &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}}}
	out, err = hyperliquid.Fetch(context.Background(), s.URL+"/info", unsafe, hyperliquid.DefaultLimits(), request())
	if !errors.Is(err, hyperliquid.ErrClient) || out != nil {
		t.Fatal("unsafe TLS client accepted")
	}
	for name, transport := range map[string]http.RoundTripper{
		"custom-RT": roundTripFunc(func(*http.Request) (*http.Response, error) {
			t.Error("rejected callback ran")
			return nil, errors.New("synthetic")
		}),
		"custom-TLS-dial": &http.Transport{DialTLSContext: func(context.Context, string, string) (net.Conn, error) {
			t.Error("rejected TLS dial ran")
			return nil, errors.New("synthetic")
		}},
		"hostname-override": &http.Transport{TLSClientConfig: &tls.Config{ServerName: "wrong.invalid"}},
	} {
		t.Run(name, func(t *testing.T) {
			out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", &http.Client{Transport: transport}, hyperliquid.DefaultLimits(), request())
			if !errors.Is(err, hyperliquid.ErrClient) || out != nil {
				t.Fatal("insecure/local client accepted", err)
			}
		})
	}
}

func TestCancellationAndDeadlineReturnNoObservations(t *testing.T) {
	release := make(chan struct{})
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Drain the POST body so HTTP/1 can observe the closed client connection.
		io.Copy(io.Discard, r.Body)
		select {
		case <-r.Context().Done():
		case <-release:
		}
	}))
	defer func() {
		// Also release the fixture on any assertion failure before Close waits.
		close(release)
		s.Close()
	}()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	out, err := hyperliquid.Fetch(ctx, s.URL+"/info", nil, localLimits(), request())
	if !errors.Is(err, context.Canceled) || out != nil {
		t.Fatal("cancel lost", err)
	}
	l := localLimits()
	l.Timeout = 20 * time.Millisecond
	out, err = hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, l, request())
	if !errors.Is(err, context.DeadlineExceeded) || out != nil {
		t.Fatal("deadline lost", err)
	}
}

func TestReturnedDataIsFreshAndAllOrNothing(t *testing.T) {
	s := server(t, validBody)
	out, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, localLimits(), request())
	if err != nil {
		t.Fatal(err)
	}
	out[0].Coin = "MUTATED"
	out[0].Price[31] = 255
	next, err := hyperliquid.Fetch(context.Background(), s.URL+"/info", nil, localLimits(), request())
	if err != nil || next[0].Coin != "ALPHA" || new(big.Int).SetBytes(next[0].Price[:]).String() != "123" {
		t.Fatal("observation shared across calls")
	}
	failure(t, strings.Replace(validBody, `"0.0045"`, `null`, 1), localLimits(), []hyperliquid.Request{{Coin: "ALPHA", PriceDecimals: 2}, {Coin: "BETA", PriceDecimals: 4}})
}
