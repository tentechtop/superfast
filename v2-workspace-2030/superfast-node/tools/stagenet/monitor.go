package main

import (
	"fmt"
	"path/filepath"
	"sort"
	"time"
)

type observedBlock struct {
	Slot         uint64 `json:"slot"`
	Height       uint64 `json:"height"`
	Blockhash    string `json:"blockhash"`
	StateRoot    string `json:"state_root"`
	BlockTime    int64  `json:"block_time_unix_milli"`
	Transactions []any  `json:"transactions"`
}
type measuredBlock struct {
	Slot                       uint64 `json:"slot"`
	Height                     uint64 `json:"height"`
	Hash                       string `json:"hash"`
	StateRoot                  string `json:"state_root"`
	Transactions               int    `json:"transactions"`
	ObservedAllFinalizedMillis int64  `json:"observed_all_finalized_millis"`
}

// This uses four real RPC listeners and canonical block lookups, not a logical
// transport clock. Polling overhead is included in the conservative duration.
func monitor(root string, duration time.Duration) error {
	if duration < time.Second || duration > time.Hour {
		return fmt.Errorf("monitor duration must be 1s..1h")
	}
	p, err := load(root)
	if err != nil {
		return err
	}
	started := time.Now()
	end := started.Add(duration)
	var lastSlot uint64
	blocks := []measuredBlock{}
	for time.Now().Before(end) {
		var common latest
		for i, node := range p.Nodes {
			var head latest
			if err := request(node.RPC, "getLatestBlockhash", []any{}, &head); err != nil {
				return err
			}
			if i == 0 || head.Height < common.Height {
				common = head
			}
		}
		if lastSlot == 0 {
			lastSlot = common.Slot
		}
		if common.Slot-lastSlot > 512 {
			return fmt.Errorf("monitor fell more than 512 views behind")
		}
		for slot := lastSlot + 1; slot <= common.Slot; slot++ {
			var canonical observedBlock
			missing := 0
			for i, node := range p.Nodes {
				var block observedBlock
				if err := request(node.RPC, "getBlock", []any{slot}, &block); err != nil {
					return err
				}
				if block.Height == 0 || block.Blockhash == "" {
					missing++
					continue
				}
				if i == 0 {
					canonical = block
				} else if canonical.Blockhash != "" && (block.Blockhash != canonical.Blockhash || block.StateRoot != canonical.StateRoot || block.Height != canonical.Height) {
					return fmt.Errorf("canonical state mismatch at view %d", slot)
				} else if canonical.Blockhash == "" {
					canonical = block
				}
			}
			if missing == 4 {
				continue
			}
			if missing != 0 {
				return fmt.Errorf("some finalized histories lack canonical view %d", slot)
			}
			delay := time.Now().UnixMilli() - canonical.BlockTime
			if delay < 0 {
				return fmt.Errorf("block timestamp is ahead of observer clock")
			}
			blocks = append(blocks, measuredBlock{Slot: slot, Height: canonical.Height, Hash: canonical.Blockhash, StateRoot: canonical.StateRoot, Transactions: len(canonical.Transactions), ObservedAllFinalizedMillis: delay})
		}
		lastSlot = common.Slot
		time.Sleep(50 * time.Millisecond)
	}
	delays := make([]int64, len(blocks))
	over, txs := 0, 0
	for index, block := range blocks {
		delays[index] = block.ObservedAllFinalizedMillis
		if delays[index] > 1000 {
			over++
		}
		txs += block.Transactions
	}
	if len(delays) == 0 {
		return fmt.Errorf("no finalized blocks observed")
	}
	sort.Slice(delays, func(i, j int) bool { return delays[i] < delays[j] })
	quantile := func(p int) int64 {
		index := (len(delays)*p+99)/100 - 1
		if index < 0 {
			index = 0
		}
		return delays[index]
	}
	report := map[string]any{"chain_id": p.ChainID, "started_at": started.UTC().Format(time.RFC3339Nano), "duration_seconds": time.Since(started).Seconds(), "blocks": blocks, "samples": len(blocks), "transactions": txs, "p50_ms": quantile(50), "p95_ms": quantile(95), "p99_ms": quantile(99), "max_ms": delays[len(delays)-1], "over_1s": over, "four_canonical_histories_equal": true, "topology": "four local processes over authenticated TCP loopback; not WAN"}
	name := "monitor-" + started.UTC().Format("20060102-150405") + ".json"
	if err := save(filepath.Join(root, name), report, 0644); err != nil {
		return err
	}
	fmt.Printf("real local stage: blocks=%d tx=%d p50=%dms p95=%dms p99/max=%d/%dms over1s=%d; %s\n", len(blocks), txs, quantile(50), quantile(95), quantile(99), delays[len(delays)-1], over, name)
	if over != 0 {
		return fmt.Errorf("stage latency target exceeded in %d samples", over)
	}
	return nil
}
