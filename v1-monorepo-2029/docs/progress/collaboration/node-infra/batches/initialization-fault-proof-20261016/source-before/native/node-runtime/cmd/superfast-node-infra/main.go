// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	infraruntime "superfast.local/node/infra-runtime"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	var cfg infraruntime.Config
	flag.StringVar(&cfg.DataDir, "data-dir", "", "dedicated absolute private node data directory")
	flag.StringVar(&cfg.Listen, "listen", "127.0.0.1:19101", "read-only runtime endpoint (loopback IP only)")
	flag.StringVar(&cfg.NetworkID, "network-id", "", "required configured network ID (64 lowercase hex characters)")
	flag.StringVar(&cfg.ChainIDLE, "chain-id-le", "", "required chain ID container (32 bytes, little endian, lowercase hex)")
	flag.StringVar(&cfg.GenesisHash, "genesis-hash", "", "required configured genesis hash (64 lowercase hex characters)")
	flag.StringVar(&cfg.DevelopmentBootstrap, "development-bootstrap", "", "explicit unverified development bootstrap JSON; enables signed-state replay, no funds RPC")
	flag.BoolVar(&cfg.InitializeDevelopmentRecovery, "initialize-development-recovery", false, "request first-boot development enrollment; same sealed enrollment may resume without this flag; never repair or reset")
	flag.Parse()
	if flag.NArg() != 0 {
		return errors.New("unexpected positional argument")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return infraruntime.Run(ctx, cfg, os.Stdout)
}
