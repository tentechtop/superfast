import { CHAINS_ENUM } from 'consts';
declare class Transaction {
    nonce: string;
    hash: string;
    chain: CHAINS_ENUM;
    createdTime: number;
    constructor(nonce: string, hash: string, chain: CHAINS_ENUM);
}
interface TransactionWatcherStore {
    pendingTx: Record<string, Transaction>;
}
declare class TransactionWatcher {
    store: TransactionWatcherStore;
    timers: {};
    init: () => Promise<void>;
    addTx: (id: string, { hash, chain, nonce }: {
        hash: string;
        chain: CHAINS_ENUM;
        nonce: string;
    }) => void;
    checkStatus: (id: string) => Promise<any>;
    notify: (id: string, txReceipt: any) => Promise<void>;
    roll: () => void;
    _queryList: (ids: string[]) => Promise<void>;
    _removeTx: (id: string) => void;
    clearPendingTx: (address: string, chainId?: number) => void;
    removeLocalPendingTx: ({ address, chainId, nonce, }: {
        address: string;
        chainId: number;
        nonce: number;
    }) => void;
    _clearBefore: (id: string) => void;
}
declare const _default: TransactionWatcher;
export default _default;
