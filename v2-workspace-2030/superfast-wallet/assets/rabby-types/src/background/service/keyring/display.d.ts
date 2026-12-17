import { Account } from '../preference';
declare class DisplayKeyring {
    type: string;
    constructor(keyring: any);
    unlock: () => Promise<void>;
    getFirstPage: () => Promise<string[]>;
    getNextPage: () => Promise<string[]>;
    getAccounts: () => Promise<string[]>;
    getAccountsWithBrand: () => Promise<Account[]>;
    activeAccounts: (indexes: number[]) => Promise<string[]>;
}
export default DisplayKeyring;
