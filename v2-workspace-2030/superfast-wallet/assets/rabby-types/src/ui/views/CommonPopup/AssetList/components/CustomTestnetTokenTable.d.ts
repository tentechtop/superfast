import React from 'react';
import { Props as TokenItemProps } from '../CustomTestnetAssetList/CustomTestnetTokenItem';
export interface Props {
    list?: TokenItemProps['item'][];
    onAdd?: (item: TokenItemProps['item']) => void;
    onRemove?: (item: TokenItemProps['item']) => void;
    virtual?: {
        height: number;
        itemSize: number;
    };
    EmptyComponent?: React.ReactNode;
}
export declare const CustomTestnetTokenTable: React.FC<Props>;
