/// <reference types="react" />
import { CHAINS_ENUM } from '@/constant';
import { BridgeQuote, TokenItem } from '@rabby-wallet/rabby-api/dist/types';
export interface SelectedBridgeQuote extends Omit<BridgeQuote, 'tx'> {
    shouldApproveToken?: boolean;
    shouldTwoStepApprove?: boolean;
    loading?: boolean;
    tx?: BridgeQuote['tx'];
    manualClick?: boolean;
}
export declare const tokenPriceImpact: (fromToken?: TokenItem, toToken?: TokenItem, fromAmount?: string | number, toAmount?: string | number) => {
    showLoss: boolean;
    lossUsd: string;
    diff: string;
    fromUsd: string;
    toUsd: string;
} | undefined;
export declare const useBridge: () => {
    slippageChanged: boolean;
    setSlippageChanged: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    slippageState: string;
    isSlippageLow: boolean;
    isSlippageHigh: boolean;
    slippage: string;
    setSlippage: (slippage: string) => void;
    autoSlippage: boolean;
    isCustomSlippage: boolean;
    setAutoSlippage: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    setIsCustomSlippage: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    clearExpiredTimer: () => void;
    fromChain: CHAINS_ENUM | undefined;
    fromToken: TokenItem | undefined;
    setFromToken: import("react").Dispatch<import("react").SetStateAction<TokenItem | undefined>>;
    switchFromChain: (changeChain?: CHAINS_ENUM, resetToken?: boolean) => void;
    toChain: CHAINS_ENUM | undefined;
    toToken: TokenItem | undefined;
    setToToken: import("react").Dispatch<import("react").SetStateAction<TokenItem | undefined>>;
    switchToChain: (changeChain?: CHAINS_ENUM, resetToken?: boolean) => void;
    switchToken: () => void;
    recommendFromToken: TokenItem | undefined;
    fillRecommendFromToken: () => void;
    inSufficient: boolean;
    amount: string;
    handleAmountChange: (v: string) => void;
    showLoss: boolean;
    openQuotesList: () => void;
    quoteLoading: boolean;
    quoteList: SelectedBridgeQuote[];
    bestQuoteId: {
        bridgeId: string;
        aggregatorId: string;
    } | undefined;
    selectedBridgeQuote: SelectedBridgeQuote | undefined;
    setSelectedBridgeQuote: (quote?: SelectedBridgeQuote) => void;
    maxNativeTokenGasPrice: number | undefined;
    setMaxNativeTokenGasPrice: import("react").Dispatch<import("react").SetStateAction<number | undefined>>;
};
