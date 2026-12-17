/// <reference types="react" />
import { TxRequest } from 'background/service/openapi';
import { TransactionGroup } from 'background/service/transactionHistory';
export declare const TransactionItem: ({ item, canCancel, onComplete, onQuickCancel, onRetry, txRequests, onClearPending, }: {
    item: TransactionGroup;
    canCancel: boolean;
    onComplete?(): void;
    txRequests: Record<string, TxRequest>;
    onQuickCancel?(): void;
    onRetry?(): void;
    onClearPending?(): void;
}) => JSX.Element;
