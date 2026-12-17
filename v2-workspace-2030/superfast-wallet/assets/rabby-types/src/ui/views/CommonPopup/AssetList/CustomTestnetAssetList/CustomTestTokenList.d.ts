import React from 'react';
import { Props as TokenItemProps } from './CustomTestnetTokenItem';
export interface Props {
    list?: TokenItemProps['item'][];
    isSearch: boolean;
    onFocusInput: () => void;
    isNoResults?: boolean;
    onAdd?: (item: TokenItemProps['item']) => void;
    onRemove?: (item: TokenItemProps['item']) => void;
}
export declare const CustomTestnetTokenList: React.FC<Props>;
