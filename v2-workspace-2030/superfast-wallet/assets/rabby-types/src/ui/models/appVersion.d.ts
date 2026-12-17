import { RootModel } from '.';
type IState = {
    firstNotice: boolean;
    updateContent: string;
    version: string;
};
/**
 * @description state about user installtion, app version
 */
export declare const appVersion: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        checkIfFirstLoginAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        afterFirstLogin(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            firstNotice: boolean;
            updateContent: string;
            version: string;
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
