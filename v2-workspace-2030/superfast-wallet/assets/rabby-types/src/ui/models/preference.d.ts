import { RootModel } from '.';
import { TokenItem } from 'background/service/openapi';
import { AddressSortStore, GasCache, addedToken } from 'background/service/preference';
import { CHAINS_ENUM, DARK_MODE_TYPE } from 'consts';
interface PreferenceState {
    externalLinkAck: boolean;
    useLedgerLive: boolean;
    locale: string;
    isDefaultWallet: boolean;
    lastTimeSendToken: Record<string, TokenItem>;
    walletSavedList: [];
    gasCache: GasCache;
    currentVersion: string;
    firstOpen: boolean;
    pinnedChain: string[];
    addedToken: addedToken;
    tokenApprovalChain: Record<string, CHAINS_ENUM>;
    nftApprovalChain: Record<string, CHAINS_ENUM>;
    autoLockTime: number;
    hiddenBalance: boolean;
    isShowTestnet: boolean;
    addressSortStore: AddressSortStore;
    themeMode: DARK_MODE_TYPE;
    reserveGasOnSendToken: boolean;
    isHideEcologyNoticeDict: Record<string | number, boolean>;
}
export declare const preference: {
    name?: string | undefined;
    state: PreferenceState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped): import("@rematch/core").Action<any, any>;
        getPreference(this: import("@rematch/core").ModelEffectThisTyped, key: keyof PreferenceState | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<string | number | boolean | string[] | AddressSortStore | GasCache | Record<string | number, boolean> | Record<string, TokenItem> | Record<string, CHAINS_ENUM> | PreferenceState | addedToken>;
        getIsDefaultWallet(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setIsDefaultWallet(this: import("@rematch/core").ModelEffectThisTyped, isDefault: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getTokenApprovalChain(this: import("@rematch/core").ModelEffectThisTyped, address: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setTokenApprovalChain(this: import("@rematch/core").ModelEffectThisTyped, { address, chain, }: {
            address: string;
            chain: CHAINS_ENUM;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setNFTApprovalChain(this: import("@rematch/core").ModelEffectThisTyped, { address, chain, }: {
            address: string;
            chain: CHAINS_ENUM;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        addPinnedChain(this: import("@rematch/core").ModelEffectThisTyped, chain: CHAINS_ENUM, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        removePinnedChain(this: import("@rematch/core").ModelEffectThisTyped, chain: CHAINS_ENUM, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        updatePinnedChainList(this: import("@rematch/core").ModelEffectThisTyped, chains: CHAINS_ENUM[], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setAutoLockTime(this: import("@rematch/core").ModelEffectThisTyped, time: number, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setIsHideEcologyNoticeDict(this: import("@rematch/core").ModelEffectThisTyped, patch: Record<string | number, boolean>, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setHiddenBalance(this: import("@rematch/core").ModelEffectThisTyped, hidden: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setIsShowTestnet(this: import("@rematch/core").ModelEffectThisTyped, value: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        switchLocale(this: import("@rematch/core").ModelEffectThisTyped, locale: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        switchThemeMode(this: import("@rematch/core").ModelEffectThisTyped, themeMode: DARK_MODE_TYPE, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setIsReserveGasOnSendToken(this: import("@rematch/core").ModelEffectThisTyped, value: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getAddressSortStoreValue(this: import("@rematch/core").ModelEffectThisTyped, key: keyof AddressSortStore, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<string | number | undefined>;
        setAddressSortStoreValue({ key, value }: {
            key: keyof AddressSortStore;
            value: string | number | undefined;
        }, store: any): Promise<void>;
    };
} & {
    reducers: {
        setField(state: PreferenceState, payload: Partial<PreferenceState>): {
            externalLinkAck: boolean;
            useLedgerLive: boolean;
            locale: string;
            isDefaultWallet: boolean;
            lastTimeSendToken: Record<string, TokenItem>;
            walletSavedList: [];
            gasCache: GasCache;
            currentVersion: string;
            firstOpen: boolean;
            pinnedChain: string[];
            addedToken: addedToken;
            tokenApprovalChain: Record<string, CHAINS_ENUM>;
            nftApprovalChain: Record<string, CHAINS_ENUM>;
            autoLockTime: number;
            hiddenBalance: boolean;
            isShowTestnet: boolean;
            addressSortStore: AddressSortStore;
            themeMode: DARK_MODE_TYPE;
            reserveGasOnSendToken: boolean;
            isHideEcologyNoticeDict: Record<string | number, boolean>;
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<PreferenceState>;
}) & {
    selectors: (slice: import("@rematch/select").Slicer<PreferenceState, import("@rematch/core").RematchRootState<RootModel>>) => {
        /** @deprecated */
        isReserveGasOnSendToken(): (state: import("@rematch/core").RematchRootState<RootModel>) => boolean;
    };
};
export {};
