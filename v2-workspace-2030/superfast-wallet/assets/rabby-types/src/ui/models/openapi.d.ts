import { RootModel } from '.';
interface OpenAPIState {
    host: string;
    testnetHost: string;
}
export declare const openapi: {
    name?: string | undefined;
    state: OpenAPIState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getHost(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setHost(this: import("@rematch/core").ModelEffectThisTyped, host: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getTestnetHost(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setTestnetHost(this: import("@rematch/core").ModelEffectThisTyped, host: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: OpenAPIState, payload: Partial<OpenAPIState>): {
            host: string;
            testnetHost: string;
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<OpenAPIState>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, OpenAPIState>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, OpenAPIState>;
});
export {};
