/// <reference types="node" />
import EventEmitter from 'events';
export declare const keyringType = "CoboArgus";
interface DeserializeOption {
    accounts?: string[];
    accountDetails?: Record<string, AccountDetail>;
}
interface AccountDetail {
    address: string;
    safeModules: {
        address: string;
        networkId: string;
    }[];
}
interface SignTransactionOptions {
    signatures: string[];
    provider: any;
}
export default class CoboArgusKeyring extends EventEmitter {
    static type: string;
    type: string;
    accounts: string[];
    accountDetails: Record<string, AccountDetail>;
    accountToAdd: string | null;
    constructor(options?: DeserializeOption);
    deserialize(opts: DeserializeOption): void;
    serialize(): Promise<{
        accounts: string[];
        accountDetails: Record<string, AccountDetail>;
    }>;
    setAccountToAdd: (account: string) => void;
    getAccounts(): Promise<string[]>;
    setAccountDetail: (address: string, accountDetail: AccountDetail) => void;
    getAccountDetail: (address: string) => AccountDetail;
    addAccounts: () => Promise<string[]>;
    removeAccount(address: string): void;
    signTransaction(address: string, transaction: any, opts: SignTransactionOptions): Promise<void>;
    signTypedData(): void;
    signPersonalMessage(): void;
}
export {};
