package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"

	"superfast-node/internal/bootstrapnode"
	"superfast-node/internal/posnode"
	"superfast-node/internal/rpcnode"
)

func main() {
	config := flag.String("config", "", "isolated HotStuff-2 node JSON configuration")
	check := flag.Bool("check-config", false, "validate without opening a ledger or listener")
	mode := flag.String("mode", "fullnode", "fullnode, rpc or bootstrap")
	managed := flag.Bool("managed", false, "fullnode: gracefully stop when the supervisor stdin pipe closes")
	exportNetwork := flag.String("export-network", "", "export public HotStuff-2 network manifest without starting the node")
	profile := flag.String("init-desktop", "", "create a fresh desktop full-node profile directory")
	network := flag.String("network-manifest", "", "public HotStuff-2 network manifest for desktop initialization")
	rpcPort := flag.Int("rpc-port", 0, "new desktop loopback RPC port")
	p2pPort := flag.Int("p2p-port", 0, "new desktop loopback P2P port")
	genesisDirectory := flag.String("create-desktop-network", "", "prepare a fresh local four-validator network without starting nodes")
	genesisOptions := flag.String("genesis-options", "", "public desktop network options JSON")
	completeGenesis := flag.String("complete-desktop-network", "", "verify and attach four signed node ownership proofs")
	genesisProofs := flag.String("genesis-proofs", "", "public signed ownership proofs JSON")
	bootstrapRequest := flag.String("desktop-bootstrap", "", "public sequential desktop bootstrap request JSON")
	flag.Parse()
	if *bootstrapRequest != "" {
		result, err := posnode.DesktopBootstrapFromFile(*bootstrapRequest)
		if err != nil {
			fmt.Fprintln(os.Stderr, "desktop bootstrap:", err)
			os.Exit(1)
		}
		_ = json.NewEncoder(os.Stdout).Encode(result)
		return
	}
	if *genesisDirectory != "" || *completeGenesis != "" {
		var result any
		var err error
		if *genesisDirectory != "" && *completeGenesis != "" {
			err = fmt.Errorf("choose one desktop network operation")
		} else if *genesisDirectory != "" {
			var options posnode.DesktopGenesisOptions
			options, err = posnode.ReadDesktopGenesisOptions(*genesisOptions)
			if err == nil {
				result, err = posnode.CreateDesktopGenesis(*genesisDirectory, options)
			}
		} else {
			var proofs []posnode.NodeOwnership
			proofs, err = posnode.ReadDesktopGenesisProofs(*genesisProofs)
			if err == nil {
				err = posnode.CompleteDesktopGenesis(*completeGenesis, proofs)
				result = map[string]bool{"ok": err == nil}
			}
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, "desktop network:", err)
			os.Exit(1)
		}
		_ = json.NewEncoder(os.Stdout).Encode(result)
		return
	}
	if *profile != "" {
		result, err := posnode.CreateDesktopProfile(*network, *profile, *rpcPort, *p2pPort)
		if err != nil {
			fmt.Fprintln(os.Stderr, "desktop profile:", err)
			os.Exit(1)
		}
		_ = json.NewEncoder(os.Stdout).Encode(result)
		return
	}
	if *config == "" {
		fmt.Fprintln(os.Stderr, "superfast-node: -config is required")
		os.Exit(2)
	}
	var err error
	if *exportNetwork != "" {
		var data []byte
		data, err = posnode.ExportDesktopNetwork(*config)
		if err == nil {
			var file *os.File
			file, err = os.OpenFile(*exportNetwork, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
			if err == nil {
				_, err = file.Write(append(data, '\n'))
				if closeErr := file.Close(); err == nil {
					err = closeErr
				}
			}
		}
	} else if *managed && *mode != "fullnode" {
		err = fmt.Errorf("-managed requires -mode fullnode")
	} else if *check && *mode != "fullnode" {
		err = fmt.Errorf("-check-config currently requires -mode fullnode")
	} else if *check {
		err = posnode.CheckConfig(*config)
	} else {
		switch *mode {
		case "fullnode":
			if *managed {
				info, statErr := os.Stdin.Stat()
				if statErr != nil || info.Mode()&os.ModeNamedPipe == 0 {
					err = fmt.Errorf("-managed requires a private stdin pipe")
					break
				}
				ctx, cancel := parentPipeContext(context.Background(), os.Stdin)
				defer cancel()
				err = posnode.RunManaged(ctx, *config)
				// A quick user stop can close the pipe before initialization.
				// Preserve real startup/storage errors, including errors joined
				// with cancellation during logger and scope cleanup.
				if ctx.Err() != nil && onlyManagedCancellation(err) {
					err = nil
				}
			} else {
				err = posnode.Run(*config)
			}
		case "rpc":
			err = rpcnode.Run(*config)
		case "bootstrap":
			err = bootstrapnode.Run(*config)
		default:
			err = fmt.Errorf("unknown node mode %q", *mode)
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "superfast-node exited:", err)
		os.Exit(1)
	}
}
