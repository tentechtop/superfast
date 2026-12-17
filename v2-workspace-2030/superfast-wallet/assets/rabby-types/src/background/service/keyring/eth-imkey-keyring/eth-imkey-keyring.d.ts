/// <reference types="node" />
import EventEmitter from 'events';
import { FeeMarketEIP1559Transaction, Transaction, TypedTransaction } from '@ethereumjs/tx';
import { ImKeyBridgeInterface } from './imkey-bridge-interface';
export declare enum LedgerHDPathType {
    LedgerLive = "LedgerLive",
    Legacy = "Legacy",
    BIP44 = "BIP44"
}
import HDPathType = LedgerHDPathType;
interface Account {
    address: string;
    index: number;
}
interface AccountDetail {
    hdPathBasePublicKey?: string;
    hdPath: string;
    hdPathType: HDPathType;
    index: number;
}
export declare class EthImKeyKeyring extends EventEmitter {
    static type: string;
    type: string;
    accounts: string[];
    page: number;
    perPage: number;
    unlockedAccount: number;
    paths: {};
    hdPathType: HDPathType;
    accountDetails: Record<string, AccountDetail>;
    usedHDPathTypeList: Record<string, HDPathType>;
    bridge: ImKeyBridgeInterface;
    hasHIDPermission: boolean;
    constructor(opts?: any & {
        bridge: ImKeyBridgeInterface;
    });
    serialize(): Promise<any>;
    deserialize(opts?: any): Promise<void>;
    authorizeHIDPermission(): void;
    cleanUp(): Promise<void>;
    invokeApp: ImKeyBridgeInterface['invokeApp'];
    unlock(): Promise<string | void>;
    setAccountToUnlock(index: string): void;
    addAccounts(n?: number): Promise<any>;
    getFirstPage(): Promise<any>;
    getNextPage(): Promise<any>;
    getPreviousPage(): Promise<any>;
    getAddresses(start: number, end: number): Promise<any>;
    __getPage(increment: number): Promise<any>;
    getAccounts(): Promise<string[]>;
    removeAccount(address: string): void;
    signTransaction(address: string, transaction: TypedTransaction): Promise<Transaction | FeeMarketEIP1559Transaction>;
    signMessage(withAccount: string, data: string): Promise<string>;
    signPersonalMessage(address: string, message: string): Promise<string>;
    signTypedData(address: any, data: any, opts: any): Promise<string>;
    exportAccount(): Promise<any>;
    forgetDevice(): void;
    private getPathForIndex;
    private addressFromIndex;
    private pathFromAddress;
    indexFromAddress(address: string): Promise<number>;
    getCurrentAccounts(): Promise<Account[]>;
    private getPathBasePublicKey;
    private getHDPathBase;
    setHDPathType(hdPathType: HDPathType): Promise<void>;
    setCurrentUsedHDPathType(): Promise<void>;
    getCurrentUsedHDPathType(): Promise<LedgerHDPathType>;
    getMaxAccountLimit(): number;
}
export {};
