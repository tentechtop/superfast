import { RootModel } from '.';
import { SignTextHistoryItem } from 'background/service/signTextHistory';
interface SignTextHistoryState {
    history: {
        [key: string]: Record<string, SignTextHistoryItem[]>;
    };
}
export declare const signTxHistory: {
    name?: string | undefined;
    state: SignTextHistoryState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getTransactions(this: import("@rematch/core").ModelEffectThisTyped): Promise<void>;
    };
} & {
    reducers: {
        setField(state: SignTextHistoryState, payload: Partial<SignTextHistoryState>): {
            history: {
                [key: string]: Record<string, SignTextHistoryItem[]>;
            };
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<SignTextHistoryState>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, SignTextHistoryState>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, SignTextHistoryState>;
});
export {};
