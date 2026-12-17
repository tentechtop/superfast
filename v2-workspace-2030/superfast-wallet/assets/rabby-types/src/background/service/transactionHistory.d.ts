import { Object as ObjectType } from 'ts-toolbelt';
import { Tx, ExplainTxResponse, TxPushType, TxRequest } from './openapi';
import { ConnectedSite } from './permission';
import { ActionRequireData, ParsedTransactionActionData } from '@rabby-wallet/rabby-action';
export interface TransactionHistoryItem {
    rawTx: Tx;
    createdAt: number;
    isCompleted: boolean;
    hash?: string;
    failed: boolean;
    gasUsed?: number;
    isSubmitFailed?: boolean;
    site?: ConnectedSite;
    pushType?: TxPushType;
    reqId?: string;
    isWithdrawed?: boolean;
    explain?: TransactionGroup['explain'];
    action?: TransactionGroup['action'];
}
export interface TransactionSigningItem {
    rawTx: Tx;
    explain?: ObjectType.Merge<ExplainTxResponse, {
        approvalId: string;
        calcSuccess: boolean;
    }>;
    action?: {
        actionData: ParsedTransactionActionData;
        requiredData: ActionRequireData;
    };
    id: string;
    isSubmitted?: boolean;
}
export interface TransactionGroup {
    chainId: number;
    nonce: number;
    txs: TransactionHistoryItem[];
    isPending: boolean;
    createdAt: number;
    completedAt?: number;
    dbIndexed: boolean;
    explain?: ObjectType.Merge<ExplainTxResponse, {
        approvalId: string;
        calcSuccess: boolean;
    }>;
    action?: {
        actionData: ParsedTransactionActionData;
        requiredData: ActionRequireData;
    };
    isFailed: boolean;
    isSubmitFailed?: boolean;
    $ctx?: any;
}
export interface TxHistoryStore {
    transactions: {
        [addr: string]: Record<string, TransactionGroup>;
    };
}
declare class TxHistory {
    /**
     * @description notice, always set store.transactions by calling `_setStoreTransaction`
     */
    store: TxHistoryStore;
    private _signingTxList;
    private _availableTxs;
    private _txHistoryLimit;
    addSigningTx(tx: Tx): string;
    getSigningTx(id: string): TransactionSigningItem | undefined;
    removeSigningTx(id: string): void;
    removeAllSigningTx(): void;
    updateSigningTx(id: string, data: {
        explain?: Partial<TransactionSigningItem['explain']>;
        rawTx?: Partial<TransactionSigningItem['rawTx']>;
        action?: {
            actionData: ParsedTransactionActionData;
            requiredData: ActionRequireData;
        };
        isSubmitted?: boolean;
    }): void;
    init(): Promise<void>;
    private _populateAvailableTxs;
    private _setStoreTransaction;
    filterOutTxDataOnBootstrap(): {
        actualTxs: {
            [x: string]: Record<string, TransactionGroup>;
        };
        deprecatedTransactions: {
            [addr: string]: Record<string, TransactionGroup>;
        };
        pendingTxIdsToRemove: string[];
    };
    getPendingCount(address: string): number;
    getPendingTxsByNonce(address: string, chainId: number, nonce: number): TransactionGroup[];
    addSubmitFailedTransaction({ tx, explain, origin, actionData, }: {
        tx: TransactionHistoryItem;
        explain: TransactionGroup['explain'];
        actionData: TransactionGroup['action'];
        origin: string;
    }): void;
    addTx({ tx, explain, actionData, origin, $ctx, isDropFailed, }: {
        tx: TransactionHistoryItem;
        explain: TransactionGroup['explain'];
        actionData: TransactionGroup['action'];
        origin: string;
        $ctx?: any;
        isDropFailed?: boolean;
    }): void;
    updateSingleTx(tx: TransactionHistoryItem): void;
    updateTxByTxRequest: (txRequest: TxRequest) => void;
    reloadTxRequest: ({ address, chainId, nonce, }: {
        address: string;
        chainId: number;
        nonce: number;
    }) => Promise<void>;
    reloadTx({ address, chainId, nonce, }: {
        address: string;
        chainId: number;
        nonce: number;
    }, duration?: number | boolean): Promise<number | undefined>;
    /**
     * @deprecated
     * @param address
     * @returns
     */
    loadPendingListQueue(address: any): Promise<TransactionGroup[]>;
    getList(address: string): {
        pendings: TransactionGroup[];
        completeds: TransactionGroup[];
    };
    removeList(address: string): void;
    completeTx({ address, chainId, nonce, hash, success, gasUsed, reqId, }: {
        address: string;
        chainId: number;
        nonce: number;
        hash?: string;
        reqId?: string;
        success?: boolean;
        gasUsed?: number;
    }): void;
    clearExpiredTxs(address: string): void;
    /**
     * @description clear expired txs, keep this.txHistoryLimit 100 compoleted transactions
     */
    clearAllExpiredTxs(): void;
    clearBefore({ address, chainId, nonce, }: {
        address: string;
        chainId: number;
        nonce: number;
    }): void;
    clearPendingTransactions(address: string, chainId?: number): void;
    removeLocalPendingTx({ address, chainId, nonce, }: {
        address: string;
        chainId: number;
        nonce: number;
    }): void;
    getPendingTxByHash(hash: string): TransactionHistoryItem | null;
    getNonceByChain(address: string, chainId: number): number | null;
    quickCancelTx: ({ address, chainId, nonce, reqId, }: {
        address: string;
        chainId: number;
        nonce: number;
        reqId: string;
    }) => Promise<void>;
    retryPushTx: ({ address, chainId, nonce, reqId, }: {
        address: string;
        chainId: number;
        nonce: number;
        reqId: string;
    }) => Promise<void>;
    getTxGroup: ({ address, chainId, nonce, }: {
        address: string;
        chainId: number;
        nonce: number;
    }) => TransactionGroup | null;
    markTransactionAsIndexed(address: string, chainId: number, hash: string): void;
}
declare const _default: TxHistory;
export default _default;
