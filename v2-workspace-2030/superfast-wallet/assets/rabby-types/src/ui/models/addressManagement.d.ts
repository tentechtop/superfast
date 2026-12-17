import { RootModel } from '.';
import { Account, IHighlightedAddress } from '@/background/service/preference';
type IState = {
    highlightedAddresses: IHighlightedAddress[];
};
export declare const addressManagement: {
    name?: string | undefined;
    state: IState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getHilightedAddressesAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        toggleHighlightedAddressAsync(this: import("@rematch/core").ModelEffectThisTyped, payload: {
            brandName: Account['brandName'];
            address: Account['address'];
            nextPinned?: boolean;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        removeAddress(this: import("@rematch/core").ModelEffectThisTyped, payload: [address: string, type: string, brand?: string | undefined, removeEmptyKeyrings?: boolean | undefined], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: IState, payload: Partial<IState>): {
            highlightedAddresses: IHighlightedAddress[];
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
