import { CHAINS_ENUM } from '@debank/common';
export interface RPCItem {
    url: string;
    enable: boolean;
}
export type RPCServiceStore = {
    customRPC: Record<string, RPCItem>;
};
declare class RPCService {
    store: RPCServiceStore;
    rpcStatus: Record<string, {
        expireAt: number;
        available: boolean;
    }>;
    init: () => Promise<void>;
    hasCustomRPC: (chain: CHAINS_ENUM) => boolean;
    getRPCByChain: (chain: CHAINS_ENUM) => RPCItem;
    getAllRPC: () => Record<string, RPCItem>;
    setRPC: (chain: CHAINS_ENUM, url: string) => void;
    setRPCEnable: (chain: CHAINS_ENUM, enable: boolean) => void;
    removeCustomRPC: (chain: CHAINS_ENUM) => void;
    requestCustomRPC: (chain: CHAINS_ENUM, method: string, params: any[]) => Promise<any>;
    request: (host: string, method: string, params: any[], timeout?: number) => Promise<any>;
    ping: (chain: CHAINS_ENUM) => Promise<boolean>;
}
declare const _default: RPCService;
export default _default;
