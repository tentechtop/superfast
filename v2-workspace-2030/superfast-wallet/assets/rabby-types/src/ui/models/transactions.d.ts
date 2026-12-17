import { RootModel } from '.';
type IState = {
    pendingTransactionCount: number;
};
export declare const transactions: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getPendingTxCountAsync(this: import("@rematch/core").ModelEffectThisTyped, address: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<number>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            pendingTransactionCount: number;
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
