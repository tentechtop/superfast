package runtime_test

import "testing"

func TestStablecoinLegacyWalletDeploymentRejected(t *testing.T) {
	assertLegacyWalletFixtureDeploymentRejected(t, "stablecoin-wallet.json", "issuer", "holder", "other")
}
