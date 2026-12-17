import React from 'react';
import { Props as TokenItemProps } from '../TokenItem';
export interface Props {
    list?: TokenItemProps['item'][];
    virtual?: {
        height: number;
        itemSize: number;
    };
    EmptyComponent?: React.ReactNode;
}
export declare const TokenTable: React.FC<Props>;
