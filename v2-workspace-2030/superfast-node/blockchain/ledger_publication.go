package blockchain

// The scalar operational view is published only after the synchronous durable
// write succeeds. Status readers retain the last durable prefix while another
// block is being verified or fsynced; state/index queries keep their read lock.
type ledgerPublication struct {
	head      Head
	depth     uint64
	suspended bool
}

func (ledger *Ledger) publishHeadLocked() {
	depth := ledger.finalityDepth
	if depth == 0 {
		depth = DefaultFinalityDepth
	}
	if ledger.hotStuff2Finality {
		depth = 0
	}
	ledger.publication.Store(&ledgerPublication{ledger.head, depth, ledger.finalitySuspended})
}
