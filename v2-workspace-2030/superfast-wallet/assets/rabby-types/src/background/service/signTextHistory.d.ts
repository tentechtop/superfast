import { ConnectedSite } from './permission';
export interface SignTextHistoryItem {
    site: ConnectedSite;
    createAt: number;
    text: string;
    type: 'personalSign' | 'ethSignTypedData' | 'ethSignTypedDataV1' | 'ethSignTypedDataV3' | 'ethSignTypedDataV4';
}
interface SignTextHistoryStore {
    history: Record<string, SignTextHistoryItem[]>;
}
declare class PermissionService {
    store: SignTextHistoryStore;
    private _txHistoryLimit;
    init: () => Promise<void>;
    createHistory: ({ address, origin, text, type, }: {
        address: string;
        origin: string;
        text: string;
        type: SignTextHistoryItem['type'];
    }) => void;
    getHistory: (address: string) => SignTextHistoryItem[];
    removeList: (address: string) => void;
    clearAllExpiredHistory: () => void;
}
declare const _default: PermissionService;
export default _default;
