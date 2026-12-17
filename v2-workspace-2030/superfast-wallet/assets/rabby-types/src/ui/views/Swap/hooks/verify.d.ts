import { CHAINS_ENUM } from '@debank/common';
import { DEX_ENUM } from '@rabby-wallet/rabby-swap';
import { QuoteResult } from '@rabby-wallet/rabby-swap/dist/quote';
type ValidateTokenParam = {
    id: string;
    symbol: string;
    decimals: number;
};
export declare const verifyRouterAndSpender: (chain: CHAINS_ENUM, dexId: DEX_ENUM, router?: string, spender?: string, payTokenId?: string, receiveTokenId?: string) => boolean[];
export declare const verifyCalldata: <T extends import("@rabby-wallet/rabby-swap/dist/quote").TxWithChainId>(data: QuoteResult | null, dexId: DEX_ENUM | null, slippage: string | number, tx?: T | undefined) => boolean;
type VerifySdkParams<T extends ValidateTokenParam> = {
    chain: CHAINS_ENUM;
    dexId: DEX_ENUM;
    slippage: string | number;
    data: QuoteResult | null;
    payToken: T;
    receiveToken: T;
};
export declare const verifySdk: <T extends ValidateTokenParam>(p: VerifySdkParams<T>) => {
    isSdkDataPass: boolean;
};
export {};
