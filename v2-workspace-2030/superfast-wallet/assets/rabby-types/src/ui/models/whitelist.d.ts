import { RootModel } from '.';
type IState = {
    enabled: boolean;
    whitelist: string[];
};
export declare const whitelist: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped): Promise<void>;
        getWhitelist(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getWhitelistEnabled(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            enabled: boolean;
            whitelist: string[];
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
