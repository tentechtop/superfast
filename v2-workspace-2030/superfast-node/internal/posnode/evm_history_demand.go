package posnode

import "superfast-node/structure"

// Fixed positive native transfers cannot execute EVM BLOCKHASH. Everything
// else conservatively retains the full historical context, including loaders,
// stake registration, mixed calls and malformed/unrecognized instructions.
func requiresEVMBlockHashes(transactions []structure.Transaction) bool {
	for _, tx := range transactions {
		if !structure.IsNativeTransferTransaction(tx) {
			return true
		}
	}
	return false
}
