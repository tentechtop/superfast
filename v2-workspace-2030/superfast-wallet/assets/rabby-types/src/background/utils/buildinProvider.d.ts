/// <reference types="node" />
import { EventEmitter } from 'events';
interface StateProvider {
    accounts: string[] | null;
    isConnected: boolean;
    isUnlocked: boolean;
    initialized: boolean;
    isPermanentlyDisconnected: boolean;
}
export declare class EthereumProvider extends EventEmitter {
    currentAccount: string;
    currentAccountType: string;
    currentAccountBrand: string;
    chainId: string | null;
    selectedAddress: string | null;
    $ctx?: any;
    /**
     * The network ID of the currently connected Ethereum chain.
     * @deprecated
     */
    networkVersion: string | null;
    isRabby: boolean;
    isMetaMask: boolean;
    _isConnected: boolean;
    _initialized: boolean;
    _isUnlocked: boolean;
    _state: StateProvider;
    _metamask: {
        isUnlocked: () => Promise<unknown>;
    };
    constructor();
    initialize: () => Promise<void>;
    isConnected: () => boolean;
    request: (data: any) => Promise<any>;
    sendAsync: (payload: any, callback: any) => Promise<any> | undefined;
    send: (payload: any, callback?: any) => Promise<any> | {
        id: any;
        jsonrpc: any;
        result: any;
    } | undefined;
    shimLegacy: () => void;
}
declare const _default: {
    currentProvider: EthereumProvider;
};
export default _default;
