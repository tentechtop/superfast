package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"superfast-node/consensus"
	"superfast-node/internal/posnode"
	"superfast-node/rpc"
)

// The observer is a fresh fifth process, never a member of the genesis committee.
// RawMessage preserves the exact uint64 supply and allocation amounts in genesis.
type syncObserverPlan struct {
	nodePlan
	ChainID       string `json:"chain_id"`
	DataPath      string `json:"data_path"`
	LogPath       string `json:"log_path"`
	InitialHeight uint64 `json:"initial_height"`
	PreparedAt    string `json:"prepared_at"`
}

func syncConfig(path string) (map[string]json.RawMessage, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var config map[string]json.RawMessage
	if err := json.Unmarshal(data, &config); err != nil {
		return nil, err
	}
	return config, nil
}

func syncConfigValue[T any](config map[string]json.RawMessage, key string) (T, error) {
	var value T
	if err := json.Unmarshal(config[key], &value); err != nil {
		return value, fmt.Errorf("stage sync: invalid config %s: %w", key, err)
	}
	return value, nil
}

func syncPathWithin(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	return err == nil && rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)
}

func syncRPCPort(endpoint string) (int, error) {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return 0, fmt.Errorf("stage sync: RPC must be an explicit HTTP 127.0.0.1 endpoint")
	}
	var port int
	if _, err := fmt.Sscanf(u.Port(), "%d", &port); err != nil || port < 1024 || port > 65535 || fmt.Sprint(port) != u.Port() {
		return 0, fmt.Errorf("stage sync: invalid RPC port")
	}
	return port, nil
}

func prepareSyncObserver(root string) error {
	p, err := load(root)
	if err != nil {
		return err
	}
	abs, err := filepath.Abs(root)
	if err != nil {
		return err
	}
	if !strings.EqualFold(filepath.Clean(p.Root), abs) || !strings.HasPrefix(p.ChainID, "superfast-stage-") || !strings.HasPrefix(filepath.Base(abs), "superfast-stage-") || len(p.Nodes) != 4 {
		return fmt.Errorf("stage sync: requires a disposable four-node superfast-stage plan")
	}
	// Never permit a generated identity/config to be written outside ignored tmp.
	if !strings.EqualFold(filepath.Base(filepath.Dir(abs)), "tmp") {
		return fmt.Errorf("stage sync: root must be a dedicated child of tmp")
	}
	var source map[string]json.RawMessage
	var baseRPC, baseP2P int
	usedPorts := make(map[int]bool)
	for index, node := range p.Nodes {
		if node.Index != index+1 || !syncPathWithin(filepath.Join(abs, "config"), node.Config) {
			return fmt.Errorf("stage sync: invalid node index or config path")
		}
		config, err := syncConfig(node.Config)
		if err != nil {
			return err
		}
		chain, err := syncConfigValue[string](config, "chain_id")
		if err != nil || chain != p.ChainID {
			return fmt.Errorf("stage sync: source chain mismatch")
		}
		environment, err := syncConfigValue[string](config, "environment")
		if err != nil || environment != "stage" {
			return fmt.Errorf("stage sync: source environment is not stage")
		}
		production, err := syncConfigValue[bool](config, "production")
		if err != nil || production {
			return fmt.Errorf("stage sync: production configuration is forbidden")
		}
		protocol, err := syncConfigValue[string](config, "consensus_protocol")
		if err != nil || protocol != consensus.HotStuff2Protocol {
			return fmt.Errorf("stage sync: requires HotStuff-2")
		}
		for _, field := range []string{"listen_ip", "advertised_ip", "rpc_listen_ip"} {
			ip, err := syncConfigValue[string](config, field)
			if err != nil || ip != "127.0.0.1" {
				return fmt.Errorf("stage sync: %s must be 127.0.0.1", field)
			}
		}
		dataPath, err := syncConfigValue[string](config, "data_path")
		if err != nil || !syncPathWithin(filepath.Join(abs, "data"), dataPath) {
			return fmt.Errorf("stage sync: existing data path escapes stage")
		}
		rpcPort, err := syncRPCPort(node.RPC)
		if err != nil {
			return err
		}
		configuredRPC, err := syncConfigValue[int](config, "rpc_port")
		if err != nil || configuredRPC != rpcPort {
			return fmt.Errorf("stage sync: RPC config and manifest disagree")
		}
		p2pPort, err := syncConfigValue[int](config, "listen_port")
		if err != nil || p2pPort < 1024 || p2pPort > 65535 || usedPorts[rpcPort] || usedPorts[p2pPort] || rpcPort == p2pPort {
			return fmt.Errorf("stage sync: invalid or overlapping existing ports")
		}
		usedPorts[rpcPort], usedPorts[p2pPort] = true, true
		if index == 0 {
			source, baseRPC, baseP2P = config, rpcPort, p2pPort
		} else if rpcPort != baseRPC+index || p2pPort != baseP2P+index || !bytes.Equal(bytes.TrimSpace(source["genesis"]), bytes.TrimSpace(config["genesis"])) {
			return fmt.Errorf("stage sync: node topology or genesis differs")
		}
	}
	observer := syncObserverPlan{nodePlan: nodePlan{Index: 5, RPC: fmt.Sprintf("http://127.0.0.1:%d/", baseRPC+10), Config: filepath.Join(abs, "config", "node5.json")}, ChainID: p.ChainID, DataPath: filepath.Join(abs, "data", "node5"), LogPath: filepath.Join(abs, "logs", "node5.log"), PreparedAt: time.Now().UTC().Format(time.RFC3339Nano)}
	manifestPath := filepath.Join(abs, "sync-observer.json")
	for _, path := range []string{observer.Config, observer.DataPath, observer.LogPath, manifestPath} {
		if _, err := os.Lstat(path); !os.IsNotExist(err) {
			return fmt.Errorf("stage sync: observer output already exists: %s", path)
		}
	}
	for _, port := range []int{baseRPC + 10, baseP2P + 10} {
		if port > 65535 || usedPorts[port] {
			return fmt.Errorf("stage sync: observer ports overlap or exceed range")
		}
		listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
		if err != nil {
			return fmt.Errorf("stage sync: observer port is occupied: %w", err)
		}
		listener.Close()
		usedPorts[port] = true
	}
	set := func(key string, value any) { source[key], _ = json.Marshal(value) }
	for _, purpose := range []string{"peer", "staker", "validator", "consensus"} {
		seed, err := randomSeed()
		if err != nil {
			return err
		}
		set(purpose+"_seed", seed)
		if purpose == "peer" {
			observer.PeerID, err = posnode.PeerIDFromSeed(seed)
			if err != nil {
				return err
			}
		}
	}
	set("node_name", "superfast-stage-sync-observer")
	set("data_path", observer.DataPath)
	set("rpc_port", baseRPC+10)
	set("listen_port", baseP2P+10)
	set("advertised_port", baseP2P+10)
	set("node_role", "full")
	set("node_roles", []string{"full"})
	set("node_capabilities", []string{"relay", "state_sync", "dht"})
	set("node_features", map[string]any{"bootnode_enabled": false, "wallet_pairing_enabled": false})
	set("validator_enabled", false)
	set("consensus_enabled", false)
	set("auto_register", false)
	set("bootstrap_peers", []map[string]any{{"peer_id": p.Nodes[0].PeerID, "ip": "127.0.0.1", "port": baseP2P, "network": "tcp", "role": "bootnode", "roles": []string{"bootnode"}, "capabilities": []string{"relay", "dht"}, "rpc_url": p.Nodes[0].RPC}})
	if err := save(observer.Config, source, 0600); err != nil {
		return err
	}
	if err := save(manifestPath, observer, 0644); err != nil {
		return err
	}
	fmt.Println(manifestPath)
	return nil
}

type syncNodeStatus struct {
	ChainID          string `json:"chain_id"`
	ChainIdentity    string `json:"chain_identity_hash"`
	GenesisHash      string `json:"genesis_hash"`
	PeerID           string `json:"peer_id"`
	ValidatorEnabled bool   `json:"validator_enabled"`
	ConsensusEnabled bool   `json:"consensus_enabled"`
	HeadHeight       uint64 `json:"head_height"`
	FinalizedHeight  uint64 `json:"finalized_height"`
	FinalizedSlot    uint64 `json:"finalized_slot"`
	FinalizedHash    string `json:"finalized_hash"`
	Consensus        struct {
		Protocol string `json:"protocol"`
	} `json:"consensus"`
}

// Measures a fixed finalized prefix, not the time to generate new blocks. RPC
// getBlock takes a view/slot, so samples always retain the actual source slots.
func measureSync(root string) (resultErr error) {
	p, err := load(root)
	if err != nil || len(p.Nodes) != 4 || !strings.HasPrefix(p.ChainID, "superfast-stage-") {
		return fmt.Errorf("stage sync: invalid stage plan: %v", err)
	}
	var observer syncObserverPlan
	data, err := os.ReadFile(filepath.Join(root, "sync-observer.json"))
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, &observer); err != nil {
		return err
	}
	if observer.ChainID != p.ChainID || observer.Index != 5 || observer.InitialHeight != 0 {
		return fmt.Errorf("stage sync: invalid fresh observer manifest")
	}
	if _, err := syncRPCPort(observer.RPC); err != nil {
		return err
	}
	if _, err := syncRPCPort(p.Nodes[0].RPC); err != nil {
		return err
	}
	started := time.Now()
	timing := "measure entry time; excludes earlier observer startup and is an approximate lower bound"
	var startRecord struct {
		StartedAt string `json:"started_at"`
	}
	if data, err := os.ReadFile(filepath.Join(root, "sync-started.json")); err == nil {
		if err := json.Unmarshal(data, &startRecord); err != nil {
			return err
		}
		parsed, err := time.Parse(time.RFC3339Nano, startRecord.StartedAt)
		if err != nil || parsed.After(started) {
			return fmt.Errorf("stage sync: invalid pre-launch started_at")
		}
		started, timing = parsed, "UTC pre-launch timestamp from sync-started.json; includes observer startup and RPC polling"
	}
	report := map[string]any{"chain_id": p.ChainID, "started_at": started.UTC().Format(time.RFC3339Nano), "timing_basis": timing, "initial_height": 0, "source_rpc": p.Nodes[0].RPC, "observer_rpc": observer.RPC, "million_blocks_measured": false, "topology": "fresh local process over authenticated TCP loopback; not WAN", "success": false}
	defer func() {
		report["finished_at"] = time.Now().UTC().Format(time.RFC3339Nano)
		if resultErr != nil {
			report["error"] = resultErr.Error()
		}
		if err := save(filepath.Join(root, "sync-report.json"), report, 0644); err != nil && resultErr == nil {
			resultErr = err
		}
	}()
	var source syncNodeStatus
	if err := request(p.Nodes[0].RPC, "getNodeStatus", []any{}, &source); err != nil {
		return err
	}
	if source.ChainID != p.ChainID || source.GenesisHash == "" || source.ChainIdentity == "" || source.Consensus.Protocol != consensus.HotStuff2Protocol || source.FinalizedHeight < 3 || source.FinalizedSlot == 0 {
		return fmt.Errorf("stage sync: invalid finalized source identity or insufficient history")
	}
	report["source_at_start"], report["target_height"], report["target_slot"] = source, source.FinalizedHeight, source.FinalizedSlot
	var target rpc.BlockResult
	if err := request(p.Nodes[0].RPC, "getBlock", []any{source.FinalizedSlot}, &target); err != nil {
		return err
	}
	if target.Height != source.FinalizedHeight || target.Blockhash != source.FinalizedHash || target.StateRoot == "" {
		return fmt.Errorf("stage sync: source finalized block binding mismatch")
	}
	// Find a real early and middle block; timeout views do not count as blocks.
	samples := make([]rpc.BlockResult, 0, 3)
	for _, firstSlot := range []uint64{1, source.FinalizedSlot / 2} {
		found := false
		for slot := firstSlot; slot < source.FinalizedSlot; slot++ {
			var block rpc.BlockResult
			if err := request(p.Nodes[0].RPC, "getBlock", []any{slot}, &block); err != nil {
				return err
			}
			if block.Height > 0 && block.Blockhash != "" {
				if len(samples) == 0 && block.Height != 1 {
					return fmt.Errorf("stage sync: source is missing early canonical history")
				}
				samples = append(samples, block)
				found = true
				break
			}
		}
		if !found {
			return fmt.Errorf("stage sync: source sample not found")
		}
	}
	samples = append(samples, target)
	report["source_samples"] = samples
	deadline := time.Now().Add(5 * time.Minute)
	var observed syncNodeStatus
	for {
		if err := request(observer.RPC, "getNodeStatus", []any{}, &observed); err != nil {
			report["last_rpc_error"] = err.Error()
		} else {
			report["observer_latest"] = observed
			if observed.ChainID != source.ChainID || observed.GenesisHash != source.GenesisHash || observed.ChainIdentity != source.ChainIdentity || observed.Consensus.Protocol != consensus.HotStuff2Protocol || observed.PeerID != observer.PeerID || observed.ValidatorEnabled || observed.ConsensusEnabled {
				return fmt.Errorf("stage sync: observer chain/identity/protocol mismatch or voting enabled")
			}
			if observed.FinalizedHeight >= source.FinalizedHeight {
				break
			}
		}
		if time.Now().After(deadline) {
			report["elapsed_seconds"] = time.Since(started).Seconds()
			return fmt.Errorf("stage sync: timed out at finalized height %d, target %d", observed.FinalizedHeight, source.FinalizedHeight)
		}
		time.Sleep(200 * time.Millisecond)
	}
	caughtUpAt := time.Now()
	for _, expected := range samples {
		var got rpc.BlockResult
		if err := request(observer.RPC, "getBlock", []any{expected.Slot}, &got); err != nil {
			return err
		}
		if got.Height != expected.Height || got.Slot != expected.Slot || got.Blockhash != expected.Blockhash || got.StateRoot != expected.StateRoot || got.TxRoot != expected.TxRoot || got.ReceiptRoot != expected.ReceiptRoot || got.EpochSnapshotRoot != expected.EpochSnapshotRoot || got.RewardQCRoot != expected.RewardQCRoot || got.EvidenceRoot != expected.EvidenceRoot || got.RewardRoot != expected.RewardRoot || len(got.Transactions) != len(expected.Transactions) {
			return fmt.Errorf("stage sync: canonical history/root mismatch at slot %d height %d", expected.Slot, expected.Height)
		}
	}
	if err := verifySyncApplicationState(root, p, observer, report); err != nil {
		return err
	}
	elapsed := caughtUpAt.Sub(started).Seconds()
	if elapsed <= 0 {
		return fmt.Errorf("stage sync: nonpositive elapsed time")
	}
	report["success"] = true
	report["caught_up_at"] = caughtUpAt.UTC().Format(time.RFC3339Nano)
	report["elapsed_seconds"] = elapsed
	report["blocks_synchronized"] = source.FinalizedHeight
	report["blocks_per_second"] = float64(source.FinalizedHeight) / elapsed
	report["linear_1m_seconds"] = elapsed * 1_000_000 / float64(source.FinalizedHeight)
	report["linear_1m_warning"] = "linear arithmetic from this small local sample only; not a measured million-block result; account growth, transactions, fsync and network latency may change throughput"
	report["sampled_canonical_history_equal"] = true
	report["finalized_target_state_root_equal"] = target.StateRoot
	fmt.Printf("fresh observer replayed %d finalized blocks in %.3fs (%.2f blocks/s); sampled hashes and state/receipt/transaction roots match\n", source.FinalizedHeight, elapsed, float64(source.FinalizedHeight)/elapsed)
	return nil
}

// Application checks occur after the catch-up timing point. They authenticate
// actual EVM realm bytes and finalized signed transactions, not just a height.
func verifySyncApplicationState(root string, p plan, observer syncObserverPlan, report map[string]any) error {
	var contracts stageContractsReport
	if data, err := os.ReadFile(filepath.Join(root, "erc20-report.json")); err == nil {
		if json.Unmarshal(data, &contracts) != nil || !contracts.Complete || contracts.ERC20 == nil || !contracts.ERC20.Complete || contracts.ChainID != p.ChainID || contracts.Program == "" || contracts.Realm == "" {
			return fmt.Errorf("stage sync: invalid ERC-20 verification input")
		}
		var original rpc.AccountInfoResult
		if err := request(p.Nodes[0].RPC, "getAccountInfo", []any{contracts.Realm}, &original); err != nil {
			return err
		}
		var replayed rpc.AccountInfoResult
		if err := request(observer.RPC, "getAccountInfo", []any{contracts.Realm}, &replayed); err != nil {
			return err
		}
		if !original.Exists || !replayed.Exists || original.DataHash == "" || original.DataRedacted || replayed.DataRedacted || original.Owner != contracts.Program || original.Owner != replayed.Owner || original.Lamports != replayed.Lamports || original.DataLength != replayed.DataLength || original.DataHash != replayed.DataHash || original.DataBase64 != replayed.DataBase64 {
			return fmt.Errorf("stage sync: EVM realm bytes, backing or ownership differ after replay")
		}
		report["evm_realm_equal"] = map[string]any{"program": contracts.Program, "realm": contracts.Realm, "data_hash": original.DataHash, "data_length": original.DataLength, "lamports": original.Lamports, "erc20": contracts.ERC20.Contract}
	} else if !os.IsNotExist(err) {
		return err
	}
	signatures := []string{}
	for _, index := range []int{0, len(contracts.Transactions) - 1} {
		if index >= 0 && index < len(contracts.Transactions) {
			signatures = append(signatures, contracts.Transactions[index].Signature)
		}
	}
	var transfers struct {
		ChainID    string   `json:"chain_id"`
		Signatures []string `json:"signatures"`
	}
	if data, err := os.ReadFile(filepath.Join(root, "transfers-report.json")); err == nil {
		if json.Unmarshal(data, &transfers) != nil || transfers.ChainID != p.ChainID || len(transfers.Signatures) == 0 {
			return fmt.Errorf("stage sync: invalid transfer verification input")
		}
		for _, index := range []int{0, len(transfers.Signatures) / 2, len(transfers.Signatures) - 1} {
			signatures = append(signatures, transfers.Signatures[index])
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	for _, signature := range signatures {
		var original, replayed rpc.TransactionDetailResult
		if err := request(p.Nodes[0].RPC, "getTransaction", []any{signature}, &original); err != nil {
			return err
		}
		if err := request(observer.RPC, "getTransaction", []any{signature}, &replayed); err != nil {
			return err
		}
		if !original.Found || !replayed.Found || !original.Finalized || !replayed.Finalized || original.Signature != signature || replayed.Signature != signature || original.Blockhash == "" || original.Blockhash != replayed.Blockhash || original.BlockHeight != replayed.BlockHeight || original.Slot != replayed.Slot || original.FeeLamports != replayed.FeeLamports || original.TransactionBase64 == "" || original.TransactionBase64 != replayed.TransactionBase64 || original.Error != "" || replayed.Error != "" {
			return fmt.Errorf("stage sync: finalized transaction or original signed bytes differ: %s", signature)
		}
	}
	report["finalized_transaction_samples_equal"] = signatures
	return nil
}
