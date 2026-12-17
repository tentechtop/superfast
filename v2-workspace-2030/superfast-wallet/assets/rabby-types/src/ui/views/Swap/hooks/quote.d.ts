import { CHAINS_ENUM } from '@debank/common';
import { ExplainTxResponse, TokenItem, Tx } from '@rabby-wallet/rabby-api/dist/types';
import { DEX_ENUM } from '@rabby-wallet/rabby-swap';
import { QuoteResult } from '@rabby-wallet/rabby-swap/dist/quote';
export interface validSlippageParams {
    chain: CHAINS_ENUM;
    slippage: string;
    payTokenId: string;
    receiveTokenId: string;
}
export declare const useQuoteMethods: () => {
    validSlippage: ({ chain, slippage, payTokenId, receiveTokenId, }: validSlippageParams) => Promise<import("@rabby-wallet/rabby-api/dist/types").SlippageStatus>;
    getSwapList: (addr: string, start?: any, limit?: any) => Promise<{
        list: import("@rabby-wallet/rabby-api/dist/types").SwapItem[];
        last: import("@rabby-wallet/rabby-api/dist/types").SwapTradeList;
        totalCount: number;
    }>;
    postSwap: ({ payToken, receiveToken, payAmount, slippage, dexId, txId, quote, tx, }: postSwapParams) => Promise<any>;
    getToken: ({ addr, chain, tokenId }: getTokenParams) => Promise<TokenItem>;
    getTokenApproveStatus: ({ payToken, receiveToken, payAmount, chain, dexId, }: Pick<getDexQuoteParams, 'payToken' | 'receiveToken' | 'payAmount' | 'chain' | 'dexId'>) => Promise<boolean[]>;
    getPreExecResult: ({ userAddress, chain, payToken, receiveToken, payAmount, dexId, quote, }: getPreExecResultParams) => Promise<{
        shouldApproveToken: boolean;
        shouldTwoStepApprove: boolean;
        swapPreExecTx: ExplainTxResponse;
        gasPrice: number;
        gasUsdValue: string;
        gasUsd: string;
    }>;
    getDexQuote: ({ payToken, receiveToken, userAddress, slippage, fee: feeAfterDiscount, payAmount, chain, dexId, setQuote, }: getDexQuoteParams & {
        setQuote?: ((quote: TDexQuoteData) => void) | undefined;
    }) => Promise<TDexQuoteData>;
    getAllQuotes: (params: Omit<getDexQuoteParams, "dexId"> & {
        setQuote: (quote: TDexQuoteData) => void;
    }) => Promise<TDexQuoteData | TDexQuoteData[]>;
    supportedDEXList: string[];
};
export interface postSwapParams {
    payToken: TokenItem;
    receiveToken: TokenItem;
    payAmount: string;
    slippage: string;
    dexId: string;
    txId: string;
    quote: QuoteResult;
    tx: Tx;
}
interface getTokenParams {
    addr: string;
    chain: CHAINS_ENUM;
    tokenId: string;
}
export declare const getRouter: (dexId: DEX_ENUM, chain: CHAINS_ENUM) => string;
export declare const getSpender: (dexId: DEX_ENUM, chain: CHAINS_ENUM) => string;
interface getPreExecResultParams extends Omit<getDexQuoteParams, 'fee' | 'slippage'> {
    quote: QuoteResult;
}
export type QuotePreExecResultInfo = {
    shouldApproveToken: boolean;
    shouldTwoStepApprove: boolean;
    swapPreExecTx: ExplainTxResponse;
    gasPrice: number;
    gasUsd: string;
    gasUsdValue: string;
    isSdkPass?: boolean;
} | null;
interface getDexQuoteParams {
    payToken: TokenItem;
    receiveToken: TokenItem;
    userAddress: string;
    slippage: string;
    fee: string;
    payAmount: string;
    chain: CHAINS_ENUM;
    dexId: DEX_ENUM;
}
export type TDexQuoteData = {
    data: null | QuoteResult;
    name: string;
    isDex: true;
    preExecResult: QuotePreExecResultInfo;
    loading?: boolean;
    isBest?: boolean;
};
export declare function isSwapWrapToken(payTokenId: string, receiveId: string, chain: CHAINS_ENUM): boolean;
export type QuoteProvider = {
    name: string;
    error?: boolean;
    quote: QuoteResult | null;
    manualClick?: boolean;
    preExecResult: QuotePreExecResultInfo;
    shouldApproveToken: boolean;
    shouldTwoStepApprove: boolean;
    halfBetterRate?: string;
    quoteWarning?: [string, string];
    gasPrice?: number;
    activeLoading?: boolean;
    activeTx?: string;
    actualReceiveAmount: string | number;
    gasUsd?: string;
};
export {};
