package cmd

import (
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"

	"golang.org/x/time/rate"
)

type RPCPolicy struct {
	Public  bool
	Hosts   []string
	Origins []string
}

func (p RPCPolicy) Validate() error {
	if p.Public && len(p.Hosts) == 0 {
		return fmt.Errorf("public Ethereum RPC requires explicit --json-rpc.vhosts")
	}
	for _, host := range p.Hosts {
		if host == "" || strings.ContainsAny(host, "*/\\@?# \t\r\n") || strings.Contains(host, "://") {
			return fmt.Errorf("RPC virtual hosts must be exact DNS names or IP addresses, without wildcard or URL")
		}
		if strings.Contains(host, ":") && net.ParseIP(strings.Trim(host, "[]")) == nil {
			return fmt.Errorf("RPC virtual hosts must omit ports")
		}
	}
	for _, origin := range p.Origins {
		if !validOrigin(origin) {
			return fmt.Errorf("RPC CORS origins must be exact http(s) origins or chrome-extension:// followed by a 32-character lowercase a-p ID, without wildcard, credentials, path, query or fragment")
		}
	}
	return nil
}

func validOrigin(origin string) bool {
	const extensionPrefix = "chrome-extension://"
	if strings.HasPrefix(origin, extensionPrefix) {
		id := strings.TrimPrefix(origin, extensionPrefix)
		if len(id) != 32 {
			return false
		}
		for _, character := range id {
			if character < 'a' || character > 'p' {
				return false
			}
		}
		return true
	}
	u, err := url.Parse(origin)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil && u.Path == "" && u.RawQuery == "" && u.Fragment == "" && !strings.ContainsAny(u.Host, "* \t\r\n")
}

func (p RPCPolicy) allowsHost(host string) bool {
	if localHost(host) {
		return true
	}
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	for _, allowed := range p.Hosts {
		if strings.EqualFold(host, strings.Trim(allowed, "[]")) {
			return true
		}
	}
	return false
}

func (p RPCPolicy) allowsOrigin(origin string) bool {
	if !validOrigin(origin) {
		return false
	}
	u, _ := url.Parse(origin)
	// Extensions always need an exact opt-in, including on local RPC listeners.
	if !p.Public && (u.Scheme == "http" || u.Scheme == "https") && localHost(u.Host) {
		return true
	}
	for _, allowed := range p.Origins {
		if origin == allowed {
			return true
		}
	}
	return false
}

// The global budget bounds aggregate work even behind a proxy. Forwarded headers
// are intentionally not trusted to identify clients or relax these limits.
func rpcAdmission(next http.Handler, p RPCPolicy) http.Handler {
	active := make(chan struct{}, 32)
	budget := rate.NewLimiter(200, 200)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !p.allowsHost(r.Host) {
			http.Error(w, "invalid Host", http.StatusForbidden)
			return
		}
		origin := r.Header.Get("Origin")
		if origin != "" {
			if !p.allowsOrigin(origin) {
				http.Error(w, "invalid Origin", http.StatusForbidden)
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			method := r.Header.Get("Access-Control-Request-Method")
			if origin == "" || (method != http.MethodPost && method != http.MethodGet) {
				http.Error(w, "invalid preflight", http.StatusForbidden)
				return
			}
			for _, header := range strings.Split(r.Header.Get("Access-Control-Request-Headers"), ",") {
				if strings.TrimSpace(header) != "" && !strings.EqualFold(strings.TrimSpace(header), "content-type") {
					http.Error(w, "unsupported CORS header", http.StatusForbidden)
					return
				}
			}
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if !budget.Allow() {
			w.Header().Set("Retry-After", "1")
			http.Error(w, "RPC request budget exceeded", http.StatusTooManyRequests)
			return
		}
		select {
		case active <- struct{}{}:
			defer func() { <-active }()
		default:
			w.Header().Set("Retry-After", "1")
			http.Error(w, "RPC busy", http.StatusTooManyRequests)
			return
		}
		next.ServeHTTP(w, r)
	})
}
