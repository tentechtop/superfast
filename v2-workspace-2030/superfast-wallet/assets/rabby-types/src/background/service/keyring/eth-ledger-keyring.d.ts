/// <reference types="node" />
import Transport from '@ledgerhq/hw-transport';
import { LedgerHDPathType } from './helper';
import HDPathType = LedgerHDPathType;
interface Account {
    address: string;
    balance: number | null;
    index: number;
}
interface AccountDetail {
    hdPath: string;
    hdPathBasePublicKey?: string;
    hdPathType?: HDPathType;
}
declare class LedgerBridgeKeyring {
    accountDetails: Record<string, AccountDetail>;
    static type: string;
    type: string;
    page: number;
    perPage: number;
    unlockedAccount: number;
    paths: Record<string, number>;
    hdPath: any;
    accounts: any;
    transport: null | Transport;
    hasHIDPermission: null | boolean;
    usedHDPathTypeList: Record<string, HDPathType>;
    constructor(opts?: {});
    serialize(): Promise<{
        hdPath: any;
        accounts: any;
        accountDetails: Record<string, AccountDetail>;
        hasHIDPermission: boolean | null;
        usedHDPathTypeList: Record<string, LedgerHDPathType>;
    }>;
    deserialize(opts?: any): Promise<void>;
    _migrateAccountDetails(opts: any): void;
    isUnlocked(): boolean;
    setAccountToUnlock(index: any): void;
    setHdPath(hdPath: any): void;
    makeApp(signing?: boolean): Promise<void>;
    cleanUp(): Promise<void>;
    unlock(hdPath?: any, force?: boolean): Promise<string>;
    addAccounts(n?: number): Promise<unknown>;
    getFirstPage(): Promise<Account[]>;
    getNextPage(): Promise<Account[]>;
    getPreviousPage(): Promise<Account[]>;
    getAccounts(): Promise<any>;
    removeAccount(address: any): void;
    signTransaction(address: any, tx: any): Promise<any>;
    _signTransaction(address: any, rawTxHex: any, handleSigning: any): Promise<any>;
    signMessage(withAccount: any, data: any): Promise<string>;
    signPersonalMessage(withAccount: any, message: any): Promise<string>;
    unlockAccountByAddress(address: any): Promise<string>;
    signTypedData(withAccount: any, data: any, options?: any): Promise<string>;
    exportAccount(): void;
    forgetDevice(): void;
    __getPage(increment: any): Promise<Account[]>;
    getAddresses(start: number, end: number): Promise<Account[]>;
    getIndexFromAddress(address: string): number | null;
    authorizeHIDPermission(): void;
    _getAccountsBIP44(from: any, to: any): Promise<Account[]>;
    _getPathForIndex(index: any): string;
    _isLedgerLiveHdPath(): boolean;
    _toLedgerPath(path: any): any;
    private getHDPathType;
    private getPathBasePublicKey;
    private getHDPathBase;
    private getHDPathTypeFromPath;
    private _fixAccountDetail;
    getInitialAccounts(): Promise<{
        LedgerLive: Account[];
        BIP44: Account[];
        Legacy: Account[];
    }>;
    getCurrentAccounts(): Promise<Account[]>;
    getAccountInfo(address: string): {
        address: string;
        index: number;
        balance: null;
        hdPathType: LedgerHDPathType | undefined;
        hdPathBasePublicKey: string | undefined;
    } | undefined;
    private getIndexFromPath;
    setHDPathType(hdPathType: HDPathType): Promise<void>;
    setCurrentUsedHDPathType(): Promise<void>;
    getCurrentUsedHDPathType(): Promise<LedgerHDPathType>;
    openEthApp: () => Promise<Buffer>;
    quitApp: () => Promise<Buffer>;
    getAppAndVersion: () => Promise<{
        appName: string;
        version: string;
    }>;
}
export default LedgerBridgeKeyring;
