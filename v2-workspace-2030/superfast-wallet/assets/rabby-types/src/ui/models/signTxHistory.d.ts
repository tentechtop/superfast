import { RootModel } from '.';
import { TransactionGroup } from 'background/service/transactionHistory';
interface TransactionHistoryState {
    transactions: {
        [key: string]: Record<string, TransactionGroup>;
    };
}
export declare const signTxHistory: {
    name?: string | undefined;
    state: TransactionHistoryState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getTransactions(this: import("@rematch/core").ModelEffectThisTyped): Promise<void>;
    };
} & {
    reducers: {
        setField(state: TransactionHistoryState, payload: Partial<TransactionHistoryState>): {
            transactions: {
                [key: string]: Record<string, TransactionGroup>;
            };
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<TransactionHistoryState>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, TransactionHistoryState>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, TransactionHistoryState>;
});
export {};
