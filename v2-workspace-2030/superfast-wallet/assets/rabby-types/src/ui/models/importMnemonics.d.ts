import { RootModel } from '.';
import type { Account } from 'background/service/preference';
export type ISimpleAccount = Required<Pick<Account, 'address' | 'alianName' | 'index'>>;
interface IState {
    isExistedKeyring: boolean;
    finalMnemonics: string;
    stashKeyringId: number | null;
    passphrase: string;
    queriedAccountsByAddress: Record<Exclude<Account['address'], undefined>, Account>;
    confirmingAccounts: ISimpleAccount[];
    importedAddresses: Set<Exclude<Account['address'], void>>;
    importedAccounts: Set<Exclude<Pick<Account, 'address' | 'index'>, void>>;
    selectedAddresses: Set<Exclude<Account['address'], void>>;
    draftAddressSelection: Set<Exclude<Account['address'], void>>;
}
export declare const importMnemonics: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        switchKeyring(this: import("@rematch/core").ModelEffectThisTyped, payload: {
            finalMnemonics?: IState['finalMnemonics'];
            passphrase?: IState['passphrase'];
            isExistedKeyring?: IState['isExistedKeyring'];
            stashKeyringId: IState['stashKeyringId'];
        }): void;
        getImportedAccountsAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getImportedAccounts(this: import("@rematch/core").ModelEffectThisTyped, payload: any, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<{
            address: string;
            index: number;
        }[]>;
        cleanUpImportedInfoAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getAccounts(this: import("@rematch/core").ModelEffectThisTyped, payload: {
            firstFlag?: boolean;
            start?: number;
            end?: number;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<Account[]>;
        memorizeQuriedAccounts(this: import("@rematch/core").ModelEffectThisTyped, payload: {
            accounts: Account[];
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): void;
        setImportingAccountAlianNameByIndex(this: import("@rematch/core").ModelEffectThisTyped, payload: {
            index: Account['index'];
            alianName: string;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedAccounts(this: import("@rematch/core").ModelEffectThisTyped, addresses: Exclude<Account['address'], void>[], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        beforeImportMoreAddresses(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): void;
        clearDraftAddresses(this: import("@rematch/core").ModelEffectThisTyped): void;
        confirmAllImportingAccountsAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            isExistedKeyring: boolean;
            finalMnemonics: string;
            stashKeyringId: number | null;
            passphrase: string;
            queriedAccountsByAddress: Record<Exclude<Account['address'], undefined>, Account>;
            confirmingAccounts: ISimpleAccount[];
            importedAddresses: Set<Exclude<Account['address'], void>>;
            importedAccounts: Set<Exclude<Pick<Account, 'address' | 'index'>, void>>;
            selectedAddresses: Set<Exclude<Account['address'], void>>;
            draftAddressSelection: Set<Exclude<Account['address'], void>>;
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<IState>;
}) & {
    selectors: (slice: import("@rematch/select").Slicer<IState, import("@rematch/core").RematchRootState<RootModel>>) => {
        accountsToImport(): (state: import("@rematch/core").RematchRootState<RootModel>) => Account[];
        countDraftSelected(): (state: import("@rematch/core").RematchRootState<RootModel>) => number;
    };
};
export {};
