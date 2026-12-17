interface WatcherItem {
    address: string;
    chainId: number;
    nonce: string;
    reqId: string;
}
interface TransactionBroadcastWatcherStore {
    pendingTx: Record<string, WatcherItem>;
}
declare class TransactionBroadcastWatcher {
    store: TransactionBroadcastWatcherStore;
    timers: {};
    init: () => Promise<void>;
    addTx: (reqId: string, data: WatcherItem) => void;
    updateTx: (id: string, data: Partial<WatcherItem>) => void;
    queryTxRequests: () => Promise<void>;
    removeTx: (reqId: string) => void;
    roll: () => void;
    clearPendingTx: (address: string, chainId?: number) => void;
    removeLocalPendingTx: ({ address, chainId, nonce, }: {
        address: string;
        chainId: number;
        nonce: number;
    }) => void;
}
export declare const transactionBroadcastWatchService: TransactionBroadcastWatcher;
export {};
