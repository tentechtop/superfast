package posnode

import "superfast-node/consensus"

func (node *posNode) minimumUnbondSeconds() uint64 {
	if node.config.ConsensusProtocol != consensus.HotStuff2Protocol {
		return 0
	}
	return node.config.EconomicPolicy.Normalize().MinimumUnbondSeconds
}
