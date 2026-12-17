package posnode

import "time"

// Status probes use a bounded control-plane timeout independently of the
// consensus service's view and finality deadlines.
func (node *posNode) peerStatusTimeout() time.Duration {
	slotDuration := node.config.slotDuration()
	if slotDuration <= 0 {
		return minPeerStatusTimeout
	}
	timeout := slotDuration * peerStatusTimeoutSlotMultiplier
	if timeout < minPeerStatusTimeout {
		return minPeerStatusTimeout
	}
	if timeout > maxPeerStatusTimeout {
		return maxPeerStatusTimeout
	}
	return timeout
}
