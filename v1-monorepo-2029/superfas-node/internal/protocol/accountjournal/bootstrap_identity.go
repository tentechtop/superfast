package accountjournal

import "superfast.local/node/internal/protocol/accountledger"

// DevelopmentBootstrapID validates and hashes the complete canonical given
// bootstrap used by OpenDevelopment. This pure identity is not an authenticated
// state commitment, a live store, a receipt or authority to spend funds.
func DevelopmentBootstrapID(namespace [32]byte, given accountledger.DevelopmentState) ([32]byte, error) {
	if namespace == ([32]byte{}) {
		return [32]byte{}, reject("NAMESPACE")
	}
	store, err := accountledger.NewDevelopmentStore(given)
	if err != nil {
		return [32]byte{}, ledgerError("BOOTSTRAP_", err)
	}
	snapshot, ok := store.Snapshot()
	if !ok {
		return [32]byte{}, reject("BOOTSTRAP_INTERNAL")
	}
	return bootstrapID(namespace, snapshot), nil
}
