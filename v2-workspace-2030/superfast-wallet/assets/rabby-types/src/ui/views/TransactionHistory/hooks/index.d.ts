import { TransactionGroup } from '@/background/service/transactionHistory';
import { TokenItem, TxRequest } from '@rabby-wallet/rabby-api/dist/types';
export declare const useTxRequests: (reqIds: string | string[], options?: {
    onSuccess?: ((data: Record<string, TxRequest>) => void) | undefined;
} | undefined) => import("ahooks/lib/useRequest/src/types").Result<import("lodash").Dictionary<TxRequest>, []>;
export declare const useGetTx: ({ hash, serverId, gasPrice, }: {
    hash?: string | undefined;
    serverId?: string | undefined;
    gasPrice: number;
}) => import("ahooks/lib/useRequest/src/types").Result<{
    hash: string;
    code: number;
    status: number;
    gas_used: number;
    token: TokenItem;
} | undefined, []>;
export declare const useLoadTxRequests: (pendings: TransactionGroup[], options?: {
    onSuccess?: ((data: Record<string, TxRequest>) => void) | undefined;
} | undefined) => {
    txRequests: import("lodash").Dictionary<TxRequest>;
    reloadTxRequests: () => Promise<import("lodash").Dictionary<TxRequest>>;
};
export declare const useLoadTxData: (item: TransactionGroup) => {
    txQueues: Record<string, {
        frontTx?: number | undefined;
        gasUsed?: number | undefined;
        token?: TokenItem | undefined;
        tokenCount?: number | undefined;
    }>;
    runLoadTxData: () => Promise<Record<string, {
        frontTx?: number | undefined;
        gasUsed?: number | undefined;
        token?: TokenItem | undefined;
        tokenCount?: number | undefined;
    }> | undefined>;
    gasTokenSymbol: string;
    gasUSDValue: string | number;
    gasTokenCount: number;
};
