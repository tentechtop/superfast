import { TransactionGroup, TransactionHistoryItem } from '@/background/service/transactionHistory';
export declare const findMaxGasTx: (txs: TransactionHistoryItem[]) => TransactionHistoryItem;
export declare const checkIsPendingTxGroup: (txGroup: TransactionGroup) => boolean;
export declare const getPendingGroupCategory: (pendings: TransactionGroup[]) => {
    unbroadcastedTxs: (TransactionHistoryItem & {
        reqId: string;
    })[];
    broadcastedTxs: (TransactionHistoryItem & {
        hash: string;
    })[];
};
