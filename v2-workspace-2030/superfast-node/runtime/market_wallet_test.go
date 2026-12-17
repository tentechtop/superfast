package runtime_test

import "testing"

func TestMarketLegacyWalletDeploymentRejected(t *testing.T) {
	assertLegacyWalletFixtureDeploymentRejected(t, "market-wallet.json", "seller", "buyer")
}
