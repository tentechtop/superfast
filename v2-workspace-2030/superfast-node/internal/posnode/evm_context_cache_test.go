package posnode

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/structure"
	"superfast-node/utils"
	"testing"
)

func TestEVMHistoryCacheBindsForkAndOwnsReturnedMaps(t *testing.T) {
	hash := func(s string) structure.Hash { h, _ := structure.NewHash(utils.SHA256([]byte(s))); return h }
	genesis, a, b := hash("genesis"), hash("fork-a"), hash("fork-b")
	calls := 0
	read := func(h structure.Hash) (consensus.BlockHeader, bool, error) {
		calls++
		if h != a && h != b {
			return consensus.BlockHeader{}, false, nil
		}
		return consensus.BlockHeader{Height: 1, ParentHash: genesis}, true, nil
	}
	var cache evmHistoryCache
	first, err := cache.load(a, genesis, read)
	if err != nil {
		t.Fatal(err)
	}
	first[1] = b
	delete(first, 0)
	again, err := cache.load(a, genesis, read)
	if err != nil || again[1] != a || again[0] != genesis || calls != 1 {
		t.Fatalf("mutable/stale history %v %v %d", again, err, calls)
	}
	fork, err := cache.load(b, genesis, read)
	if err != nil || fork[1] != b || calls != 2 {
		t.Fatalf("fork contamination %v %v", fork, err)
	}
	unknown := hash("missing")
	if _, err = cache.load(unknown, genesis, read); err == nil {
		t.Fatal("missing ancestry accepted")
	}
	if _, err = cache.load(unknown, genesis, read); err == nil || calls != 4 {
		t.Fatal("failed context cached")
	}
	for i := 0; i < evmHistoryHeaderCapacity+3; i++ {
		h := hash(fmt.Sprint(i))
		_, err = cache.load(h, genesis, func(structure.Hash) (consensus.BlockHeader, bool, error) {
			return consensus.BlockHeader{Height: 1, ParentHash: genesis}, true, nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if len(cache.contexts) > evmHistoryContextCapacity || len(cache.headers) > evmHistoryHeaderCapacity {
		t.Fatal("unbounded history cache")
	}
}
