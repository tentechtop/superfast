import { WalletControllerType } from '@/ui/utils';
import PQueue from 'p-queue';
import React from 'react';
import { Account } from './AccountList';
export declare const sleep: (ms: number) => Promise<unknown>;
export declare const fetchAccountsInfo: (wallet: WalletControllerType, accounts: Account[]) => Promise<Account[]>;
export interface StateProviderProps {
    keyringId: number | null;
    keyring: string;
    brand?: string;
    isLazyImport?: boolean;
}
export declare const HDManagerStateContext: React.Context<{
    currentAccountsLoading: boolean;
    getCurrentAccounts: () => Promise<void>;
    currentAccounts: Account[];
    removeCurrentAccount: (address: string) => void;
    updateCurrentAccountAliasName: (address: string, aliasName: string) => void;
} & {
    tab: "rabby" | "hd";
    setTab: React.Dispatch<React.SetStateAction<"rabby" | "hd">>;
} & {
    selectedAccounts: Account[];
    setSelectedAccounts: React.Dispatch<React.SetStateAction<Account[]>>;
    updateSelectedAccountAliasName: (address: string, aliasName: string) => void;
} & {
    queueRef: React.MutableRefObject<PQueue<import("p-queue/dist/priority-queue").default, import("p-queue").QueueAddOptions>>;
    createTask: (task: () => Promise<any>) => Promise<any>;
} & StateProviderProps>;
export declare const HDManagerStateProvider: React.FC<StateProviderProps>;
