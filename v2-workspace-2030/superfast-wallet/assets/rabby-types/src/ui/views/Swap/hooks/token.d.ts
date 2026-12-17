/// <reference types="react" />
import { CHAINS_ENUM } from '@debank/common';
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { QuoteProvider, TDexQuoteData } from './quote';
export interface FeeProps {
    fee: '0.25' | '0';
    symbol?: string;
}
export declare const useTokenPair: (userAddress: string) => {
    autoSlippage: boolean;
    isCustomSlippage: boolean;
    setAutoSlippage: (bool: boolean) => void;
    setIsCustomSlippage: (bool: boolean) => void;
    slippageChanged: boolean;
    setSlippageChanged: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    slippageState: string;
    isSlippageLow: boolean;
    isSlippageHigh: boolean;
    slippage: string;
    setSlippage: (slippage: string) => void;
    bestQuoteDex: string;
    gasLevel: "custom" | "slow" | "normal" | "fast";
    gasLimit: number;
    gasList: any;
    passGasPrice: boolean;
    chain: CHAINS_ENUM;
    switchChain: (c: CHAINS_ENUM, opts?: {
        payTokenId?: string;
        changeTo?: boolean;
    }) => void;
    payToken: TokenItem | undefined;
    setPayToken: import("react").Dispatch<import("react").SetStateAction<TokenItem | undefined>>;
    receiveToken: TokenItem | undefined;
    setReceiveToken: (token?: TokenItem) => void;
    exchangeToken: () => void;
    payTokenIsNativeToken: boolean;
    handleAmountChange: (v: string) => void;
    setPayAmount: import("react").Dispatch<import("react").SetStateAction<string>>;
    inputAmount: string;
    isWrapToken: boolean;
    wrapTokenSymbol: string;
    inSufficient: boolean;
    feeRate: "0" | "0.25";
    openQuotesList: () => void;
    quoteLoading: boolean;
    quoteList: TDexQuoteData[];
    currentProvider: QuoteProvider | undefined;
    setActiveProvider: import("react").Dispatch<import("react").SetStateAction<QuoteProvider | undefined>>;
    slippageValidInfo: import("@rabby-wallet/rabby-api/dist/types").SlippageStatus | undefined;
    slippageValidLoading: boolean;
    slider: number;
    swapUseSlider: boolean;
    onChangeSlider: (v: number, syncAmount?: boolean) => void;
    clearExpiredTimer: () => void;
    lowCreditToken: TokenItem | undefined;
    lowCreditVisible: boolean;
    setLowCreditToken: import("react").Dispatch<import("react").SetStateAction<TokenItem | undefined>>;
    setLowCreditVisible: import("react").Dispatch<import("react").SetStateAction<boolean>>;
    showMoreVisible: boolean;
};
export declare const useDetectLoss: ({ receiveRawAmount: receiveAmount, payAmount, payToken, receiveToken, }: {
    payAmount: string;
    receiveRawAmount: string | number;
    payToken?: TokenItem | undefined;
    receiveToken?: TokenItem | undefined;
}) => boolean;
