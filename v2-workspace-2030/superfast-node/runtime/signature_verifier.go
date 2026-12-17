package runtime

import "superfast-node/structure"

// TransactionSignatureVerifier attests only mathematical signature validity.
// Implementations are supplied by the trusted host, never by RPC parameters.
type TransactionSignatureVerifier interface {
	VerifySignatures(structure.Transaction) (bool, error)
}
