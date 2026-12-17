package posnode

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"runtime/pprof"
	"testing"

	"superfast-node/blockchain"
)

// These benchmarks time the production block/execution/verification/fsync path
// on four durable ledgers. Transport uses the existing deterministic 50 ms
// fixture clock, so ns/op measures local CPU/IO, never a live network SLO.
// Run with -benchtime=32x for comparable bounded history growth.
func BenchmarkNativeFinalizedBlock(b *testing.B) {
	for _, transactions := range []int{0, 64} {
		b.Run(fmt.Sprintf("transfers_%d", transactions), func(b *testing.B) {
			fixture := newHS2NativeFixture(b)
			payer := mustStructureKeyPair("treasury")
			fixture.round(b, 1) // Warm circuit/ledger/runtime setup outside the timer.
			warmDeliveries := fixture.packets
			var sample *posNode
			for _, node := range fixture.nodes {
				sample = node
				break
			}
			b.ReportAllocs()
			var cpu *os.File
			// testing runs a one-iteration probe before the requested fixed N.
			// Keep its short, unrepresentative profile out of the final files.
			if root := os.Getenv("SUPERFAST_BENCH_PROFILE_DIR"); root != "" && b.N > 1 {
				absolute, err := filepath.Abs(root)
				if err != nil {
					b.Fatal(err)
				}
				if err := os.MkdirAll(absolute, 0700); err != nil {
					b.Fatal(err)
				}
				cpu, err = os.OpenFile(filepath.Join(absolute, fmt.Sprintf("native-%d-n%d.cpu.pprof", transactions, b.N)), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
				if err != nil {
					b.Fatal(err)
				}
				if err := pprof.StartCPUProfile(cpu); err != nil {
					cpu.Close()
					b.Fatal(err)
				}
				defer func() { pprof.StopCPUProfile(); cpu.Close() }()
			}
			b.ResetTimer()
			for iteration := 0; iteration < b.N; iteration++ {
				b.StopTimer()
				if transactions > 0 {
					for index := 0; index < transactions; index++ {
						recipient := mustStructureKeyPair(fmt.Sprintf("bench-transfer-%d-%d", iteration, index))
						transaction, err := blockchain.NewTransferTransaction(payer, recipient.PublicKey, 1_000_000, sample.ledger.Head().BlockHash)
						if err != nil {
							b.Fatal(err)
						}
						for _, node := range fixture.nodes {
							seedPendingTransactions(b, node, transaction)
						}
					}
				}
				b.StartTimer()
				fixture.round(b, uint64(iteration)+2)
				b.StopTimer()
				for _, node := range fixture.nodes {
					block, found, err := node.ledger.BlockByHash(node.ledger.Head().BlockHash)
					if err != nil || !found || len(block.Transactions) != transactions {
						b.Fatalf("finalized workload differs: found=%v transactions=%d want=%d error=%v", found, len(block.Transactions), transactions, err)
					}
				}
			}
			b.StopTimer()
			b.ReportMetric(float64(fixture.packets-warmDeliveries)/float64(b.N), "model_deliveries/block")
			var memory runtime.MemStats
			runtime.ReadMemStats(&memory)
			b.ReportMetric(float64(memory.HeapAlloc), "heap_bytes_end")
			b.ReportMetric(float64(runtime.GOMAXPROCS(0)), "gomaxprocs")
		})
	}
}
