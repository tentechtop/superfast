import { CHAINS_ENUM } from '@debank/common';
import { RPCItem } from '@/background/service/rpc';
import { RootModel } from '.';
type IState = {
    customRPC: Record<CHAINS_ENUM, RPCItem>;
};
export declare const customRPC: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getAllRPC(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<Record<string, RPCItem>>;
        setCustomRPC(this: import("@rematch/core").ModelEffectThisTyped, payload: {
            chain: CHAINS_ENUM;
            url: string;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setRPCEnable(this: import("@rematch/core").ModelEffectThisTyped, payload: {
            chain: CHAINS_ENUM;
            enable: boolean;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        deleteCustomRPC(this: import("@rematch/core").ModelEffectThisTyped, chain: CHAINS_ENUM, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            customRPC: Record<CHAINS_ENUM, RPCItem>;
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
