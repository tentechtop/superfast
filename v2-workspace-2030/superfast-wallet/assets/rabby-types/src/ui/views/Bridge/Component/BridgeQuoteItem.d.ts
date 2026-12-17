/// <reference types="react" />
import { TokenItem } from '@/background/service/openapi';
import BigNumber from 'bignumber.js';
import { SelectedBridgeQuote } from '../hooks';
interface QuoteItemProps extends SelectedBridgeQuote {
    payAmount: string;
    payToken: TokenItem;
    receiveToken: TokenItem;
    isBestQuote?: boolean;
    bestQuoteUsd: string;
    sortIncludeGasFee: boolean;
    setSelectedBridgeQuote?: (quote: SelectedBridgeQuote) => void;
    onlyShow?: boolean;
    loading?: boolean;
    inSufficient?: boolean;
}
export declare const bridgeQuoteEstimatedValueBn: (quote: SelectedBridgeQuote, receiveToken: TokenItem, sortIncludeGasFee: boolean) => BigNumber;
export declare const BridgeQuoteItem: (props: QuoteItemProps) => JSX.Element;
export {};
