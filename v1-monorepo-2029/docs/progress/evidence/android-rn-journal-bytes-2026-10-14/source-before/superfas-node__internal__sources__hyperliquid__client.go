// Package hyperliquid collects unverified public oraclePx observations. It is
// outside deterministic block execution and grants no report or price authority.
package hyperliquid

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"superfast.local/node/internal/protocol/quotemedian"
	"superfast.local/node/internal/sources/pricequantum"
)

const (
	Version                     = "0.1.0"
	HardMaxResponseBytes uint32 = 4 * 1024 * 1024
	HardMaxAssets        uint32 = 4096
	HardMaxRequested     uint32 = 256
	HardMaxDepth         uint32 = 32
	HardMaxTimeout              = 15 * time.Second
	HardMaxCoinBytes            = 64
)

var (
	ErrLimits   = errors.New("hyperliquid: invalid or exceeded collection budget")
	ErrEndpoint = errors.New("hyperliquid: unsupported endpoint")
	ErrClient   = errors.New("hyperliquid: unsupported or insecure HTTP client")
	ErrRequest  = errors.New("hyperliquid: invalid or duplicate requested coin")
	ErrHTTP     = errors.New("hyperliquid: HTTP collection failed")
	ErrJSON     = errors.New("hyperliquid: invalid, ambiguous or excessive JSON")
	ErrResponse = errors.New("hyperliquid: invalid metadata/context response")
	ErrPrice    = errors.New("hyperliquid: missing or invalid requested oraclePx")
	ErrRedirect = errors.New("hyperliquid: redirects are forbidden")
)

// Limits are local engineering budgets, not consensus or validator limits.
// All numeric values must be positive and can only tighten the hard maxima.
type Limits struct {
	MaxResponseBytes  uint32
	MaxAssets         uint32
	MaxRequested      uint32
	MaxDepth          uint32
	Timeout           time.Duration
	AllowLoopbackHTTP bool
}

func DefaultLimits() Limits {
	return Limits{
		MaxResponseBytes: HardMaxResponseBytes,
		MaxAssets:        HardMaxAssets,
		MaxRequested:     HardMaxRequested,
		MaxDepth:         HardMaxDepth,
		Timeout:          HardMaxTimeout,
	}
}

// Request selects a source coin and a caller-configured decimal quantum. Neither
// the coin nor the quantum is a chain market identity or a frozen price unit.
type Request struct {
	Coin          string
	PriceDecimals uint8
}

// UnverifiedObservation contains source text and exact integer conversion only.
// It has no source timestamp, round, authenticated identity, proof or validity.
type UnverifiedObservation struct {
	Coin          string
	RawOraclePx   string
	Price         quotemedian.Uint256
	PriceDecimals uint8
	Origin        string
}

// Fetch performs one public read for the first perpetual DEX (dex=""). It never
// signs, submits a transaction, retries, substitutes markPx or invokes a ledger.
// Every failure returns nil observations. Caller inputs must not be mutated
// concurrently; the client and its standard transport are copied for this call.
func Fetch(ctx context.Context, endpoint string, client *http.Client, limits Limits, requests []Request) ([]UnverifiedObservation, error) {
	if err := validateLimits(limits); err != nil {
		return nil, err
	}
	if ctx == nil {
		return nil, ErrRequest
	}
	if err := validateRequests(requests, limits); err != nil {
		return nil, err
	}
	source, err := validateEndpoint(endpoint, limits.AllowLoopbackHTTP)
	if err != nil {
		return nil, err
	}
	httpClient, transport, err := collectionClient(client, source, limits.Timeout)
	if err != nil {
		return nil, err
	}
	defer transport.CloseIdleConnections()
	callCtx, cancel := context.WithTimeout(ctx, limits.Timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(callCtx, http.MethodPost, source.String(), strings.NewReader(`{"type":"metaAndAssetCtxs"}`))
	if err != nil {
		return nil, ErrRequest
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Accept-Encoding", "identity")
	response, err := httpClient.Do(req)
	if err != nil {
		return nil, errors.Join(ErrHTTP, err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, ErrHTTP
	}
	media, params, err := mime.ParseMediaType(response.Header.Get("Content-Type"))
	if err != nil || media != "application/json" || (params["charset"] != "" && !strings.EqualFold(params["charset"], "utf-8")) {
		return nil, ErrHTTP
	}
	if encoding := response.Header.Get("Content-Encoding"); encoding != "" && !strings.EqualFold(encoding, "identity") {
		return nil, ErrHTTP
	}
	if response.ContentLength > int64(limits.MaxResponseBytes) {
		return nil, ErrLimits
	}
	raw, err := io.ReadAll(io.LimitReader(response.Body, int64(limits.MaxResponseBytes)+1))
	if err != nil {
		return nil, errors.Join(ErrHTTP, err)
	}
	if uint64(len(raw)) > uint64(limits.MaxResponseBytes) {
		return nil, ErrLimits
	}
	if err := callCtx.Err(); err != nil {
		return nil, errors.Join(ErrHTTP, err)
	}
	observations, err := decodeResponse(raw, source.String(), limits, requests)
	if err != nil {
		return nil, err
	}
	if err := callCtx.Err(); err != nil {
		return nil, errors.Join(ErrHTTP, err)
	}
	return observations, nil
}

func validateLimits(limits Limits) error {
	if limits.MaxResponseBytes == 0 || limits.MaxResponseBytes > HardMaxResponseBytes ||
		limits.MaxAssets == 0 || limits.MaxAssets > HardMaxAssets ||
		limits.MaxRequested == 0 || limits.MaxRequested > HardMaxRequested ||
		limits.MaxDepth == 0 || limits.MaxDepth > HardMaxDepth ||
		limits.Timeout <= 0 || limits.Timeout > HardMaxTimeout {
		return ErrLimits
	}
	return nil
}

func validateRequests(requests []Request, limits Limits) error {
	if len(requests) == 0 || uint64(len(requests)) > uint64(limits.MaxRequested) {
		return ErrLimits
	}
	seen := make(map[string]struct{}, len(requests))
	for _, request := range requests {
		if !validCoin(request.Coin) || request.PriceDecimals > pricequantum.MaxDecimals {
			return ErrRequest
		}
		if _, duplicate := seen[request.Coin]; duplicate {
			return ErrRequest
		}
		seen[request.Coin] = struct{}{}
	}
	return nil
}

func validCoin(coin string) bool {
	if len(coin) == 0 || len(coin) > HardMaxCoinBytes {
		return false
	}
	for _, c := range []byte(coin) {
		if !((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '.' || c == '-') {
			return false
		}
	}
	return true
}

func validateEndpoint(endpoint string, allowHTTP bool) (*url.URL, error) {
	if endpoint == "" || len(endpoint) > 2048 || strings.TrimSpace(endpoint) != endpoint {
		return nil, ErrEndpoint
	}
	source, err := url.Parse(endpoint)
	if err != nil || source.Opaque != "" || source.User != nil || source.Fragment != "" || source.RawQuery != "" || source.ForceQuery || source.Hostname() == "" {
		return nil, ErrEndpoint
	}
	if source.Scheme != "https" && source.Scheme != "http" {
		return nil, ErrEndpoint
	}
	if source.Port() == "" && strings.HasSuffix(source.Host, ":") {
		return nil, ErrEndpoint
	}
	if source.Scheme == "http" {
		ip := net.ParseIP(source.Hostname())
		if !allowHTTP || ip == nil || !ip.IsLoopback() {
			return nil, ErrEndpoint
		}
	}
	return source, nil
}

func collectionClient(client *http.Client, source *url.URL, timeout time.Duration) (*http.Client, *http.Transport, error) {
	copyClient := http.Client{}
	var transport *http.Transport
	if client != nil {
		copyClient = *client
		if client.Transport != nil {
			standard, ok := client.Transport.(*http.Transport)
			if !ok || standard == nil {
				return nil, nil, ErrClient
			}
			transport = standard.Clone()
		}
	}
	if transport == nil {
		dialer := &net.Dialer{Timeout: timeout, KeepAlive: 30 * time.Second}
		transport = &http.Transport{DialContext: dialer.DialContext}
	}
	if transport.DialTLS != nil || transport.DialTLSContext != nil {
		return nil, nil, ErrClient
	}
	if transport.TLSClientConfig != nil {
		config := transport.TLSClientConfig
		if config.InsecureSkipVerify || (config.ServerName != "" && config.ServerName != source.Hostname()) {
			return nil, nil, ErrClient
		}
		transport.TLSClientConfig = config.Clone()
		if config.RootCAs != nil {
			transport.TLSClientConfig.RootCAs = config.RootCAs.Clone()
		}
	} else {
		transport.TLSClientConfig = &tls.Config{}
	}
	if transport.TLSClientConfig.MinVersion < tls.VersionTLS12 {
		transport.TLSClientConfig.MinVersion = tls.VersionTLS12
	}
	transport.Proxy = nil
	transport.DisableCompression = true
	transport.TLSHandshakeTimeout = timeout
	transport.ResponseHeaderTimeout = timeout
	transport.MaxResponseHeaderBytes = 64 * 1024
	transport.MaxIdleConns = 1
	transport.MaxIdleConnsPerHost = 1
	transport.MaxConnsPerHost = 1
	transport.IdleConnTimeout = timeout
	copyClient.Transport = transport
	copyClient.Jar = nil
	copyClient.CheckRedirect = func(*http.Request, []*http.Request) error { return ErrRedirect }
	if copyClient.Timeout <= 0 || copyClient.Timeout > timeout {
		copyClient.Timeout = timeout
	}
	return &copyClient, transport, nil
}

func decodeResponse(raw []byte, origin string, limits Limits, requests []Request) ([]UnverifiedObservation, error) {
	if err := validateLimits(limits); err != nil {
		return nil, err
	}
	if err := validateRequests(requests, limits); err != nil {
		return nil, err
	}
	if uint64(len(raw)) > uint64(limits.MaxResponseBytes) {
		return nil, ErrLimits
	}
	if err := validateJSON(raw, limits.MaxDepth); err != nil {
		return nil, err
	}
	var envelope []json.RawMessage
	if err := json.Unmarshal(raw, &envelope); err != nil || len(envelope) != 2 {
		return nil, ErrResponse
	}
	var metadata map[string]json.RawMessage
	if err := json.Unmarshal(envelope[0], &metadata); err != nil || metadata == nil {
		return nil, ErrResponse
	}
	universeRaw, exists := metadata["universe"]
	if !exists {
		return nil, ErrResponse
	}
	var universe []json.RawMessage
	var contexts []json.RawMessage
	if json.Unmarshal(universeRaw, &universe) != nil || universe == nil ||
		json.Unmarshal(envelope[1], &contexts) != nil || contexts == nil || len(universe) != len(contexts) {
		return nil, ErrResponse
	}
	if uint64(len(universe)) > uint64(limits.MaxAssets) {
		return nil, ErrLimits
	}
	indices := make(map[string]int, len(universe))
	contextObjects := make([]map[string]json.RawMessage, len(contexts))
	for i, assetRaw := range universe {
		var asset map[string]json.RawMessage
		var name string
		if json.Unmarshal(assetRaw, &asset) != nil || asset == nil ||
			json.Unmarshal(asset["name"], &name) != nil || !validCoin(name) {
			return nil, ErrResponse
		}
		if _, duplicate := indices[name]; duplicate {
			return nil, ErrResponse
		}
		indices[name] = i
		if json.Unmarshal(contexts[i], &contextObjects[i]) != nil || contextObjects[i] == nil {
			return nil, ErrResponse
		}
	}
	observations := make([]UnverifiedObservation, 0, len(requests))
	for _, request := range requests {
		index, exists := indices[request.Coin]
		if !exists {
			return nil, ErrPrice
		}
		var oracle string
		if json.Unmarshal(contextObjects[index]["oraclePx"], &oracle) != nil || oracle == "" {
			return nil, ErrPrice
		}
		price, err := pricequantum.Parse(oracle, request.PriceDecimals)
		if err != nil || price == (quotemedian.Uint256{}) {
			return nil, ErrPrice
		}
		observations = append(observations, UnverifiedObservation{
			Coin: request.Coin, RawOraclePx: oracle, Price: price,
			PriceDecimals: request.PriceDecimals, Origin: origin,
		})
	}
	return observations, nil
}

// validateJSON visits every object, including unknown provider fields. It uses
// decoded member names, so differently escaped spellings are still duplicates.
func validateJSON(raw []byte, maxDepth uint32) error {
	if !utf8.Valid(raw) || !validEscapedSurrogates(raw) {
		return ErrJSON
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	if err := walkJSON(decoder, 0, maxDepth); err != nil {
		return err
	}
	if _, err := decoder.Token(); err != io.EOF {
		return ErrJSON
	}
	return nil
}

func walkJSON(decoder *json.Decoder, depth, maximum uint32) error {
	token, err := decoder.Token()
	if err != nil {
		return ErrJSON
	}
	delimiter, container := token.(json.Delim)
	if !container {
		return nil
	}
	if depth >= maximum {
		return ErrJSON
	}
	switch delimiter {
	case '{':
		seen := make(map[string]struct{})
		for decoder.More() {
			keyToken, err := decoder.Token()
			key, ok := keyToken.(string)
			if err != nil || !ok {
				return ErrJSON
			}
			if _, duplicate := seen[key]; duplicate {
				return ErrJSON
			}
			seen[key] = struct{}{}
			if err := walkJSON(decoder, depth+1, maximum); err != nil {
				return err
			}
		}
		end, err := decoder.Token()
		if err != nil || end != json.Delim('}') {
			return ErrJSON
		}
	case '[':
		for decoder.More() {
			if err := walkJSON(decoder, depth+1, maximum); err != nil {
				return err
			}
		}
		end, err := decoder.Token()
		if err != nil || end != json.Delim(']') {
			return ErrJSON
		}
	default:
		return ErrJSON
	}
	return nil
}

// encoding/json replaces malformed escaped UTF-16 with U+FFFD. Reject those
// encodings instead, including in provider fields that are otherwise ignored.
func validEscapedSurrogates(raw []byte) bool {
	quoted := false
	for i := 0; i < len(raw); i++ {
		if !quoted {
			if raw[i] == '"' {
				quoted = true
			}
			continue
		}
		if raw[i] == '"' {
			quoted = false
			continue
		}
		if raw[i] != '\\' {
			continue
		}
		i++
		if i >= len(raw) {
			return false
		}
		if raw[i] != 'u' {
			continue
		}
		code, ok := hexQuad(raw, i+1)
		if !ok {
			return false
		}
		i += 4
		if code >= 0xdc00 && code <= 0xdfff {
			return false
		}
		if code >= 0xd800 && code <= 0xdbff {
			if i+6 >= len(raw) || raw[i+1] != '\\' || raw[i+2] != 'u' {
				return false
			}
			low, ok := hexQuad(raw, i+3)
			if !ok || low < 0xdc00 || low > 0xdfff {
				return false
			}
			i += 6
		}
	}
	return !quoted
}

func hexQuad(raw []byte, start int) (uint16, bool) {
	if start < 0 || start+4 > len(raw) {
		return 0, false
	}
	var result uint16
	for _, c := range raw[start : start+4] {
		result <<= 4
		switch {
		case c >= '0' && c <= '9':
			result |= uint16(c - '0')
		case c >= 'a' && c <= 'f':
			result |= uint16(c-'a') + 10
		case c >= 'A' && c <= 'F':
			result |= uint16(c-'A') + 10
		default:
			return 0, false
		}
	}
	return result, true
}
