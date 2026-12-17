import { RootModel } from '.';
import { TokenItem } from 'background/service/openapi';
interface SignState {
    tokenDetail: {
        selectToken: TokenItem | null;
        popupVisible: boolean;
    };
}
export declare const sign: {
    name?: string | undefined;
    state: SignState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        openTokenDetailPopup(this: import("@rematch/core").ModelEffectThisTyped, token: TokenItem): void;
        closeTokenDetailPopup(this: import("@rematch/core").ModelEffectThisTyped): void;
    };
} & {
    reducers: {
        setField(state: SignState, payload: Partial<SignState>): {
            tokenDetail: {
                selectToken: TokenItem | null;
                popupVisible: boolean;
            };
        };
        setTokenDetail(state: SignState, payload: SignState['tokenDetail']): {
            tokenDetail: {
                selectToken: TokenItem | null;
                popupVisible: boolean;
            };
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<SignState>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, SignState>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, SignState>;
});
export {};
