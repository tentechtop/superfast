package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"superfast-node/blockchain"
	"superfast-node/rpc"
	"superfast-node/structure"
	"superfast-node/utils"
)

type throughputBlock struct {
	Slot, Height uint64
	Blockhash    string
	ParentSlot   uint64 `json:"parentSlot"`
	StateRoot    string `json:"state_root"`
	TxRoot       string `json:"tx_root"`
	ReceiptRoot  string `json:"receipt_root"`
	Transactions []string
}
type throughputSample struct {
	Seconds           float64 `json:"seconds"`
	FourNodeFinalized int     `json:"four_node_finalized"`
	Acknowledged      int64   `json:"acknowledged"`
}
type throughputNodeHead struct {
	ChainID         string `json:"chain_id"`
	PeerID          string `json:"peer_id"`
	FinalizedSlot   uint64 `json:"finalized_slot"`
	FinalizedHeight uint64 `json:"finalized_height"`
}
type throughputGenerated struct {
	tx       structure.Transaction
	id, wire string
	start    atomic.Int64
}
type throughputClientBatch struct{ first, last int }

// Signatures are prepared outside the timed load. Finalized throughput counts
// unique known signed transactions in matching canonical blocks on all four
// real endpoints. RPC acknowledgements are reported separately.
func throughput(root string, count, rate, workers int, verify bool) (returnErr error) {
	if count < 1 || count > 200000 || rate < 0 || rate > 100000 || workers < 1 || workers > 64 {
		return fmt.Errorf("throughput bounds: count 1..200000, rate 0..100000, clients 1..64")
	}
	p, err := load(root)
	if err != nil {
		return err
	}
	if !strings.HasPrefix(p.ChainID, "superfast-stage-") || p.Root != root || len(p.Nodes) != 4 || len(p.Users) < 4 || len(p.Users) != len(p.UserSeeds) {
		return fmt.Errorf("throughput requires a fresh four-node synthetic stage manifest")
	}
	for _, node := range p.Nodes {
		u, e := url.Parse(node.RPC)
		if e != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" || u.Port() == "" || u.User != nil {
			return fmt.Errorf("throughput endpoints must use explicit loopback RPC")
		}
		var status throughputNodeHead
		if err = request(node.RPC, "getNodeStatus", []any{}, &status); err != nil {
			return err
		}
		if status.ChainID != p.ChainID || status.PeerID != node.PeerID {
			return fmt.Errorf("throughput stage node identity mismatch")
		}
	}
	keys := make([]structure.SuperfastKeyPair, len(p.UserSeeds))
	for i, seed := range p.UserSeeds {
		keys[i], err = pair(seed)
		if err != nil {
			return err
		}
		if keys[i].PublicKey.String() != p.Users[i] || p.Users[i] == structure.StageGenesisTreasuryPublicKeyBase58 {
			return fmt.Errorf("throughput identity mismatch")
		}
	}
	var head latest
	for i, node := range p.Nodes {
		var current latest
		if err = request(node.RPC, "getLatestBlockhash", []any{}, &current); err != nil {
			return err
		}
		if i == 0 || current.Height < head.Height {
			head = current
		}
	}
	hash, err := structure.HashFromBase58(head.Blockhash)
	if err != nil {
		return err
	}
	generated := make([]throughputGenerated, count)
	for i := range generated {
		pairIndex := (i % (len(keys) / 2)) * 2
		tx, e := blockchain.NewTransferTransaction(keys[pairIndex], keys[pairIndex+1].PublicKey, uint64(i+1), hash)
		if e != nil {
			return e
		}
		wire, e := tx.MarshalBinary()
		if e != nil {
			return e
		}
		id, e := tx.TxIDString()
		if e != nil {
			return e
		}
		generated[i].tx = tx
		generated[i].id = id
		generated[i].wire = base64.StdEncoding.EncodeToString(wire)
	}
	if err = runThroughputLoad(root, p, generated, rate, workers, true, "throughput-report.json", "native transfer"); err != nil {
		return err
	}
	if !verify {
		return nil
	}
	wires := make([]string, len(generated))
	for i := range generated {
		wires[i] = generated[i].wire
	}
	return save(filepath.Join(root, "native-load-submissions.json"), map[string]any{"chain_id": p.ChainID, "transactions": wires}, 0644)
}

func runThroughputLoad(root string, p plan, generated []throughputGenerated, rate, workers int, nativeBatch bool, reportName, kind string) (returnErr error) {
	count := len(generated)
	byID := make(map[string]int, count)
	for i := range generated {
		if _, exists := byID[generated[i].id]; exists {
			return fmt.Errorf("duplicate signed load transaction")
		}
		byID[generated[i].id] = i
		// Zero is valid on Windows. A negative sentinel means never submitted.
		generated[i].start.Store(-1)
	}
	batchSize := rpc.MaxNativeTransferBatchSize
	var err error
	var initial throughputNodeHead
	for i, node := range p.Nodes {
		var current throughputNodeHead
		if err = request(node.RPC, "getNodeStatus", []any{}, &current); err != nil {
			return err
		}
		if i == 0 || current.FinalizedSlot < initial.FinalizedSlot {
			initial = current
		}
	}
	lastSlot := initial.FinalizedSlot
	// Disposable diagnostic wrappers may profile exactly this load window.
	if os.Getenv("SFAST_STAGE_PROFILE") == "1" {
		if err = os.WriteFile(filepath.Join(root, "config", "profile-start"), []byte("load\n"), 0600); err != nil {
			return err
		}
		defer os.WriteFile(filepath.Join(root, "config", "profile-stop"), []byte("done\n"), 0600)
	}
	start := time.Now()
	var acknowledged atomic.Int64
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	report := map[string]any{"complete": false, "kind": kind, "chain_id": p.ChainID, "count": count, "offered_rate": rate, "clients": workers, "batch_size": batchSize, "started_at": start.UTC().Format(time.RFC3339Nano), "topology": "four local independent processes, authenticated TCP loopback, real WAL/fsync; not WAN or exclusive hardware", "measurement": "four-node canonical block observation including polling overhead; unique known signed transactions; RPC acknowledgements are not finality"}
	samples := []throughputSample{}
	blocks := []map[string]any{}
	latencies := []float64{}
	seen := make(map[string]bool, count)
	var errorsMu sync.Mutex
	clientErrors := []string{}
	var loadDone chan struct{}
	defer func() {
		cancel()
		if loadDone != nil {
			<-loadDone
		}
		errorsMu.Lock()
		defer errorsMu.Unlock()
		if returnErr != nil {
			report["error"] = returnErr.Error()
		}
		report["samples"] = samples
		report["blocks"] = blocks
		report["client_errors"] = clientErrors
		report["acknowledged"] = acknowledged.Load()
		report["four_node_finalized"] = len(seen)
		_ = save(filepath.Join(root, reportName), report, 0644)
	}()
	jobs := make(chan throughputClientBatch, workers)
	var clients sync.WaitGroup
	for w := 0; w < workers; w++ {
		clients.Add(1)
		go func() {
			defer clients.Done()
			for batch := range jobs {
				if ctx.Err() != nil {
					continue
				}
				wire := make([]string, batch.last-batch.first)
				stamp := time.Since(start).Nanoseconds()
				for i := batch.first; i < batch.last; i++ {
					generated[i].start.Store(stamp)
					wire[i-batch.first] = generated[i].wire
				}
				callCtx, done := context.WithTimeout(ctx, 30*time.Second)
				var ids []string
				endpoint := p.Nodes[(batch.first/batchSize)%4].RPC
				var e error
				if nativeBatch {
					e = client.Call(callCtx, endpoint, rpc.MethodSendNativeTransferBatch, []any{wire}, &ids)
				} else {
					e = client.Call(callCtx, endpoint, rpc.MethodSendTransactionBatch, []any{wire}, &ids)
				}
				done()
				if e == nil {
					if len(ids) != len(wire) {
						e = fmt.Errorf("batch acknowledgement count mismatch")
					} else {
						for j, id := range ids {
							if id != generated[batch.first+j].id {
								e = fmt.Errorf("batch signature response mismatch")
								break
							}
						}
					}
				}
				if e != nil {
					errorsMu.Lock()
					clientErrors = append(clientErrors, e.Error())
					errorsMu.Unlock()
				} else {
					acknowledged.Add(int64(len(ids)))
				}
			}
		}()
	}
	loadDone = make(chan struct{})
	go func() {
		defer close(loadDone)
		defer clients.Wait()
		defer close(jobs)
		for first := 0; first < count; first += batchSize {
			if rate > 0 {
				deadline := start.Add(time.Duration(float64(first) / float64(rate) * float64(time.Second)))
				if wait := time.Until(deadline); wait > 0 {
					timer := time.NewTimer(wait)
					select {
					case <-timer.C:
					case <-ctx.Done():
						timer.Stop()
						return
					}
				}
			}
			select {
			case jobs <- throughputClientBatch{first, min(first+batchSize, count)}:
			case <-ctx.Done():
				return
			}
		}
	}()
	deadline := start.Add(120 * time.Second)
	doneLoading := false
	for len(seen) < count && time.Now().Before(deadline) {
		var heads [4]throughputNodeHead
		var calls sync.WaitGroup
		errs := make([]error, 4)
		for i, node := range p.Nodes {
			calls.Add(1)
			go func(i int, node nodePlan) {
				defer calls.Done()
				errs[i] = request(node.RPC, "getNodeStatus", []any{}, &heads[i])
			}(i, node)
		}
		calls.Wait()
		common := heads[0].FinalizedSlot
		for i, status := range heads {
			if errs[i] != nil {
				return errs[i]
			}
			common = min(common, status.FinalizedSlot)
		}
		if common < lastSlot || common-lastSlot > 4096 {
			return fmt.Errorf("observer finalized prefix regressed or fell behind")
		}
		for slot := lastSlot + 1; slot <= common; slot++ {
			var canonical throughputBlock
			missing := 0
			for i, node := range p.Nodes {
				var block throughputBlock
				if e := request(node.RPC, "getBlock", []any{slot}, &block); e != nil {
					return e
				}
				if block.Slot != slot || block.Blockhash == "" || block.Height == 0 {
					missing++
					continue
				}
				if i == 0 {
					canonical = block
				} else if canonical.Blockhash == "" || block.Blockhash != canonical.Blockhash || block.StateRoot != canonical.StateRoot || block.TxRoot != canonical.TxRoot || block.ReceiptRoot != canonical.ReceiptRoot {
					return fmt.Errorf("four-node canonical block mismatch at slot %d", slot)
				}
			}
			if missing == 4 {
				continue
			}
			if missing != 0 {
				return fmt.Errorf("partial canonical block at slot %d", slot)
			}
			encodedHashes := make([]byte, 0, len(canonical.Transactions)*32)
			for _, id := range canonical.Transactions {
				index, exists := byID[id]
				if !exists {
					return fmt.Errorf("unexpected transaction in isolated load")
				}
				if seen[id] {
					return fmt.Errorf("duplicate finalized transaction")
				}
				txHash, e := generated[index].tx.Hash()
				if e != nil {
					return e
				}
				encodedHashes = append(encodedHashes, txHash[:]...)
				stamp := generated[index].start.Load()
				if stamp < 0 {
					marked := 0
					for j := range generated {
						if generated[j].start.Load() >= 0 {
							marked++
						}
					}
					return fmt.Errorf("transaction finalized without a load submission: index=%d id=%s stamp=%d marked=%d acknowledged=%d", index, id, stamp, marked, acknowledged.Load())
				}
				seen[id] = true
				latencies = append(latencies, float64(time.Since(start).Nanoseconds()-stamp)/1e6)
			}
			var want structure.Hash
			if len(encodedHashes) > 0 {
				want, err = structure.NewHash(utils.SHA256(encodedHashes))
				if err != nil {
					return err
				}
			}
			if want.String() != canonical.TxRoot {
				return fmt.Errorf("signed transfer bytes do not authenticate the canonical transaction root")
			}
			blocks = append(blocks, map[string]any{"slot": slot, "height": canonical.Height, "transactions": len(canonical.Transactions), "hash": canonical.Blockhash, "state_root": canonical.StateRoot, "receipt_root": canonical.ReceiptRoot, "observed_seconds": time.Since(start).Seconds()})
		}
		lastSlot = common
		samples = append(samples, throughputSample{time.Since(start).Seconds(), len(seen), acknowledged.Load()})
		select {
		case <-loadDone:
			doneLoading = true
		default:
		}
		if doneLoading {
			errorsMu.Lock()
			failed := len(clientErrors) > 0
			errorsMu.Unlock()
			if failed {
				break
			}
		}
		if len(seen) < count {
			time.Sleep(50 * time.Millisecond)
		}
	}
	cancel()
	<-loadDone
	if len(seen) != count {
		return fmt.Errorf("load incomplete: %d/%d finalized, %d acknowledged", len(seen), count, acknowledged.Load())
	}
	if len(clientErrors) > 0 {
		return fmt.Errorf("load had %d client errors", len(clientErrors))
	}
	elapsed := time.Since(start).Seconds()
	peak := 0.0
	for i, right := range samples {
		for j := i - 1; j >= 0; j-- {
			span := right.Seconds - samples[j].Seconds
			if span >= 1 {
				candidate := float64(right.FourNodeFinalized-samples[j].FourNodeFinalized) / span
				if candidate > peak {
					peak = candidate
				}
				break
			}
		}
	}
	sort.Float64s(latencies)
	quantile := func(p int) float64 { return latencies[max(0, (len(latencies)*p+99)/100-1)] }
	report["complete"] = true
	report["elapsed_seconds"] = elapsed
	report["end_to_end_finalized_tps"] = float64(count) / elapsed
	report["peak_observed_window_at_least_1s_tps"] = peak
	report["latency_ms"] = map[string]float64{"p50": quantile(50), "p95": quantile(95), "p99": quantile(99), "max": latencies[len(latencies)-1]}
	report["four_node_roots_and_signed_bytes_verified"] = true
	fmt.Printf("Four-node finalized: %d transfers, %.2f end-to-end TPS, %.2f peak >=1s window TPS, P95 %.2fms\n", count, float64(count)/elapsed, peak, quantile(95))
	return nil
}
