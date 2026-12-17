package rpc

import (
	"context"
	"encoding/json"
	"fmt"
)

func RegisterDefaultHandlers(router *Router, backend LedgerBackend) {
	_ = router.Register("getNativeWalletState", nativeWalletHandler(backend, false))
	_ = router.Register("estimateNativeTransfer", nativeWalletHandler(backend, true))
	registerEVMHandlers(router, backend)
	registerStablecoinHandlers(router, backend)
	registerRWAHandlers(router, backend)
	registerRewardHandlers(router, backend)
	registerMarketHandlers(router, backend)
	_ = router.Register(MethodGetBalance, getBalanceHandler(backend))
	_ = router.Register(MethodGetAccountType, getAccountTypeHandler(backend))
	_ = router.Register(MethodGetAccountInfo, getAccountInfoHandler(backend))
	_ = router.Register(MethodGetLatestBlockhash, getLatestBlockhashHandler(backend))
	_ = router.Register(MethodSendTransaction, sendTransactionHandler(backend))
	_ = router.Register(MethodSendNativeTransferBatch, nativeTransferBatchHandler(backend))
	_ = router.Register(MethodSendTransactionBatch, transactionBatchHandler(backend))
	_ = router.Register(MethodSimulateTransaction, simulateTransactionHandler(backend))
	_ = router.Register(MethodGetBlock, getBlockHandler(backend))
	_ = router.Register(MethodGetTransaction, getTransactionHandler(backend))
	_ = router.Register(MethodGetAddressTransactions, getAddressTransactionsHandler(backend))
	_ = router.Register(MethodGetContractPrograms, getContractProgramsHandler(backend))
	_ = router.Register(MethodGetAssetState, getAssetStateHandler(backend))
	_ = router.Register(MethodTreasuryTransfer, treasuryTransferHandler(backend))
	_ = router.Register(MethodTransfer, transferHandler(backend))
	_ = router.Register(MethodRegisterValidator, signedTransactionRequiredHandler(MethodRegisterValidator))
	_ = router.Register(MethodRegisterValidatorIdentity, signedTransactionRequiredHandler(MethodRegisterValidatorIdentity))
	_ = router.Register(MethodStake, signedTransactionRequiredHandler(MethodStake))
	_ = router.Register(MethodUnstake, signedTransactionRequiredHandler(MethodUnstake))
	_ = router.Register(MethodGetLocalValidatorIdentity, getLocalValidatorIdentityHandler(backend))
	_ = router.Register(MethodGetValidatorSet, getValidatorSetHandler(backend))
	_ = router.Register(MethodGetNodeStatus, getNodeStatusHandler(backend))
	_ = router.Register(MethodGetPeerNetwork, getPeerNetworkHandler(backend))
	_ = router.Register(MethodGetConsensusStatus, getConsensusStatusHandler(backend))
	_ = router.Register(MethodGetMetrics, getMetricsHandler(backend))
	_ = router.Register(MethodGetHealth, getHealthHandler(backend))
	_ = router.Register(MethodGetValidatorPairing, getValidatorPairingHandler(backend))
	_ = router.Register(MethodCompleteValidatorPairing, completeValidatorPairingHandler(backend))
}

// RegisterPublicHandlers 注册公网 RPC 方法 + 防止管理和私钥代签接口暴露给 APP。
func RegisterPublicHandlers(router *Router, backend LedgerBackend) {
	_ = router.Register("getNativeWalletState", nativeWalletHandler(backend, false))
	_ = router.Register("estimateNativeTransfer", nativeWalletHandler(backend, true))
	registerEVMHandlers(router, backend)
	registerStablecoinHandlers(router, backend)
	registerRWAHandlers(router, backend)
	registerRewardHandlers(router, backend)
	registerMarketHandlers(router, backend)
	_ = router.Register(MethodGetBalance, getBalanceHandler(backend))
	_ = router.Register(MethodGetAccountType, getAccountTypeHandler(backend))
	_ = router.Register(MethodGetAccountInfo, getAccountInfoHandler(backend))
	_ = router.Register(MethodGetLatestBlockhash, getLatestBlockhashHandler(backend))
	_ = router.Register(MethodSendTransaction, sendTransactionHandler(backend))
	_ = router.Register(MethodSendNativeTransferBatch, nativeTransferBatchHandler(backend))
	_ = router.Register(MethodSendTransactionBatch, transactionBatchHandler(backend))
	_ = router.Register(MethodSimulateTransaction, simulateTransactionHandler(backend))
	_ = router.Register(MethodGetBlock, getBlockHandler(backend))
	_ = router.Register(MethodGetTransaction, getTransactionHandler(backend))
	_ = router.Register(MethodGetAddressTransactions, getAddressTransactionsHandler(backend))
	_ = router.Register(MethodGetContractPrograms, getContractProgramsHandler(backend))
	_ = router.Register(MethodGetAssetState, getAssetStateHandler(backend))
	_ = router.Register(MethodGetValidatorSet, getValidatorSetHandler(backend))
	_ = router.Register(MethodGetNodeStatus, getNodeStatusHandler(backend))
	_ = router.Register(MethodGetPeerNetwork, getPeerNetworkHandler(backend))
	_ = router.Register(MethodGetHealth, getHealthHandler(backend))
}

func RegisterBootstrapHandlers(router *Router, backend BootstrapNodeBackend) {
	_ = router.Register(MethodBootstrapRegisterValidator, bootstrapRegisterValidatorHandler(backend))
	_ = router.Register(MethodGetBootstrapManifest, getBootstrapManifestHandler(backend))
	_ = router.Register(MethodGetBootstrapStatus, getBootstrapStatusHandler(backend))
	RegisterPublicForwardHandlers(router, backend)
	_ = router.Register(MethodGetNodeStatus, getNodeStatusHandler(backend))
	_ = router.Register(MethodGetPeerNetwork, getPeerNetworkHandler(backend))
	_ = router.Register(MethodGetHealth, getHealthHandler(backend))
}

func RegisterPublicForwardHandlers(router *Router, backend PublicRPCForwardBackend) {
	for _, method := range publicForwardMethods() {
		methodName := method
		_ = router.Register(methodName, publicForwardHandler(backend, methodName))
	}
}

func publicForwardMethods() []string {
	return []string{
		"getNativeWalletState",
		"estimateNativeTransfer",
		MethodGetEVMRealm,
		MethodCallEVM,
		MethodGetEVMCode,
		MethodGetEVMTemplateRegistry,
		MethodGetBalance,
		MethodGetAccountType,
		MethodGetAccountInfo,
		MethodGetLatestBlockhash,
		MethodSendTransaction,
		MethodSendNativeTransferBatch,
		MethodSimulateTransaction,
		MethodGetBlock,
		MethodGetTransaction,
		MethodGetAddressTransactions,
		MethodGetContractPrograms,
		MethodGetAssetState,
		MethodGetStablecoinCapabilities,
		MethodGetStablecoins,
		MethodGetStablecoinState,
		MethodGetStablecoinOrders,
		MethodGetRWACapabilities,
		MethodGetRewardCapabilities,
		MethodGetRewardState,
		MethodGetRWAAssets,
		MethodGetRWAState,
		MethodGetRWAProposal,
		MethodGetRWADividend,
		MethodGetValidatorSet,
	}
}

func publicForwardHandler(backend PublicRPCForwardBackend, method string) HandlerFunc {
	return func(ctx context.Context, params json.RawMessage) (any, *Error) {
		if backend == nil {
			return nil, ErrMethodUnavailable
		}
		result, rpcError, err := backend.ForwardPublicRPC(ctx, method, params)
		if err != nil {
			return nil, internalError(fmt.Sprintf("forward public rpc: %v", err))
		}
		if rpcError != nil {
			return nil, rpcError
		}
		if len(result) == 0 {
			return json.RawMessage("null"), nil
		}
		return result, nil
	}
}
