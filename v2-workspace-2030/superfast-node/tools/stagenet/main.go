// stagenet creates disposable, local HotStuff-2 test identities. It never uses
// the genesis private key, modifies old ledgers, or starts processes itself.
package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"time"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	"superfast-node/internal/posnode"
	rpcclient "superfast-node/rpc/client"
	"superfast-node/structure"
	"superfast-node/utils"
)

type nodePlan struct {
	Index  int    `json:"index"`
	RPC    string `json:"rpc"`
	Config string `json:"config"`
	PeerID string `json:"peer_id"`
}
type plan struct {
	ChainID   string     `json:"chain_id"`
	Root      string     `json:"root"`
	CreatedAt string     `json:"created_at"`
	Nodes     []nodePlan `json:"nodes"`
	Users     []string   `json:"user_addresses"`
	UserSeeds []string   `json:"user_seeds,omitempty"`
}

func main() {
	mode := flag.String("mode", "prepare", "prepare, status, transfers, contracts, erc20, sync-prepare, sync-measure or monitor")
	root := flag.String("root", "", "new isolated root, or existing prepared root")
	rpcPort := flag.Int("rpc-port", 36551, "first local RPC port")
	p2pPort := flag.Int("p2p-port", 36651, "first local TCP P2P port")
	count := flag.Int("count", 128, "number of signed transfers")
	users := flag.Int("users", 8, "synthetic genesis users in a fresh stage (4..8192); total funding does not increase")
	rate := flag.Int("rate", 0, "throughput mode offered native transfers/second; zero sends a bounded burst")
	workers := flag.Int("workers", 16, "throughput mode concurrent batch clients (1..64)")
	loadKind := flag.String("load-kind", "erc20-transfer", "contract-throughput: erc20-transfer, erc20-transferfrom or mixed")
	verifyLoad := flag.Bool("verify-load", true, "verify every native receipt after timed load (false is diagnostic only)")
	duration := flag.Duration("duration", time.Minute, "monitor duration")
	flag.Parse()
	if *root == "" {
		fail(fmt.Errorf("root is required"))
	}
	abs, err := filepath.Abs(*root)
	if err != nil {
		fail(err)
	}
	switch *mode {
	case "prepare":
		err = prepare(abs, *rpcPort, *p2pPort, *users)
	case "status":
		err = status(abs)
	case "transfers":
		err = transfers(abs, *count)
	case "throughput":
		err = throughput(abs, *count, *rate, *workers, *verifyLoad)
	case "validate-throughput":
		err = validateNativeLoadOffline(abs)
	case "validate-contract-throughput":
		err = validateStageLoadOffline(abs, *loadKind)
	case "contract-throughput":
		err = contractThroughput(abs, *count, *rate, *workers, *loadKind)
	case "monitor":
		err = monitor(abs, *duration)
	case "contracts":
		err = contracts(abs)
	case "erc20":
		err = erc20(abs)
	case "sync-prepare":
		err = prepareSyncObserver(abs)
	case "sync-measure":
		err = measureSync(abs)
	default:
		err = fmt.Errorf("unknown mode")
	}
	if err != nil {
		fail(err)
	}
}
func fail(err error) { fmt.Fprintln(os.Stderr, err); os.Exit(1) }
func save(path string, value any, mode os.FileMode) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(data, '\n'), mode)
}
func randomSeed() (string, error) {
	var data [32]byte
	_, err := rand.Read(data[:])
	return hex.EncodeToString(data[:]), err
}
func pair(seed string) (structure.SuperfastKeyPair, error) {
	return structure.KeyPairFromSeed(utils.SHA256([]byte(seed)))
}
func prepare(root string, rpcPort, p2pPort int, userCounts ...int) error {
	userCount := 8
	if len(userCounts) > 0 {
		userCount = userCounts[0]
	}
	if userCount < 4 || userCount > 8192 {
		return fmt.Errorf("stage requires 4..8192 synthetic funded users")
	}
	if _, err := os.Stat(root); !os.IsNotExist(err) {
		return fmt.Errorf("stage root must not already exist")
	}
	ports := map[int]bool{}
	for _, base := range []int{rpcPort, p2pPort} {
		for i := 0; i < 4; i++ {
			port := base + i
			if port < 1024 || port > 65535 || ports[port] {
				return fmt.Errorf("invalid or overlapping ports")
			}
			ports[port] = true
			listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
			if err != nil {
				return err
			}
			listener.Close()
		}
	}
	for _, name := range []string{"bin", "config", "keys", "logs", "data"} {
		if err := os.MkdirAll(filepath.Join(root, name), 0700); err != nil {
			return err
		}
	}
	suffix, err := randomSeed()
	if err != nil {
		return err
	}
	p := plan{Root: root, ChainID: "superfast-stage-" + time.Now().UTC().Format("20060102-150405") + "-" + suffix[:8], CreatedAt: time.Now().UTC().Format(time.RFC3339)}
	identities := make([]map[string]string, 4)
	validators := make([]map[string]any, 4)
	for i := 0; i < 4; i++ {
		identities[i] = map[string]string{}
		for _, purpose := range []string{"peer", "staker", "validator", "consensus"} {
			seed, err := randomSeed()
			if err != nil {
				return err
			}
			identities[i][purpose] = seed
		}
		peer, err := posnode.PeerIDFromSeed(identities[i]["peer"])
		if err != nil {
			return err
		}
		p.Nodes = append(p.Nodes, nodePlan{Index: i + 1, RPC: fmt.Sprintf("http://127.0.0.1:%d/", rpcPort+i), Config: filepath.Join(root, "config", fmt.Sprintf("node%d.json", i+1)), PeerID: peer})
		validators[i] = map[string]any{"staker_seed": identities[i]["staker"], "validator_seed": identities[i]["validator"], "consensus_seed": identities[i]["consensus"], "peer_id": peer, "stake_lamports": 100_000_000, "commission_bps": 500}
	}
	funded := []map[string]any{}
	for i := 0; i < userCount; i++ {
		seed, err := randomSeed()
		if err != nil {
			return err
		}
		key, err := pair(seed)
		if err != nil {
			return err
		}
		p.UserSeeds = append(p.UserSeeds, seed)
		p.Users = append(p.Users, key.PublicKey.String())
		funded = append(funded, map[string]any{"address": key.PublicKey.String(), "lamports": uint64(8_000_000_000_000_000) / uint64(userCount)})
		if err := save(filepath.Join(root, "keys", fmt.Sprintf("user%d.json", i+1)), map[string]string{"private_key_base64": base64.StdEncoding.EncodeToString(key.PrivateKey), "public_key_base64": base64.StdEncoding.EncodeToString(key.PublicKey[:])}, 0600); err != nil {
			return err
		}
	}
	genesis := map[string]any{"initial_supply_lamports": uint64(10_000_000_000_000_000_000), "treasury_address": "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP", "funded_accounts": funded, "initial_validators": validators}
	genesisMs := time.Now().UnixMilli()
	for i := 0; i < 4; i++ {
		peers := []map[string]any{}
		for j := 0; j < 4; j++ {
			if i != j {
				peers = append(peers, map[string]any{"peer_id": p.Nodes[j].PeerID, "ip": "127.0.0.1", "port": p2pPort + j, "network": "tcp", "role": "bootnode", "roles": []string{"bootnode"}, "capabilities": []string{"relay", "dht"}, "rpc_url": p.Nodes[j].RPC})
			}
		}
		config := map[string]any{"node_mode": "fullnode", "chain_id": p.ChainID, "environment": "stage", "production": false, "node_name": fmt.Sprintf("superfast-stage-%d", i+1), "data_path": filepath.Join(root, "data", fmt.Sprintf("node%d", i+1)), "consensus_protocol": consensus.HotStuff2Protocol, "hotstuff2_delay_bound_millis": 50, "hotstuff2_view_timeout_millis": 1000, "listen_ip": "127.0.0.1", "listen_port": p2pPort + i, "advertised_ip": "127.0.0.1", "advertised_port": p2pPort + i, "network": "tcp", "rpc_enabled": true, "rpc_listen_ip": "127.0.0.1", "rpc_port": rpcPort + i, "allow_insecure_p2p": false, "peer_seed": identities[i]["peer"], "staker_seed": identities[i]["staker"], "validator_seed": identities[i]["validator"], "consensus_seed": identities[i]["consensus"], "node_features": map[string]any{"bootnode_enabled": true, "wallet_pairing_enabled": false}, "validator_enabled": true, "consensus_enabled": true, "auto_register": false, "stake_lamports": 100_000_000, "slot_millis": 400, "epoch_slots": 8, "finality_depth": 1, "turbine_fanout": 2, "transaction_leader_forward_slots": 32, "genesis_start_unix_millis": genesisMs, "consensus_policy": map[string]any{"multi_validator_threshold": 4}, "emergency_recovery": map[string]any{"enabled": false}, "economic_policy": structure.DefaultStageEconomicPolicy(), "genesis": genesis, "bootstrap_peers": peers, "logging": map[string]any{"directory": filepath.Join(root, "logs", fmt.Sprintf("node%d", i+1)), "filename": "node.log", "level": "info", "max_size_mb": 10, "max_backups": 3, "retention_days": 7, "console": false}}
		if err := save(p.Nodes[i].Config, config, 0600); err != nil {
			return err
		}
	}
	if err := save(filepath.Join(root, "private-plan.json"), p, 0600); err != nil {
		return err
	}
	p.UserSeeds = nil
	if err := save(filepath.Join(root, "manifest.json"), p, 0644); err != nil {
		return err
	}
	fmt.Println(filepath.Join(root, "manifest.json"))
	return nil
}
func load(root string) (plan, error) {
	var p plan
	data, err := os.ReadFile(filepath.Join(root, "private-plan.json"))
	if err == nil {
		err = json.Unmarshal(data, &p)
	}
	return p, err
}

var client = rpcclient.New(16 << 20)

func request(endpoint, method string, params any, target any) error {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	return client.Call(ctx, endpoint, method, params, target)
}
func status(root string) error {
	p, err := load(root)
	if err != nil {
		return err
	}
	for _, node := range p.Nodes {
		var result any
		err := request(node.RPC, "getNodeStatus", []any{}, &result)
		if err != nil {
			fmt.Printf("node%d: %v\n", node.Index, err)
		} else {
			data, _ := json.Marshal(result)
			fmt.Printf("node%d %s\n", node.Index, data)
		}
	}
	return nil
}

type latest struct {
	Blockhash    string
	Slot, Height uint64
}

func transfers(root string, count int) error {
	if count < 1 || count > 100000 {
		return fmt.Errorf("count must be 1..100000")
	}
	p, err := load(root)
	if err != nil {
		return err
	}
	started := time.Now()
	signatures := []string{}
	for i := 0; i < count; i++ {
		key, err := pair(p.UserSeeds[i%len(p.UserSeeds)])
		if err != nil {
			return err
		}
		recipient, err := structure.PublicKeyFromBase58(p.Users[(i+1)%len(p.Users)])
		if err != nil {
			return err
		}
		var head latest
		if err := request(p.Nodes[i%4].RPC, "getLatestBlockhash", []any{}, &head); err != nil {
			return err
		}
		hash, err := structure.HashFromBase58(head.Blockhash)
		if err != nil {
			return err
		}
		tx, err := blockchain.NewTransferTransaction(key, recipient, uint64(10000+i), hash)
		if err != nil {
			return err
		}
		wire, err := tx.MarshalBinary()
		if err != nil {
			return err
		}
		var result string
		if err := request(p.Nodes[i%4].RPC, "sendTransaction", []any{base64.StdEncoding.EncodeToString(wire)}, &result); err != nil {
			return fmt.Errorf("transfer %d: %w", i, err)
		}
		id, _ := tx.TxIDString()
		if result != id {
			return fmt.Errorf("RPC returned a different signature")
		}
		signatures = append(signatures, id)
	}
	deadline := time.Now().Add(2 * time.Minute)
	for _, signature := range signatures {
		for _, node := range p.Nodes {
			for {
				var detail struct {
					Found, Finalized         bool
					Status, Error            string
					ExecutionStatusAvailable bool `json:"execution_status_available"`
				}
				if err := request(node.RPC, "getTransaction", []any{signature}, &detail); err != nil {
					return err
				}
				if detail.Finalized {
					if (detail.Status != "confirmed" && detail.Status != "finalized") || detail.Error != "" {
						return fmt.Errorf("finalized transfer failure: %s %s", detail.Status, detail.Error)
					}
					break
				}
				if time.Now().After(deadline) {
					return fmt.Errorf("not finalized on node%d: %s", node.Index, signature)
				}
				time.Sleep(50 * time.Millisecond)
			}
		}
	}
	report := map[string]any{"count": count, "all_four_finalized": true, "elapsed_seconds": time.Since(started).Seconds(), "signatures": signatures, "chain_id": p.ChainID}
	if err := save(filepath.Join(root, "transfers-report.json"), report, 0644); err != nil {
		return err
	}
	fmt.Printf("%d signed transfers finalized on all four nodes in %s\n", count, time.Since(started))
	return nil
}
