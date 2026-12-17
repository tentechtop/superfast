import { Account } from '../AccountList';
export declare const useQueryAccountsInfo: () => {
    accountsMap: Record<string, Account>;
    pendingMap: Record<string, boolean>;
    createQueryAccountJob: (account: Account) => Promise<void>;
};
