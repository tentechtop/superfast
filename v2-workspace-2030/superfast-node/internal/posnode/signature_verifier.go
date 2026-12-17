package posnode

import "superfast-node/structure"

func (node *posNode) verifyTransactionSignatures(tx structure.Transaction) (bool, error) {
	if node.executor.SignatureVerifier != nil {
		return node.executor.SignatureVerifier.VerifySignatures(tx)
	}
	return tx.HasValidSignatures()
}
