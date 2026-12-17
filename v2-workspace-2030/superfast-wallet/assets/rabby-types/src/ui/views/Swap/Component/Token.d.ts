import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import React from 'react';
import { DrawerProps } from 'antd';
import { QuoteProvider } from '../hooks';
interface SwapTokenItemProps {
    type: 'from' | 'to';
    token?: TokenItem;
    value: string;
    chainId: string;
    onTokenChange: (token: TokenItem) => void;
    onValueChange?: (s: string) => void;
    label?: React.ReactNode;
    slider?: number;
    onChangeSlider?: (value: number, syncAmount?: boolean) => void;
    excludeTokens?: string[];
    inSufficient?: boolean;
    valueLoading?: boolean;
    currentQuote?: QuoteProvider;
    getContainer?: DrawerProps['getContainer'];
}
export declare const SwapTokenItem: (props: SwapTokenItemProps) => JSX.Element;
export {};
