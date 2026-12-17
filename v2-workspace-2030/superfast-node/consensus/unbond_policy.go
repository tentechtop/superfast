package consensus

func minimumUnbondSeconds(protocol string, config RewardConfig) uint64 {
	if protocol != HotStuff2Protocol {
		return 0
	}
	return config.EconomicPolicy.Normalize().MinimumUnbondSeconds
}
