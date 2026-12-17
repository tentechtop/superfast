package posnode

import (
	"fmt"
	"testing"
	"time"
)

func TestPeerStatusTimeoutUsesControlPlaneBounds(t *testing.T) {
	shortSlotNode := &posNode{config: nodeConfig{SlotMillis: 400}}
	if got := shortSlotNode.peerStatusTimeout(); got != 1200*time.Millisecond {
		t.Fatalf("short slot peer status timeout = %s, want 1.2s", got)
	}

	veryShortSlotNode := &posNode{config: nodeConfig{SlotMillis: 100}}
	if got := veryShortSlotNode.peerStatusTimeout(); got != time.Second {
		t.Fatalf("very short slot peer status timeout = %s, want 1s", got)
	}

	longSlotNode := &posNode{config: nodeConfig{SlotMillis: 3000}}
	if got := longSlotNode.peerStatusTimeout(); got != 5*time.Second {
		t.Fatalf("long slot peer status timeout = %s, want 5s", got)
	}
}

func TestRotateLimitedPeerIDsUsesSeedAndLimit(t *testing.T) {
	peers := []string{"a", "b", "c", "d"}
	got := rotateLimitedPeerIDs(peers, 2, 2)
	if fmt.Sprint(got) != "[c d]" {
		t.Fatalf("rotated peers = %v, want [c d]", got)
	}

	got = rotateLimitedPeerIDs(peers, 3, 3)
	if fmt.Sprint(got) != "[d a b]" {
		t.Fatalf("wrapped peers = %v, want [d a b]", got)
	}
}
