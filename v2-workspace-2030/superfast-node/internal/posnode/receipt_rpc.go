package posnode

import (
	"encoding/base64"
	"encoding/json"
	"strconv"

	"superfast-node/consensus"
	"superfast-node/rpc"
	"superfast-node/structure"
)

func (node *posNode) attachExecutionReceipt(result *rpc.TransactionDetailResult, proposal consensus.BlockProposal, hash structure.Hash) {
	outcomes, err := node.ledger.BlockOutcomesByHash(hash)
	if err != nil {
		result.Status = "execution_unavailable"
		result.Error = "authenticated receipt unavailable"
		return
	}
	if len(outcomes) == 0 {
		return
	}
	for index, outcome := range outcomes {
		if outcome.Receipt == nil || outcome.Receipt.TransactionID != result.Signature {
			continue
		}
		r := outcome.Receipt
		h, err := r.Hash()
		if err != nil {
			result.Status = "execution_unavailable"
			return
		}
		hashes := make([]structure.Hash, len(outcomes))
		for i, o := range outcomes {
			if o.Receipt == nil {
				return
			}
			digest, err := o.Receipt.Hash()
			if err != nil {
				return
			}
			hashes[i] = digest
		}
		branch, err := structure.ReceiptProof(hashes, index)
		if err != nil {
			result.Status = "execution_unavailable"
			return
		}
		proof := make([]string, len(branch))
		for i, h := range branch {
			proof[i] = h.String()
		}
		dto := &rpc.ExecutionReceiptResult{Version: r.Version, TransactionID: r.TransactionID, ChainID: r.ChainID, Hash: h.String(), BlockReceiptRoot: proposal.Header.ReceiptRoot.String(), ReceiptIndex: index, ReceiptCount: len(outcomes), ReceiptProof: proof, FeeLamports: strconv.FormatUint(r.FeeLamports, 10), ComputeUnits: r.ComputeUnits}
		encoded, err := json.Marshal(r)
		if err != nil {
			result.Status = "execution_unavailable"
			return
		}
		dto.CanonicalBase64 = base64.StdEncoding.EncodeToString(encoded)
		dto.LogMessages = append([]string(nil), r.LogMessages...)
		dto.EVMEvents = rpc.ProjectEVMEvents(r.EVMEvents)
		result.ExecutionReceipt = dto
		result.ExecutionStatusAvailable = true
		if outcome.Status == structure.TransactionStatusFailed {
			result.Status = "failed"
			result.Error = outcome.Error
		}
		return
	}
}
