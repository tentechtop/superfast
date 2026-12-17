package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"superfast.local/node/internal/contract"
	"superfast.local/node/internal/runtime"
)

func TestNoRemoteListener(t *testing.T) {
	for _, input := range []string{"0.0.0.0:19100", "[::]:19100", "192.168.1.2:19100", "example.com:19100", "localhost:19100", "127.0.0.1:65536"} {
		if ValidateListen(input) == nil {
			t.Errorf("accepted unsafe listen: %s", input)
		}
	}
	for _, input := range []string{"127.0.0.1:19100", "[::1]:0"} {
		if err := ValidateListen(input); err != nil {
			t.Errorf("%s: %v", input, err)
		}
	}
}

func TestRuntimeDoesNotPretendToBeAChain(t *testing.T) {
	s, err := runtime.New()
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(Handler(s))
	defer server.Close()
	response, err := http.Get(server.URL + "/v1/runtime")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var status contract.RuntimeStatus
	if err := json.NewDecoder(response.Body).Decode(&status); err != nil {
		t.Fatal(err)
	}
	if response.StatusCode != 200 || status.Chain != nil || status.Capabilities.Ledger || status.Capabilities.Consensus || status.Capabilities.Transactions || status.Capabilities.Admin {
		t.Fatal("unimplemented services advertised as ready")
	}
	if status.Process.Pid <= 0 || len(status.InstanceId) != 64 {
		t.Fatal("missing real process identity")
	}
	ready, err := http.Get(server.URL + "/health/ready")
	if err != nil {
		t.Fatal(err)
	}
	defer ready.Body.Close()
	if ready.StatusCode != 503 {
		t.Fatal("uninitialized chain must not be ready")
	}
}

func TestReadOnlyAndHostIsolation(t *testing.T) {
	s, err := runtime.New()
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []struct {
		method, path, host string
		code               int
	}{
		{"POST", "/v1/runtime", "127.0.0.1:19100", 405},
		{"GET", "/v1/runtime", "attacker.example:19100", 400},
		{"GET", "/admin/login", "127.0.0.1:19100", 404},
	} {
		request := httptest.NewRequest(input.method, input.path, nil)
		request.Host = input.host
		result := httptest.NewRecorder()
		Handler(s).ServeHTTP(result, request)
		if result.Code != input.code {
			t.Fatalf("%s: got %d expected %d", input.path, result.Code, input.code)
		}
	}
}
