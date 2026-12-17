package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestLoopbackAddress(t *testing.T) {
	for _, v := range []string{"127.0.0.1:19117", "[::1]:19117"} {
		if err := loopbackAddress(v); err != nil {
			t.Fatalf("%s: %v", v, err)
		}
	}
	for _, v := range []string{"0.0.0.0:19117", "192.168.1.1:19117", "localhost:19117", "127.0.0.1:0"} {
		if err := loopbackAddress(v); err == nil {
			t.Fatalf("accepted %s", v)
		}
	}
}

func TestReadOnlyHandler(t *testing.T) {
	const host = "127.0.0.1:19117"
	const testAccount = "superfast17w0adeg64ky0daxwd2ugyuneellmjgnxgwvln6"
	handler := readOnlyHandler(host, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	for _, path := range []string{
		"/cosmos/base/tendermint/v1beta1/node_info",
		"/cosmos/bank/v1beta1/spendable_balances/" + testAccount + "/by_denom?denom=asfast",
		"/cosmos/staking/v1beta1/delegations/" + testAccount + "?pagination.limit=100",
		"/cosmos/staking/v1beta1/validators?pagination.limit=100",
	} {
		r := httptest.NewRequest(http.MethodGet, "http://"+host+path, nil)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != http.StatusNoContent {
			t.Fatalf("%s returned %d", path, w.Code)
		}
	}
	for _, tc := range []struct{ method, url, origin string }{
		{http.MethodPost, "http://" + host + "/cosmos/base/tendermint/v1beta1/node_info", ""},
		{http.MethodGet, "http://example.com/cosmos/base/tendermint/v1beta1/node_info", ""},
		{http.MethodGet, "http://" + host + "/cosmos/base/tendermint/v1beta1/node_info", "https://example.com"},
		{http.MethodGet, "http://" + host + "/cosmos/tx/v1beta1/txs", ""},
		{http.MethodGet, "http://" + host + "/cosmos/staking/v1beta1/validators?pagination.limit=101", ""},
	} {
		r := httptest.NewRequest(tc.method, tc.url, nil)
		if tc.origin != "" {
			r.Header.Set("Origin", tc.origin)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code == http.StatusNoContent {
			t.Fatalf("accepted %s %s", tc.method, tc.url)
		}
	}
}
