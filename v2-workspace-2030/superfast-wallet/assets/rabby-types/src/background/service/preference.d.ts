import { TotalBalanceResponse, TokenItem } from './openapi';
import { CHAINS_ENUM, DARK_MODE_TYPE } from 'consts';
import type { IExtractFromPromise } from '@/ui/utils/type';
import { OpenApiService } from '@rabby-wallet/rabby-api';
export interface Account {
    type: string;
    address: string;
    brandName: string;
    alianName?: string;
    displayBrandName?: string;
    index?: number;
    balance?: number;
}
export interface ChainGas {
    gasPrice?: number | null;
    gasLevel?: string | null;
    lastTimeSelect?: 'gasLevel' | 'gasPrice';
    expireAt?: number;
}
export interface GasCache {
    [chainId: string | number]: ChainGas;
}
export interface addedToken {
    [address: string]: string[];
}
export interface Token {
    address: string;
    chain: string;
}
export type IHighlightedAddress = {
    brandName: Account['brandName'];
    address: Account['address'];
};
export type CurvePointCollection = IExtractFromPromise<ReturnType<OpenApiService['getNetCurve']>>;
export interface PreferenceStore {
    currentAccount: Account | undefined | null;
    externalLinkAck: boolean;
    hiddenAddresses: Account[];
    balanceMap: {
        [address: string]: TotalBalanceResponse;
    };
    curvePointsMap: {
        [address: string]: CurvePointCollection;
    };
    testnetBalanceMap: {
        [address: string]: TotalBalanceResponse;
    };
    /**
     * @why only mainnet assets would be calculated in Dashboard, we don't need curvePointsMap for testnet
     */
    /**
     * @deprecated
     */
    useLedgerLive: boolean;
    locale: string;
    watchAddressPreference: Record<string, number>;
    isDefaultWallet: boolean;
    lastTimeSendToken: Record<string, TokenItem>;
    highligtedAddresses: IHighlightedAddress[];
    walletSavedList: any[];
    alianNames?: Record<string, string>;
    initAlianNames: boolean;
    gasCache: GasCache;
    currentVersion: string;
    firstOpen: boolean;
    pinnedChain: string[];
    /**
     * @deprecated
     */
    addedToken: addedToken;
    tokenApprovalChain: Record<string, CHAINS_ENUM>;
    nftApprovalChain: Record<string, CHAINS_ENUM>;
    sendLogTime?: number;
    needSwitchWalletCheck?: boolean;
    lastSelectedSwapPayToken?: Record<string, TokenItem>;
    lastSelectedGasTopUpChain?: Record<string, CHAINS_ENUM>;
    sendEnableTime?: number;
    customizedToken?: Token[];
    blockedToken?: Token[];
    collectionStarred?: Token[];
    /**
     * auto lock time in minutes
     */
    autoLockTime?: number;
    hiddenBalance?: boolean;
    isShowTestnet?: boolean;
    themeMode?: DARK_MODE_TYPE;
    addressSortStore: AddressSortStore;
    safeSelfHostConfirm?: Record<string, boolean>;
    /** @deprecated */
    reserveGasOnSendToken?: boolean;
    isHideEcologyNoticeDict?: Record<string | number, boolean>;
}
export interface AddressSortStore {
    search: string;
    sortType: 'usd' | 'addressType' | 'alphabet';
    lastScrollOffset?: number;
    lastCurrentRecordTime?: number;
}
declare class PreferenceService {
    store: PreferenceStore;
    popupOpen: boolean;
    hasOtherProvider: boolean;
    currentCoboSafeAddress?: Account | null;
    init: () => Promise<void>;
    hasConfirmSafeSelfHost: (networkId: string) => boolean;
    setConfirmSafeSelfHost: (networkId: string) => void;
    getPreference: (key?: string) => any;
    setPreferencePartials: (data: Partial<PreferenceStore>) => void;
    getTokenApprovalChain: (address: string) => CHAINS_ENUM;
    setTokenApprovalChain: (address: string, chain: CHAINS_ENUM) => void;
    getNFTApprovalChain: (address: string) => CHAINS_ENUM;
    setNFTApprovalChain: (address: string, chain: CHAINS_ENUM) => void;
    getLastTimeSendToken: (address: string) => TokenItem;
    setLastTimeSendToken: (address: string, token: TokenItem) => void;
    getLastSelectedSwapPayToken: (address: string) => TokenItem | undefined;
    setLastSelectedSwapPayToken: (address: string, token: TokenItem) => void;
    getLastSelectedGasTopUpChain: (address: string) => CHAINS_ENUM | undefined;
    setLastSelectedGasTopUpChain: (address: string, chain: CHAINS_ENUM) => void;
    setIsDefaultWallet: (val: boolean) => void;
    getIsDefaultWallet: (origin?: string) => boolean;
    getHasOtherProvider: () => boolean;
    setHasOtherProvider: (val: boolean) => void;
    getAcceptLanguages: () => Promise<string[]>;
    /**
     * @deprecated
     */
    getHiddenAddresses: () => Account[];
    hideAddress: (type: string, address: string, brandName: string) => void;
    /**
     * If current account be hidden or deleted
     * call this function to reset current account
     * to the first address in address list
     */
    resetCurrentAccount: () => Promise<void>;
    showAddress: (type: string, address: string) => void;
    getCurrentAccount: () => Account | undefined | null;
    setCurrentAccount: (account: Account | null) => void;
    setPopupOpen: (isOpen: any) => void;
    getPopupOpen: () => boolean;
    updateTestnetAddressBalance: (address: string, data: TotalBalanceResponse) => void;
    removeTestnetAddressBalance: (address: string) => void;
    removeAddressBalance: (address: string) => void;
    updateBalanceAboutCache: (address: string, data: {
        totalBalance?: TotalBalanceResponse;
        curvePoints?: CurvePointCollection;
    }) => void;
    getBalanceAboutCacheByAddress: (address: string) => {
        totalBalance: TotalBalanceResponse;
        curvePoints: {
            timestamp: number;
            usd_value: number;
        }[];
    };
    getBalanceAboutCacheMap: () => {
        balanceMap: {
            [address: string]: TotalBalanceResponse;
        };
        curvePointsMap: {
            [address: string]: {
                timestamp: number;
                usd_value: number;
            }[];
        };
    };
    removeCurvePoints: (address: string) => void;
    /** useless now, maybe useful in the future */
    getExternalLinkAck: () => boolean;
    setExternalLinkAck: (ack?: boolean) => void;
    getLocale: () => string;
    setLocale: (locale: string) => void;
    getThemeMode: () => DARK_MODE_TYPE | undefined;
    setThemeMode: (themeMode: DARK_MODE_TYPE) => void;
    /** @deprecated */
    isReserveGasOnSendToken: () => boolean | undefined;
    getHighlightedAddresses: () => IHighlightedAddress[];
    updateHighlightedAddresses: (list: IHighlightedAddress[]) => void;
    removeHighlightedAddress: (item: IHighlightedAddress) => void;
    getWalletSavedList: () => any[];
    updateWalletSavedList: (list: any[]) => void;
    getInitAlianNameStatus: () => boolean;
    changeInitAlianNameStatus: () => void;
    getLastTimeGasSelection: (chainId: keyof GasCache) => ChainGas | null;
    updateLastTimeGasSelection: (chainId: keyof GasCache, gas: ChainGas) => void;
    getIsFirstOpen: () => boolean;
    updateIsFirstOpen: () => void;
    getSavedChains: () => string[];
    saveChain: (name: string) => void;
    updateChain: (list: string[]) => string[];
    /**
     * @deprecated
     */
    getAddedToken: (address: string) => string[];
    /**
     * @deprecated
     */
    updateAddedToken: (address: string, tokenList: string[]) => void;
    getCustomizedToken: () => Token[];
    hasCustomizedToken: (token: Token) => boolean;
    addCustomizedToken: (token: Token) => void;
    removeCustomizedToken: (token: Token) => void;
    getBlockedToken: () => Token[];
    addBlockedToken: (token: Token) => void;
    removeBlockedToken: (token: Token) => void;
    getCollectionStarred: () => Token[];
    addCollectionStarred: (token: Token) => void;
    removeCollectionStarred: (token: Token) => void;
    getSendLogTime: () => number;
    updateSendLogTime: (time: number) => void;
    getSendEnableTime: () => number;
    updateSendEnableTime: (time: number) => void;
    getNeedSwitchWalletCheck: () => boolean;
    updateNeedSwitchWalletCheck: (value: boolean) => void;
    setAutoLockTime: (time: number) => void;
    setHiddenBalance: (value: boolean) => void;
    getIsShowTestnet: () => boolean;
    setIsShowTestnet: (value: boolean) => void;
    saveCurrentCoboSafeAddress: () => Promise<void>;
    resetCurrentCoboSafeAddress: () => Promise<void>;
    resetAddressSortStoreExpiredValue: () => void;
    getAddressSortStoreValue: (key: keyof AddressSortStore) => string | number | undefined;
    setAddressSortStoreValue: <K extends keyof AddressSortStore>(key: K, value: AddressSortStore[K]) => void;
    setIsHideEcologyNoticeDict: (v: Record<string | number, boolean>) => void;
}
declare const _default: PreferenceService;
export default _default;
