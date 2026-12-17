import React from 'react';
import { SummaryToken } from '@rabby-wallet/rabby-api/dist/types';
export interface Props {
    item: SummaryToken & {
        _value: number;
        _percent: number;
    };
}
export declare const SummaryItem: React.FC<Props>;
