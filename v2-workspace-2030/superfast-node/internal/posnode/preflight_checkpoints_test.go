package posnode

import (
	"context"
	"encoding/binary"
	"maps"
	"sync"
	"testing"

	"superfast-node/blockchain"
	"superfast-node/consensus"
	runtimepkg "superfast-node/runtime"
	"superfast-node/structure"
)

func checkpointFixture() (preflightCheckpointContext, [][32]byte, consensus.ChainState, map[string]struct{}) {
	context := preflightCheckpointContext{ledger: &blockchain.Ledger{}, view: preflightExecutionContext{head: blockchain.Head{Height: 1, Slot: 2, BlockHash: structure.Hash{1}}, timestamp: 10, hashes: map[uint64]structure.Hash{0: {2}}}, queue: structure.NewBlockhashQueue(150), policy: "test-policy"}
	keys := make([][32]byte, 512)
	for i := range keys {
		binary.LittleEndian.PutUint64(keys[i][:], uint64(i))
	}
	state := consensus.ChainState{Accounts: []structure.AddressedAccount{{Address: structure.PublicKey{1}, Account: structure.Account{Lamports: 1234, Data: []byte{1, 2, 3}}}}}
	return context, keys, state, map[string]struct{}{"signed-pending-id": {}}
}

func TestPreflightCheckpointsBindOrderAndOwnEverySnapshot(t *testing.T) {
	context, keys, state, processed := checkpointFixture()
	var cache pendingPreflightCheckpoints
	cache.resume(context, keys)
	cache.save(256, state, processed)
	state.Accounts[0].Account.Lamports = 5678
	cache.save(512, state, processed)
	state.Accounts[0].Account.Data[0] = 9
	clear(processed)
	end, got, ids := cache.resume(context, keys)
	if end != 512 || got.Accounts[0].Account.Data[0] != 1 || got.Accounts[0].Account.Lamports != 5678 || len(ids) != 1 {
		t.Fatal("snapshot aliases source", end)
	}
	got.Accounts[0].Account.Data[0] = 8
	clear(ids)
	_, got, ids = cache.resume(context, keys)
	if got.Accounts[0].Account.Data[0] != 1 || len(ids) != 1 {
		t.Fatal("caller mutated cached view")
	}
	changed := append([][32]byte(nil), keys...)
	changed[300][0] ^= 1
	if end, _, _ = cache.resume(context, changed); end != 256 {
		t.Fatalf("reordered suffix reused beyond common prefix: %d", end)
	}
	changed[0][0] ^= 1
	if end, _, _ = cache.resume(context, changed); end != 0 {
		t.Fatal("changed first wire reused")
	}
}

func TestPreflightCheckpointsInvalidateEveryExecutionContext(t *testing.T) {
	for _, field := range []string{"ledger", "head", "time", "epoch", "strict", "history", "history alias", "queue", "queue entry", "programs", "policy", "unbond"} {
		t.Run(field, func(t *testing.T) {
			context, keys, state, ids := checkpointFixture()
			var cache pendingPreflightCheckpoints
			cache.resume(context, keys)
			cache.save(256, state, ids)
			context.queue = context.queue.Clone()
			if field != "history alias" {
				context.view.hashes = maps.Clone(context.view.hashes)
			}
			switch field {
			case "ledger":
				context.ledger = &blockchain.Ledger{}
			case "head":
				context.view.head.BlockHash[0]++
			case "time":
				context.view.timestamp++
			case "epoch":
				context.view.epoch++
			case "strict":
				context.view.strictRegistration = !context.view.strictRegistration
			case "history", "history alias":
				context.view.hashes[0] = structure.Hash{9}
			case "queue":
				context.queue.MaxAgeSlots--
			case "queue entry":
				context.queue.Entries = append(context.queue.Entries, structure.RecentBlockhashEntry{Blockhash: structure.Hash{3}, Slot: 1})
			case "programs":
				context.programs = runtimepkg.NewProgramHandlerRegistry()
			case "policy":
				context.policy = "other"
			case "unbond":
				context.minimumUnbond++
			}
			if end, _, _ := cache.resume(context, keys); end != 0 {
				t.Fatal("stale context reused", end)
			}
		})
	}
}

func TestPreflightCheckpointsBoundBytesAndCount(t *testing.T) {
	context, _, state, ids := checkpointFixture()
	keys := make([][32]byte, 33*preflightCheckpointStep)
	state.Accounts[0].Account.Data = make([]byte, 1<<20)
	var cache pendingPreflightCheckpoints
	cache.resume(context, keys)
	for end := preflightCheckpointStep; end <= 32*preflightCheckpointStep; end += preflightCheckpointStep {
		cache.save(end, state, ids)
		if len(cache.points) > maxPreflightCheckpoints || cache.bytes > maxPreflightCheckpointBytes {
			t.Fatal("unbounded checkpoint memory")
		}
	}
	state.Accounts[0].Account.Data = make([]byte, maxPreflightCheckpointBytes+1)
	before := len(cache.points)
	cache.save(len(keys), state, ids)
	if len(cache.points) != before {
		t.Fatal("oversized state cached")
	}
	if end, _, _ := cache.resume(context, make([][32]byte, maxPreflightCheckpointBytes/32+1)); end != 0 || len(cache.points) != 0 || cache.bytes > maxPreflightCheckpointBytes {
		t.Fatal("unbounded key prefix retained")
	}
}

func TestPreflightCheckpointsConcurrentPrivateViews(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	node.config.MempoolMaxTransactions = 1024
	pending := make([]structure.Transaction, preflightCheckpointStep)
	for i := range pending {
		pending[i] = nonFixedBatchTransaction(t, node, source, destination.PublicKey, uint64(i+1))
	}
	if _, err := node.pendingPool().AddBatch(pending); err != nil {
		t.Fatal(err)
	}
	valid := nonFixedBatchTransaction(t, node, source, destination.PublicKey, 100000)
	root := node.ledger.Head().StateRoot
	var workers sync.WaitGroup
	failures := make(chan error, 4)
	for i := 0; i < 4; i++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			failures <- node.preflightSignedBatch(context.Background(), []structure.Transaction{valid})
		}()
	}
	workers.Wait()
	close(failures)
	for err := range failures {
		if err != nil {
			t.Fatal(err)
		}
	}
	if actual, _ := node.ledger.State().RootHash(); actual != root {
		t.Fatal("parallel preflight mutated ledger")
	}
}

func TestPreflightCheckpointRealSignedPendingOverspendMatchesFreshExecution(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	node.config.MempoolMaxTransactions = 1024
	pending := make([]structure.Transaction, preflightCheckpointStep)
	for i := range pending {
		pending[i] = nonFixedBatchTransaction(t, node, source, destination.PublicKey, uint64(i+1))
	}
	if _, err := node.pendingPool().AddBatch(pending); err != nil {
		t.Fatal(err)
	}
	valid := nonFixedBatchTransaction(t, node, source, destination.PublicKey, 100000)
	root := node.ledger.Head().StateRoot
	if err := node.preflightSignedBatch(context.Background(), []structure.Transaction{valid}); err != nil {
		t.Fatal(err)
	}
	if err := node.preflightSignedBatch(context.Background(), []structure.Transaction{valid}); err != nil || node.preflightPoints.lastReused != preflightCheckpointStep {
		t.Fatal("valid pending prefix was not reused", err)
	}
	overspend := newRPCTransferTransaction(t, node, source, destination.PublicKey, 999_000_000)
	cachedErr := node.preflightSignedBatch(context.Background(), []structure.Transaction{overspend})
	node.preflightPoints.context.policy = "invalidate-for-differential"
	freshErr := node.preflightSignedBatch(context.Background(), []structure.Transaction{overspend})
	if cachedErr == nil || freshErr == nil || cachedErr.Error() != freshErr.Error() {
		t.Fatalf("cached/fresh overspend differ: %v / %v", cachedErr, freshErr)
	}
	if err := node.preflightSignedBatch(context.Background(), []structure.Transaction{valid}); err != nil {
		t.Fatal("failed incoming group poisoned cached pending state", err)
	}
	if actual, _ := node.ledger.State().RootHash(); actual != root || node.pendingCount() != preflightCheckpointStep {
		t.Fatal("preflight published account or pool writes")
	}
	changed := pending[0].Clone()
	changed.Instructions[0].Data[4] ^= 1
	a, err := preflightWireKeys([]structure.Transaction{pending[0]})
	if err != nil {
		t.Fatal(err)
	}
	b, err := preflightWireKeys([]structure.Transaction{changed})
	if err != nil || a[0] == b[0] {
		t.Fatal("known first signature hid a changed signed message")
	}
	changed = pending[0].Clone()
	changed.Fee++
	b, _ = preflightWireKeys([]structure.Transaction{changed})
	if a[0] == b[0] {
		t.Fatal("host fee metadata missing from cache key")
	}
}
