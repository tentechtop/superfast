/// <reference types="react" />
import { QuoteItemProps } from './QuoteItem';
import { TDexQuoteData } from '../hooks';
import { DrawerProps } from 'antd';
interface QuotesProps extends Omit<QuoteItemProps, 'bestQuoteAmount' | 'bestQuoteGasUsd' | 'name' | 'quote' | 'active' | 'isBestQuote' | 'quoteProviderInfo'> {
    list?: TDexQuoteData[];
    activeName?: string;
    visible: boolean;
    onClose: () => void;
    getContainer?: DrawerProps['getContainer'];
}
export declare const Quotes: ({ list, activeName, inSufficient, sortIncludeGasFee, getContainer, ...other }: QuotesProps) => JSX.Element;
export declare const QuoteList: (props: Omit<QuotesProps, 'sortIncludeGasFee'>) => JSX.Element;
export {};
