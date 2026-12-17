/// <reference types="node" />
/// <reference types="node" />
import EventEmitter from 'events';
import { FeeMarketEIP1559Transaction, Transaction, TypedTransaction } from '@ethereumjs/tx';
import { OneKeyBridgeInterface } from './onekey-bridge-interface';
export declare enum LedgerHDPathType {
    LedgerLive = "LedgerLive",
    Legacy = "Legacy",
    BIP44 = "BIP44"
}
type HDPathType = LedgerHDPathType;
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
declare class OneKeyKeyring extends EventEmitter {
    static type: string;
    type: string;
    accounts: string[];
    hdk: any;
    page: number;
    perPage: number;
    unlockedAccount: number;
    paths: {};
    hdPath: string;
    deviceId: string | null;
    connectId: string | null;
    passphraseState: string | undefined;
    accountDetails: Record<string, AccountDetail>;
    bridge: OneKeyBridgeInterface;
    constructor(opts?: any & {
        bridge: OneKeyBridgeInterface;
    });
    init(): Promise<void>;
    serialize(): Promise<any>;
    deserialize(opts?: any): Promise<void>;
    isUnlocked(): boolean;
    cleanUp(): void;
    unlock(): Promise<string>;
    setAccountToUnlock(index: string): void;
    addAccounts(n?: number): Promise<any>;
    getFirstPage(): Promise<any>;
    getNextPage(): Promise<any>;
    getPreviousPage(): Promise<any>;
    getAddresses(start: number, end: number): Promise<any>;
    __getPage(increment: number): Promise<any>;
    getAccounts(): Promise<string[]>;
    removeAccount(address: string): void;
    signTransaction(address: string, tx: TypedTransaction): Promise<any>;
    _signTransaction(address: any, chainId: any, tx: TypedTransaction, handleSigning: any): Promise<Transaction | import("@ethereumjs/tx").AccessListEIP2930Transaction | FeeMarketEIP1559Transaction | import("@ethereumjs/tx").BlobEIP4844Transaction>;
    signMessage(withAccount: string, data: string): Promise<any>;
    signPersonalMessage(withAccount: string, message: string): Promise<any>;
    signTypedData(address: any, data: any, opts: any): Promise<unknown>;
    signTypedData_v1(address: any, typedData: any, opts?: {}): void;
    signTypedData_v3_v4(address: any, typedData: any, opts?: {
        version?: 'V3' | 'V4';
    }): Promise<unknown>;
    exportAccount(): Promise<any>;
    forgetDevice(): void;
    _normalize(buf: Buffer): string;
    _addressFromIndex(pathBase: string, i: number): string;
    _pathFromAddress(address: string): string;
    indexFromAddress(address: string): any;
    getCurrentAccounts(): Promise<Account[]>;
    private getPathBasePublicKey;
    private _fixAccountDetail;
}
export default OneKeyKeyring;
