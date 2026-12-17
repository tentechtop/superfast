/// <reference types="react" />
import { SelectedBridgeQuote } from '../hooks';
import { TokenItem } from '@/background/service/openapi';
import { DrawerProps } from 'antd';
interface QuotesProps {
    userAddress: string;
    loading: boolean;
    inSufficient: boolean;
    payToken: TokenItem;
    receiveToken: TokenItem;
    list?: SelectedBridgeQuote[];
    activeName?: string;
    visible: boolean;
    onClose: () => void;
    payAmount: string;
    setSelectedBridgeQuote: (quote?: SelectedBridgeQuote) => void;
    sortIncludeGasFee: boolean;
    getContainer?: DrawerProps['getContainer'];
}
export declare const Quotes: ({ list, activeName, inSufficient, sortIncludeGasFee, ...other }: QuotesProps) => JSX.Element;
export declare const QuoteList: (props: Omit<QuotesProps, 'sortIncludeGasFee'>) => JSX.Element;
export {};
