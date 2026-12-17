package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"superfast.local/node/internal/api"
	"superfast.local/node/internal/runtime"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	listen := flag.String("listen", "127.0.0.1:19100", "local runtime endpoint (loopback IP only)")
	version := flag.Bool("version", false, "print software version")
	flag.Parse()
	if flag.NArg() != 0 {
		return errors.New("unexpected positional argument")
	}
	if *version {
		fmt.Println(runtime.SoftwareVersion)
		return nil
	}
	if err := api.ValidateListen(*listen); err != nil {
		return err
	}
	service, err := runtime.New()
	if err != nil {
		return fmt.Errorf("create runtime: %w", err)
	}
	listener, err := net.Listen("tcp", *listen)
	if err != nil {
		return fmt.Errorf("listen: %w", err)
	}
	defer listener.Close()
	server := api.Server(api.Handler(service))
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	if err := json.NewEncoder(os.Stdout).Encode(map[string]string{
		"event": "runtime_started", "endpoint": "http://" + listener.Addr().String(),
		"instanceId": service.Snapshot().InstanceId,
	}); err != nil {
		_ = server.Close()
		return err
	}
	select {
	case err := <-done:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
		stop, release := context.WithTimeout(context.Background(), 5*time.Second)
		defer release()
		if err := server.Shutdown(stop); err != nil {
			_ = server.Close()
			return err
		}
		return nil
	}
}
