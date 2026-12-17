// A loopback-only, read-only REST bridge for a locally running superfast node
// whose Cosmos REST server is disabled. It does not start or reconfigure a node.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/cosmos/cosmos-sdk/client/grpc/cmtservice"
	codectypes "github.com/cosmos/cosmos-sdk/codec/types"
	"github.com/cosmos/cosmos-sdk/std"
	sdk "github.com/cosmos/cosmos-sdk/types"
	bank "github.com/cosmos/cosmos-sdk/x/bank/types"
	distribution "github.com/cosmos/cosmos-sdk/x/distribution/types"
	staking "github.com/cosmos/cosmos-sdk/x/staking/types"
	gateway "github.com/cosmos/gogogateway"
	"github.com/grpc-ecosystem/grpc-gateway/runtime"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

var (
	chainPattern = regexp.MustCompile(`^superfast-(?:(?:local|testnet)-)?[1-9][0-9]{0,14}$`)
	account      = `superfast1[023456789acdefghjklmnpqrstuvwxyz]{38}`
	validator    = `superfastvaloper1[023456789acdefghjklmnpqrstuvwxyz]{38}`
	allowedPaths = []*regexp.Regexp{
		regexp.MustCompile(`^/cosmos/base/tendermint/v1beta1/node_info$`),
		regexp.MustCompile(`^/cosmos/bank/v1beta1/spendable_balances/` + account + `/by_denom$`),
		regexp.MustCompile(`^/cosmos/staking/v1beta1/delegations/` + account + `$`),
		regexp.MustCompile(`^/cosmos/staking/v1beta1/delegators/` + account + `/unbonding_delegations$`),
		regexp.MustCompile(`^/cosmos/distribution/v1beta1/delegators/` + account + `/rewards$`),
		regexp.MustCompile(`^/cosmos/staking/v1beta1/params$`),
		regexp.MustCompile(`^/cosmos/staking/v1beta1/validators$`),
		regexp.MustCompile(`^/cosmos/distribution/v1beta1/validators/` + validator + `/commission$`),
	}
	cursorPattern = regexp.MustCompile(`^[A-Za-z0-9+/]+={0,2}$`)
)

func loopbackAddress(address string) error {
	host, port, err := net.SplitHostPort(address)
	if err != nil || net.ParseIP(host) == nil || !net.ParseIP(host).IsLoopback() {
		return errors.New("address must use a numeric loopback IP and port")
	}
	value, err := strconv.Atoi(port)
	if err != nil || value < 1 || value > 65535 {
		return errors.New("invalid port")
	}
	return nil
}

func allowedQuery(values url.Values) bool {
	for name, list := range values {
		if len(list) != 1 {
			return false
		}
		value := list[0]
		switch name {
		case "denom":
			if value != "asfast" {
				return false
			}
		case "pagination.limit":
			limit, err := strconv.Atoi(value)
			if err != nil || limit < 1 || limit > 100 {
				return false
			}
		case "pagination.key":
			if len(value) > 512 || !cursorPattern.MatchString(value) {
				return false
			}
		default:
			return false
		}
	}
	return true
}

func readOnlyHandler(host string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method != http.MethodGet || r.Host != host || r.Header.Get("Origin") != "" ||
			r.ContentLength > 0 || len(r.RequestURI) > 2048 || r.URL.RawPath != "" || !allowedQuery(r.URL.Query()) {
			http.Error(w, "request rejected", http.StatusForbidden)
			return
		}
		for _, path := range allowedPaths {
			if path.MatchString(r.URL.Path) {
				next.ServeHTTP(w, r)
				return
			}
		}
		http.NotFound(w, r)
	})
}

func run(listen, target, expected string) error {
	if err := loopbackAddress(listen); err != nil {
		return fmt.Errorf("listen: %w", err)
	}
	if err := loopbackAddress(target); err != nil {
		return fmt.Errorf("gRPC target: %w", err)
	}
	if !chainPattern.MatchString(expected) {
		return errors.New("explicit superfast chain ID is required")
	}

	config := sdk.GetConfig()
	config.SetBech32PrefixForAccount("superfast", "superfastpub")
	config.SetBech32PrefixForValidator("superfastvaloper", "superfastvaloperpub")
	config.SetBech32PrefixForConsensusNode("superfastvalcons", "superfastvalconspub")
	registry := codectypes.NewInterfaceRegistry()
	std.RegisterInterfaces(registry)
	bank.RegisterInterfaces(registry)
	staking.RegisterInterfaces(registry)
	distribution.RegisterInterfaces(registry)

	conn, err := grpc.NewClient("passthrough:///"+target, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		return err
	}
	defer conn.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	info, err := cmtservice.NewServiceClient(conn).GetNodeInfo(ctx, &cmtservice.GetNodeInfoRequest{})
	cancel()
	if err != nil {
		return fmt.Errorf("query node identity: %w", err)
	}
	if info.DefaultNodeInfo == nil || info.DefaultNodeInfo.Network != expected {
		return errors.New("gRPC node identity does not match the requested chain")
	}

	marshaler := &gateway.JSONPb{EmitDefaults: true, OrigName: true, AnyResolver: registry}
	mux := runtime.NewServeMux(runtime.WithMarshalerOption(runtime.MIMEWildcard, marshaler))
	registrations := []func(context.Context, *runtime.ServeMux, *grpc.ClientConn) error{
		cmtservice.RegisterServiceHandler,
		bank.RegisterQueryHandler,
		staking.RegisterQueryHandler,
		distribution.RegisterQueryHandler,
	}
	for _, register := range registrations {
		if err := register(context.Background(), mux, conn); err != nil {
			return err
		}
	}
	listener, err := net.Listen("tcp", listen)
	if err != nil {
		return err
	}
	defer listener.Close()
	server := &http.Server{
		Handler:           readOnlyHandler(listen, mux),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    16 * 1024,
	}
	log.Printf("Read-only bridge listening on %s for %s", listen, expected)
	return server.Serve(listener)
}

func main() {
	listen := flag.String("listen", "127.0.0.1:19117", "loopback-only HTTP listen address")
	target := flag.String("grpc", "", "loopback-only node gRPC address")
	chain := flag.String("chain", "", "expected Cosmos chain ID")
	flag.Parse()
	if flag.NArg() != 0 || strings.TrimSpace(*target) == "" {
		log.Fatal("supply -grpc and -chain")
	}
	if err := run(*listen, *target, *chain); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
