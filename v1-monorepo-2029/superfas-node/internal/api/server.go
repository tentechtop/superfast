package api

import (
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strconv"
	"time"

	"superfast.local/node/internal/runtime"
)

// ValidateListen deliberately prevents exposing this unauthenticated M0 service remotely.
func ValidateListen(address string) error {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return errors.New("listen must be an explicit loopback IP and port")
	}
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return errors.New("only loopback IPs are allowed in M0")
	}
	n, err := strconv.Atoi(port)
	if err != nil || n < 0 || n > 65535 {
		return errors.New("invalid listen port")
	}
	return nil
}

func Handler(service *runtime.Service) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		ip := net.ParseIP(host)
		if host != "localhost" && (ip == nil || !ip.IsLoopback()) {
			write(w, http.StatusBadRequest, map[string]string{"error": "invalid_host"})
			return
		}
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			write(w, http.StatusMethodNotAllowed, map[string]string{"error": "read_only"})
			return
		}
		switch r.URL.Path {
		case "/v1/runtime":
			write(w, http.StatusOK, service.Snapshot())
		case "/health/live":
			write(w, http.StatusOK, map[string]string{"status": "alive"})
		case "/health/ready":
			write(w, http.StatusServiceUnavailable, map[string]string{"status": "not_ready", "reason": "chain_not_initialized"})
		default:
			write(w, http.StatusNotFound, map[string]string{"error": "not_found"})
		}
	})
}

func Server(handler http.Handler) *http.Server {
	return &http.Server{Handler: handler, ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 5 * time.Second,
		WriteTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 8192}
}

func write(w http.ResponseWriter, code int, value any) {
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(value) // The complete response is small; disconnects cannot mutate state.
}
