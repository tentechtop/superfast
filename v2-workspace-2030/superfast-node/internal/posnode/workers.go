package posnode

import (
	"context"
	"fmt"
	"time"
)

func (node *posNode) startWorker(run func()) bool { return node.workers.Start(run) }

// Pairing activation can install a host after initial startup. Serialize that
// resource handoff with listener teardown; worker drain then precedes DB close.
func (node *posNode) closeP2P(context.Context) error {
	node.runtimeTransition.Lock()
	defer node.runtimeTransition.Unlock()
	if node.host != nil {
		return node.host.Close()
	}
	return nil
}
func (node *posNode) waitForWorkers(timeout time.Duration) bool {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	return node.workers.Wait(ctx) == nil
}
func (node *posNode) reportFailure(err error) {
	select {
	case node.terminalErrors <- fmt.Errorf("posnode: service failed: %w", err):
	default:
	}
}
