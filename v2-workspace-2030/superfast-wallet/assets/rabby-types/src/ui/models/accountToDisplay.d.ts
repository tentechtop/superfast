import { RootModel } from '.';
import { DisplayedKeryring } from '@/background/service/keyring';
type IDisplayedAccount = Required<DisplayedKeryring['accounts'][number]>;
export type IDisplayedAccountWithBalance = IDisplayedAccount & {
    balance: number;
    byImport?: boolean;
    publicKey?: string;
    hdPathBasePublicKey?: string;
    hdPathType?: string;
};
type IState = {
    loadingAccounts: boolean;
    accountsList: IDisplayedAccountWithBalance[];
};
export declare const accountToDisplay: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getAllAccountsToDisplay(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        updateAllBalance(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            loadingAccounts: boolean;
            accountsList: IDisplayedAccountWithBalance[];
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<IState>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, IState>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, IState>;
});
export {};
