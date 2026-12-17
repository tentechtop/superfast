package rpc

import (
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"reflect"
	"strconv"

	"superfast-node/internal/strictjson"
	"superfast-node/structure"
)

func ProjectEVMEvents(events []structure.EVMEvent) []EVMEventResult {
	var result []EVMEventResult
	for _, event := range events {
		e := EVMEventResult{Program: event.Program.String(), Realm: event.Realm.String(), Address: "0x" + hex.EncodeToString(event.Address[:]), Topics: make([]string, len(event.Topics)), Data: "0x" + hex.EncodeToString(event.Data)}
		for i, h := range event.Topics {
			e.Topics[i] = "0x" + hex.EncodeToString(h[:])
		}
		result = append(result, e)
	}
	return result
}

// VerifyExecutionReceipt verifies contents and membership against a separately
// authenticated block root. It does not establish that a remote block is final.
func VerifyExecutionReceipt(dto *ExecutionReceiptResult, trustedRoot structure.Hash, transactionID, chainID string) (*structure.ExecutionReceipt, error) {
	if dto == nil || len(dto.CanonicalBase64) == 0 || len(dto.CanonicalBase64) > 3<<20 || len(dto.ReceiptProof) > 18 {
		return nil, fmt.Errorf("receipt payload/proof unavailable or oversized")
	}
	data, err := base64.StdEncoding.DecodeString(dto.CanonicalBase64)
	if err != nil {
		return nil, err
	}
	var receipt structure.ExecutionReceipt
	if err := strictjson.DecodeLimit(data, &receipt, 2<<20); err != nil {
		return nil, err
	}
	hash, err := receipt.Hash()
	if err != nil {
		return nil, err
	}
	if receipt.TransactionID != transactionID || receipt.ChainID != chainID || dto.TransactionID != transactionID || dto.ChainID != chainID || dto.Version != receipt.Version || dto.Hash != hash.String() || dto.BlockReceiptRoot != trustedRoot.String() {
		return nil, fmt.Errorf("receipt identity or hash mismatch")
	}
	proof := make([]structure.Hash, len(dto.ReceiptProof))
	for i, s := range dto.ReceiptProof {
		proof[i], err = structure.HashFromBase58(s)
		if err != nil {
			return nil, err
		}
	}
	if err := structure.VerifyReceiptProof(hash, dto.ReceiptIndex, dto.ReceiptCount, proof, trustedRoot); err != nil {
		return nil, err
	}
	if dto.FeeLamports != strconv.FormatUint(receipt.FeeLamports, 10) || dto.ComputeUnits != receipt.ComputeUnits || !reflect.DeepEqual(dto.LogMessages, receipt.LogMessages) || !reflect.DeepEqual(dto.EVMEvents, ProjectEVMEvents(receipt.EVMEvents)) {
		return nil, fmt.Errorf("receipt projection differs from authenticated payload")
	}
	return &receipt, nil
}
