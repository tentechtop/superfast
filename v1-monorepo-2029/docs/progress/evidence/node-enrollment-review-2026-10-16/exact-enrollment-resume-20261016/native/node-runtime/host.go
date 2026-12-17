// Copyright 2026 Superfast contributors.
// SPDX-License-Identifier: Apache-2.0
// Package infraruntime binds existing local runtime APIs to a durable process
// lifecycle. It does not initialize, execute, synchronize or authenticate a chain.
package infraruntime

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"time"

	"superfast.local/node/infra-runtime/internal/boot"
	"superfast.local/node/infra-runtime/internal/recovery"
	"superfast.local/node/internal/api"
	"superfast.local/node/internal/runtime"
)

type Config struct {
	DataDir                       string
	Listen                        string
	NetworkID                     string
	ChainIDLE                     string
	GenesisHash                   string
	DevelopmentBootstrap          string
	InitializeDevelopmentRecovery bool
}

type Started struct {
	Event               string           `json:"event"`
	Endpoint            string           `json:"endpoint"`
	InstanceID          string           `json:"instanceId"`
	Storage             boot.Status      `json:"storage"`
	ChainInitialized    bool             `json:"chainInitialized"`
	DevelopmentRecovery *recovery.Status `json:"developmentRecovery,omitempty"`
}

// Run follows the reference node's context-driven startup/stop ownership, using
// the existing Superfast API and sync Pebble adapter. Bind errors precede DB IO;
// the startup event follows the durable running record, never precedes it.
func Run(ctx context.Context, cfg Config, output io.Writer) (result error) {
	if err := ctx.Err(); err != nil {
		return err
	}
	if output == nil {
		return errors.New("infra: startup output is required")
	}
	network, err := boot.ParseNetwork(cfg.NetworkID, cfg.ChainIDLE, cfg.GenesisHash)
	if err != nil {
		return err
	}
	if cfg.InitializeDevelopmentRecovery && cfg.DevelopmentBootstrap == "" {
		return recovery.ErrEnrollment
	}
	var development recovery.File
	if cfg.DevelopmentBootstrap != "" {
		development, err = recovery.Load(cfg.DevelopmentBootstrap, network)
		if err != nil {
			return err
		}
	}
	if err := api.ValidateListen(cfg.Listen); err != nil {
		return err
	}
	service, err := runtime.New()
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		return err
	}
	defer listener.Close()
	session, err := boot.Open(cfg.DataDir, network)
	if err != nil {
		return err
	}
	defer func() {
		if err := session.Abort(); err != nil && !errors.Is(result, err) {
			result = errors.Join(result, err)
		}
	}()
	status, err := session.Snapshot()
	if err != nil {
		return err
	}
	var recovered *recovery.Session
	var recoveryStatus *recovery.Status
	if cfg.DevelopmentBootstrap != "" {
		recovered, err = recovery.Open(cfg.DataDir, development, cfg.InitializeDevelopmentRecovery, session)
		if err != nil {
			return err
		}
		defer func() {
			if err := recovered.Close(); err != nil && !errors.Is(result, err) {
				result = errors.Join(result, err)
			}
		}()
		_, view, err := recovered.Snapshot()
		if err != nil {
			return err
		}
		recoveryStatus = &view
	} else {
		_, exists, err := session.LoadReplayPoint()
		if err != nil {
			return err
		}
		if exists {
			return errors.New("infra: development bootstrap is required for this data directory")
		}
		pending, err := session.HasDevelopmentEnrollment()
		if err != nil {
			return err
		}
		if pending {
			return errors.New("infra: development bootstrap is required for pending enrollment")
		}
	}
	server := api.Server(api.Handler(service))
	defer server.Close()
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	if err := json.NewEncoder(output).Encode(Started{
		Event: "infra_started", Endpoint: "http://" + listener.Addr().String(),
		InstanceID: service.Snapshot().InstanceId, Storage: status,
		DevelopmentRecovery: recoveryStatus,
	}); err != nil {
		return err
	}
	select {
	case err := <-done:
		// Unexpected server termination is an aborted boot, including an otherwise
		// clean HTTP ErrServerClosed outside this owner's cancellation sequence.
		if err == nil || errors.Is(err, http.ErrServerClosed) {
			return errors.New("infra: runtime server stopped unexpectedly")
		}
		return err
	case <-ctx.Done():
		stop, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(stop); err != nil {
			return err
		}
		if err := <-done; err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		if recovered != nil {
			if err := recovered.Close(); err != nil {
				return err
			}
		}
		return session.Close()
	}
}
