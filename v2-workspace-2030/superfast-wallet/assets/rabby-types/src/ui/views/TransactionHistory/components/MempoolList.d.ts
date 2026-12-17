/// <reference types="react" />
import { TransactionHistoryItem } from '@/background/service/transactionHistory';
export declare const MempoolList: ({ tx, onReBroadcast, }: {
    tx: TransactionHistoryItem;
    onReBroadcast?(): void;
}) => JSX.Element;
