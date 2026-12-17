import React from 'react';
import { UsedChain } from '@rabby-wallet/rabby-api/dist/types';
export interface Account {
    address: string;
    balance?: number;
    index: number;
    chains?: UsedChain[];
    firstTxTime?: number;
    aliasName?: string;
}
export interface Props {
    loading: boolean;
    data?: Account[];
    preventLoading?: boolean;
}
export declare const AccountList: React.FC<Props>;
