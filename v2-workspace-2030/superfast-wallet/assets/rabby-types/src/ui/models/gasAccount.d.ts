import { RootModel } from '.';
import { GasAccountServiceStore } from '@/background/service/gasAccount';
export declare const gasAccount: {
    name?: string | undefined;
    state: Partial<GasAccountServiceStore>;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped): import("@rematch/core").Action<any, any>;
        syncState(this: import("@rematch/core").ModelEffectThisTyped, key: keyof GasAccountServiceStore | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setGasAccountSig(this: import("@rematch/core").ModelEffectThisTyped, { sig, account, }: {
            sig?: string | undefined;
            account?: GasAccountServiceStore['account'];
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: Partial<GasAccountServiceStore>, payload: Partial<Partial<GasAccountServiceStore>>): {
            accountId?: string | undefined;
            sig?: string | undefined;
            account?: {
                address: string;
                type: string;
                brandName: string;
            } | undefined;
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<Partial<GasAccountServiceStore>>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, Partial<GasAccountServiceStore>>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, Partial<GasAccountServiceStore>>;
});
