package posnode

import (
	"fmt"
	"superfast-node/consensus"
	"superfast-node/structure"
	"sync"
)

// Follow the verified parent branch, including prepared but uncommitted blocks.
// Canonical height lookup alone would return the wrong BLOCKHASH on a fork.
func (node *posNode) evmBlockHashes(parent structure.Hash) (map[uint64]structure.Hash, error) {
	genesis, err := structure.HashFromBase58(node.config.GenesisHash)
	if err != nil {
		return nil, err
	}
	return node.evmHistory.load(parent, genesis, node.ledger.BlockHeaderByHash)
}

const evmHistoryHeaderCapacity = 1024
const evmHistoryContextCapacity = 8

type evmHistoryCache struct {
	mu           sync.Mutex
	genesis      structure.Hash
	headers      map[structure.Hash]consensus.BlockHeader
	headerOrder  []structure.Hash
	headerNext   int
	contexts     map[structure.Hash]map[uint64]structure.Hash
	contextOrder []structure.Hash
	contextNext  int
}

// A successful immutable context is bound to the exact parent hash. Height-only
// caches would return the wrong BLOCKHASH for a prepared fork. Every caller
// receives its own map; RPC simulation cannot mutate another execution's view.
func (cache *evmHistoryCache) load(parent, genesis structure.Hash, read func(structure.Hash) (consensus.BlockHeader, bool, error)) (map[uint64]structure.Hash, error) {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if cache.genesis != genesis {
		cache.genesis = genesis
		cache.contexts = nil
		cache.contextOrder = nil
		cache.contextNext = 0
	}
	if result, ok := cache.contexts[parent]; ok {
		return cloneEVMHistory(result), nil
	}
	anchor := parent
	result := make(map[uint64]structure.Hash, 256)
	for count := 0; count < 256; count++ {
		if parent == genesis {
			result[0] = parent
			break
		}
		header, ok := cache.headers[parent]
		if !ok {
			var err error
			header, ok, err = read(parent)
			if err != nil || !ok {
				return nil, fmt.Errorf("posnode: EVM block ancestry unavailable: %v", err)
			}
			if cache.headers == nil {
				cache.headers = make(map[structure.Hash]consensus.BlockHeader)
			}
			if len(cache.headerOrder) < evmHistoryHeaderCapacity {
				cache.headerOrder = append(cache.headerOrder, parent)
			} else {
				delete(cache.headers, cache.headerOrder[cache.headerNext])
				cache.headerOrder[cache.headerNext] = parent
				cache.headerNext = (cache.headerNext + 1) % evmHistoryHeaderCapacity
			}
			cache.headers[parent] = header
		}
		result[header.Height] = parent
		parent = header.ParentHash
	}
	if cache.contexts == nil {
		cache.contexts = make(map[structure.Hash]map[uint64]structure.Hash)
	}
	if len(cache.contextOrder) < evmHistoryContextCapacity {
		cache.contextOrder = append(cache.contextOrder, anchor)
	} else {
		delete(cache.contexts, cache.contextOrder[cache.contextNext])
		cache.contextOrder[cache.contextNext] = anchor
		cache.contextNext = (cache.contextNext + 1) % evmHistoryContextCapacity
	}
	cache.contexts[anchor] = result
	return cloneEVMHistory(result), nil
}
func cloneEVMHistory(source map[uint64]structure.Hash) map[uint64]structure.Hash {
	result := make(map[uint64]structure.Hash, len(source))
	for height, hash := range source {
		result[height] = hash
	}
	return result
}
