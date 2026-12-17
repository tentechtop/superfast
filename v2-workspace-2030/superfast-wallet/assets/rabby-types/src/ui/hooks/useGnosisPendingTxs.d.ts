import { SafeTransactionItem } from '@rabby-wallet/gnosis-sdk/dist/api';
import type { Options } from 'ahooks/lib/useRequest/src/types';
export declare const useGnosisPendingTxs: (params: {
    address?: string;
}, options?: Options<{
    total: number;
    results: {
        networkId: string;
        txs: SafeTransactionItem[];
    }[];
} | undefined | null, any[]>) => import("ahooks/lib/useRequest/src/types").Result<{
    total: number;
    results: {
        networkId: string;
        txs: SafeTransactionItem[];
    }[];
} | null | undefined, any[]>;
