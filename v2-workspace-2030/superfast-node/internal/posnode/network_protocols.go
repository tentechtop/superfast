package posnode

import (
	"fmt"
	"superfast-node/p2p"
)

func (node *posNode) registerProtocols() error {
	if node.hotStuff2 != nil {
		return node.registerHotStuff2Protocols()
	}
	if node.ledger == nil {
		spec := p2p.ProtocolSpec{ID: p2p.ProtocolPoSStatusV1, Name: "/pos/status/1.0.0", HasResponse: true, Priority: p2p.MessagePriorityHigh, Class: p2p.ProtocolClassControl, Concurrency: p2p.ProtocolConcurrencyStateless}
		if err := node.host.RegisterResultHandler(spec, node.handleStatusRequest); err != nil {
			return fmt.Errorf("posnode: register protocol %s: %w", spec.Name, err)
		}
		return nil
	}
	return fmt.Errorf("posnode: native consensus service unavailable")
}
