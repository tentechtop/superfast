/// <reference types="react" />
import { TxRequest } from '@rabby-wallet/rabby-api/dist/types';
import { TransactionGroup, TransactionHistoryItem } from 'background/service/transactionHistory';
export declare const TransactionPendingTag: ({ item, onReBroadcast, txRequests, }: {
    item: TransactionGroup;
    onReBroadcast?(tx: TransactionHistoryItem): void;
    txRequests: Record<string, TxRequest>;
}) => JSX.Element | null;
