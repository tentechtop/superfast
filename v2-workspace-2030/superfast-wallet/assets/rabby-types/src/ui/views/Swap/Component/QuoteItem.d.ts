import { CHAINS_ENUM } from '@debank/common';
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { QuoteResult } from '@rabby-wallet/rabby-swap/dist/quote';
import React from 'react';
import { QuotePreExecResultInfo, QuoteProvider } from '../hooks/quote';
export interface QuoteItemProps {
    onlyShowErrorQuote?: boolean;
    quote: QuoteResult | null;
    name: string;
    loading?: boolean;
    payToken: TokenItem;
    receiveToken: TokenItem;
    payAmount: string;
    chain: CHAINS_ENUM;
    isBestQuote: boolean;
    bestQuoteGasUsd: string;
    bestQuoteAmount: string;
    userAddress: string;
    slippage: string;
    fee: string;
    isLoading?: boolean;
    quoteProviderInfo: {
        name: string;
        logo: string;
    };
    inSufficient: boolean;
    setActiveProvider?: React.Dispatch<React.SetStateAction<QuoteProvider | undefined>>;
    sortIncludeGasFee: boolean;
}
export declare const DexQuoteItem: (props: QuoteItemProps & {
    preExecResult: QuotePreExecResultInfo;
    onErrQuote?: React.Dispatch<React.SetStateAction<string[]>>;
    onlyShow?: boolean;
}) => JSX.Element | null;
