package consensusapp

import (
	"context"
	"superfast-node/consensus"
	"testing"
)

func TestDistantObserverHintsCannotCompeteWithCertifiedReplay(t *testing.T) {
	driver, ports, _, _, now := newApplicationFixture(t, true)
	sent := 0
	driver.ports.Transport = &testTransport{peer: func(context.Context, string, Packet) error { sent++; return nil }}
	before := ports.head
	for i := 0; i < 1000; i++ {
		packet := Packet{Kind: "commit-proof", From: "live-source", Proof: &consensus.HotStuff2CommitProof{Commit: consensus.HotStuff2QC{Height: 1000 + uint64(i)}}, AnchorProof: &consensus.HotStuff2CommitProof{Commit: consensus.HotStuff2QC{Height: 1000}}}
		if err := driver.Handle(context.Background(), packet, now); err != nil {
			t.Fatal(err)
		}
	}
	if sent != 0 || len(driver.pending) != 0 || ports.head != before || driver.engine.State().LastPrepareView != 0 {
		t.Fatal("distant hint created speculative work or state")
	}
	near := Packet{Kind: "commit-proof", Proof: &consensus.HotStuff2CommitProof{Commit: consensus.HotStuff2QC{Height: 1}}}
	if err := driver.Handle(context.Background(), near, now); err == nil {
		t.Fatal("near invalid proof escaped validation")
	}
	driver.config.Observer = false
	if driver.farAheadObserverHint(Packet{Kind: "commit-proof", Proof: &consensus.HotStuff2CommitProof{Commit: consensus.HotStuff2QC{Height: 10000}}}) {
		t.Fatal("validator live recovery path disabled")
	}
}
