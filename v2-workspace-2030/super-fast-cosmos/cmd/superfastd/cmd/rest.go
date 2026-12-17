package cmd

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/cosmos/cosmos-sdk/client"
	"github.com/cosmos/cosmos-sdk/server"
	"github.com/cosmos/cosmos-sdk/server/api"
	serverconfig "github.com/cosmos/cosmos-sdk/server/config"
	"golang.org/x/net/netutil"
	"golang.org/x/sync/errgroup"
	"google.golang.org/grpc"
	"superfast.local/cosmos/app"
	et "superfast.local/cosmos/x/economy/types"
)

func startREST(srv *server.Context, cc client.Context, a *app.App, cfg serverconfig.APIConfig, grpcServer *grpc.Server, policy RPCPolicy, group *errgroup.Group) (func() error, error) {
	listener, err := net.Listen("tcp", strings.TrimPrefix(cfg.Address, "tcp://"))
	if err != nil {
		return nil, err
	}
	apiServer := api.New(cc, srv.Logger, grpcServer)
	a.RegisterAPIRoutes(apiServer, cfg)
	apiServer.Router.HandleFunc("/superfast/economy/v1/state", func(w http.ResponseWriter, r *http.Request) {
		state, err := et.NewQueryClient(cc).State(r.Context(), &et.QueryStateRequest{})
		if err != nil {
			http.Error(w, "query unavailable", 503)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, state.StateJson)
	}).Methods("GET")
	apiServer.Router.PathPrefix("/").Handler(apiServer.GRPCGatewayRouter)
	handler := rpcAdmission(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && (r.Method != http.MethodPost || (r.URL.Path != "/cosmos/tx/v1beta1/txs" && r.URL.Path != "/cosmos/tx/v1beta1/simulate")) {
			http.Error(w, "unsupported API method", 405)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4<<20)
		apiServer.Router.ServeHTTP(w, r)
	}), policy)
	httpServer := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	done := make(chan struct{})
	group.Go(func() error {
		defer close(done)
		err := httpServer.Serve(netutil.LimitListener(listener, 128))
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	})
	srv.Logger.Info("Cosmos REST API listening", "address", cfg.Address)
	return func() error {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		err := httpServer.Shutdown(ctx)
		if err != nil {
			_ = httpServer.Close()
		}
		<-done
		return err
	}, nil
}
