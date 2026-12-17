package posnode

import (
	"strconv"
	"superfast-node/rpc"
	"testing"
)

func TestNativeWalletEstimateMatchesSignedSimulation(t *testing.T) {
	node, source, destination := newRPCIntegrationTestNode(t)
	server := rpc.NewServer(rpc.ServerConfig{Logger: node.logger}, rpc.NewDefaultRouter(node))
	response := postPosNodeJSONRPC(t, server, 1, "estimateNativeTransfer", []any{source.PublicKey.String(), destination.PublicKey.String(), "10000"})
	estimate := decodePosNodeRPCResult[rpc.NativeTransferEstimate](t, response)
	if !estimate.Allowed {
		t.Fatal(estimate)
	}
	tx := newRPCTransferTransaction(t, node, source, destination.PublicKey, 10000)
	response = postPosNodeJSONRPC(t, server, 2, rpc.MethodSimulateTransaction, []any{encodeRPCTransaction(t, tx)})
	simulation := decodePosNodeRPCResult[rpc.TransactionSimulationResult](t, response)
	if simulation.Error != nil || estimate.Fee != simulation.FeeLamports {
		t.Fatalf("estimate %+v simulation %+v", estimate, simulation)
	}
	balance := decodePosNodeRPCResult[rpc.BalanceResult](t, postPosNodeJSONRPC(t, server, 3, rpc.MethodGetBalance, []any{source.PublicKey.String()}))
	if strconv.FormatUint(balance.Value, 10) != estimate.Source.Balance || node.pendingCount() != 0 {
		t.Fatal("read-only estimation or simulation changed state")
	}
}
