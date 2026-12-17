import { ConnectedSite } from '@/background/service/permission';
import { RootModel } from '.';
interface PermissionState {
    websites: ConnectedSite[];
}
export declare const permission: {
    name?: string | undefined;
    state: PermissionState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        getWebsites(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        removeWebsite(this: import("@rematch/core").ModelEffectThisTyped, origin: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        favoriteWebsite(this: import("@rematch/core").ModelEffectThisTyped, origin: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        unFavoriteWebsite(this: import("@rematch/core").ModelEffectThisTyped, origin: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        pinWebsite(this: import("@rematch/core").ModelEffectThisTyped, origin: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        unpinWebsite(this: import("@rematch/core").ModelEffectThisTyped, origin: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        clearAll(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        reorderWebsites(this: import("@rematch/core").ModelEffectThisTyped, websites: ConnectedSite[], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: PermissionState, payload: Partial<PermissionState>): {
            websites: ConnectedSite[];
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<PermissionState>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, PermissionState>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, PermissionState>;
});
export {};
