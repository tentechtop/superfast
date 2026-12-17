/// <reference types="node" />
/// <reference types="node" />
import 'regenerator-runtime/runtime';
import EventEmitter from 'events';
import { TypedTransaction } from '@ethereumjs/tx';
import { BitBox02BridgeInterface } from './bitbox02-bridge-interface';
declare class BitBox02Keyring extends EventEmitter {
    static type: string;
    type: string;
    accounts: string[];
    page: number;
    perPage: number;
    unlockedAccount: number;
    paths: {};
    hdPath: string;
    bridge: BitBox02BridgeInterface;
    constructor(opts?: any & {
        bridge: BitBox02BridgeInterface;
    });
    serialize(): Promise<any>;
    deserialize(opts?: any): Promise<void>;
    init(): Promise<void>;
    isUnlocked(): boolean;
    setAccountToUnlock(index: string): void;
    addAccounts(n?: number): Promise<string[]>;
    getFirstPage(): Promise<any>;
    getNextPage(): Promise<any>;
    getPreviousPage(): Promise<any>;
    __getPage(increment: any): Promise<any[]>;
    getAddresses(start: number, end: number): Promise<any[]>;
    getAccounts(): Promise<string[]>;
    removeAccount(address: string): void;
    signTransaction(address: any, tx: TypedTransaction): Promise<TypedTransaction>;
    signMessage(withAccount: string, data: string): Promise<any>;
    signPersonalMessage(withAccount: any, message: any): Promise<string>;
    signTypedData(withAccount: any, data: any, options?: any): Promise<string>;
    exportAccount(): Promise<any>;
    forgetDevice(): void;
    _normalize(buf: Buffer): string;
    _addressFromIndex(pathBase: string, i: number): string;
    _pathFromAddress(address: string): string;
    getCurrentAccounts(): Promise<{
        address: string;
        index: any;
    }[]>;
}
export default BitBox02Keyring;
