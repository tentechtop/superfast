import { Chain } from '@debank/common';
import type { Account, CurvePointCollection } from '@/background/service/preference';
import { DisplayedKeryring } from 'background/service/keyring';
import { TotalBalanceResponse } from 'background/service/openapi';
import { RootModel } from '.';
import { AbstractPortfolioToken } from 'ui/utils/portfolio/types';
import { DisplayChainWithWhiteLogo } from '@/utils/chain';
export interface AccountState {
    currentAccount: null | Account;
    /**
     * @description alias name of CURRENT account
     */
    alianName: string;
    visibleAccounts: DisplayedKeryring[];
    hiddenAccounts: Account[];
    keyrings: DisplayedKeryring[];
    balanceAboutCache: {
        totalBalance: TotalBalanceResponse | null;
        curvePoints: CurvePointCollection;
    };
    balanceAboutCacheMap: {
        balanceMap: Record<string, TotalBalanceResponse>;
        curvePointsMap: Record<string, CurvePointCollection>;
    };
    matteredChainBalances: {
        [P in Chain['serverId']]?: DisplayChainWithWhiteLogo;
    };
    testnetMatteredChainBalances: {
        [P in Chain['serverId']]?: DisplayChainWithWhiteLogo;
    };
    tokens: {
        list: AbstractPortfolioToken[];
        customize: AbstractPortfolioToken[];
        blocked: AbstractPortfolioToken[];
    };
    testnetTokens: {
        list: AbstractPortfolioToken[];
        customize: AbstractPortfolioToken[];
        blocked: AbstractPortfolioToken[];
    };
    mnemonicAccounts: DisplayedKeryring[];
    [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
}
/**
 * filter chains with balance:
 * 1. greater than $1 and has percentage 1%
 * 2. or >= $1000
 */
export declare function isChainMattered(chainUsdValue: number, totalUsdValue: number): boolean;
type MatteredChainBalancesResult = {
    mainnet: TotalBalanceResponse | null;
    testnet: TotalBalanceResponse | null;
};
declare const symLoaderMatteredBalance: unique symbol;
export declare const account: {
    name?: string | undefined;
    state: AccountState;
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped, _?: any, store?: import("@rematch/core").RematchRootState<RootModel, Record<string, never>> | undefined): Promise<Account>;
        onAccountChanged(this: import("@rematch/core").ModelEffectThisTyped, currentAccountAddress?: string, store?: import("@rematch/core").RematchRootState<RootModel, Record<string, never>> | undefined): Promise<void>;
        getCurrentAccountAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<Account>;
        changeAccountAsync(this: import("@rematch/core").ModelEffectThisTyped, account: Account, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        resetTokenList(this: import("@rematch/core").ModelEffectThisTyped): Promise<void>;
        fetchCurrentAccountAliasNameAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<string>;
        getAllClassAccountsAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<DisplayedKeryring[]>;
        getAllVisibleAccountsAsync(this: import("@rematch/core").ModelEffectThisTyped, _: any, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<DisplayedKeryring[]>;
        getAllHiddenAccountsAsync(this: import("@rematch/core").ModelEffectThisTyped, _: any, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<Account[]>;
        getTypedMnemonicAccountsAsync(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getPersistedBalanceAboutCacheAsync(this: import("@rematch/core").ModelEffectThisTyped, _?: string, _store?: import("@rematch/core").RematchRootState<RootModel, Record<string, never>> | undefined): Promise<{
            balanceMap: {
                [address: string]: TotalBalanceResponse;
            };
            curvePointsMap: {
                [address: string]: {
                    timestamp: number;
                    usd_value: number;
                }[];
            };
        }>;
        addCustomizeToken(this: import("@rematch/core").ModelEffectThisTyped, token: AbstractPortfolioToken, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        removeCustomizeToken(this: import("@rematch/core").ModelEffectThisTyped, token: AbstractPortfolioToken, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        addBlockedToken(this: import("@rematch/core").ModelEffectThisTyped, token: AbstractPortfolioToken, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<AbstractPortfolioToken>;
        removeBlockedToken(this: import("@rematch/core").ModelEffectThisTyped, token: AbstractPortfolioToken, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<AbstractPortfolioToken>;
        triggerFetchBalanceOnBackground(this: import("@rematch/core").ModelEffectThisTyped, options: {
            forceUpdate?: boolean;
        } | void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getMatteredChainBalance(this: import("@rematch/core").ModelEffectThisTyped, options: {
            currentAccountAddress?: string;
            leastLoadingTime?: boolean;
        } | void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<{
            matteredChainBalances: AccountState['matteredChainBalances'];
            testnetMatteredChainBalances: AccountState['testnetMatteredChainBalances'];
        }>;
    };
} & {
    reducers: {
        setField(state: AccountState, payload: Partial<AccountState>): {
            currentAccount: null | Account;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            tokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            testnetTokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
        setTestnetTokenList(state: AccountState, payload: AbstractPortfolioToken[]): {
            testnetTokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            currentAccount: null | Account;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            tokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
        setTokenList(state: AccountState, payload: AbstractPortfolioToken[]): {
            tokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            currentAccount: null | Account;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetTokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
        setTestnetCustomizeTokenList(state: AccountState, payload: AbstractPortfolioToken[]): {
            testnetTokens: {
                customize: AbstractPortfolioToken[];
                list: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            currentAccount: null | Account;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            tokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
        setCustomizeTokenList(state: AccountState, payload: AbstractPortfolioToken[]): {
            tokens: {
                customize: AbstractPortfolioToken[];
                list: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            currentAccount: null | Account;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetTokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
        setBlockedTokenList(state: AccountState, payload: AbstractPortfolioToken[]): {
            tokens: {
                blocked: AbstractPortfolioToken[];
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
            };
            currentAccount: null | Account;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetTokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
        setTestnetBlockedTokenList(state: AccountState, payload: AbstractPortfolioToken[]): {
            testnetTokens: {
                blocked: AbstractPortfolioToken[];
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
            };
            currentAccount: null | Account;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            tokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
        setCurrentAccount(state: AccountState, payload: {
            currentAccount: Account | null;
        }): {
            currentAccount: Account | null;
            /**
             * @description alias name of CURRENT account
             */
            alianName: string;
            visibleAccounts: DisplayedKeryring[];
            hiddenAccounts: Account[];
            keyrings: DisplayedKeryring[];
            balanceAboutCache: {
                totalBalance: TotalBalanceResponse | null;
                curvePoints: CurvePointCollection;
            };
            balanceAboutCacheMap: {
                balanceMap: Record<string, TotalBalanceResponse>;
                curvePointsMap: Record<string, CurvePointCollection>;
            };
            matteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            testnetMatteredChainBalances: {
                [x: string]: DisplayChainWithWhiteLogo | undefined;
            };
            tokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            testnetTokens: {
                list: AbstractPortfolioToken[];
                customize: AbstractPortfolioToken[];
                blocked: AbstractPortfolioToken[];
            };
            mnemonicAccounts: DisplayedKeryring[];
            [symLoaderMatteredBalance]: Promise<MatteredChainBalancesResult> | null;
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<AccountState>;
}) & {
    selectors: (slice: import("@rematch/select").Slicer<AccountState, import("@rematch/core").RematchRootState<RootModel>>) => {
        isShowMnemonic(): (state: import("@rematch/core").RematchRootState<RootModel>) => boolean;
        currentAccountAddr(): (state: import("@rematch/core").RematchRootState<RootModel>) => string | undefined;
        currentBalanceAboutMap(): (state: import("@rematch/core").RematchRootState<RootModel>) => {
            balanceMap: Record<string, TotalBalanceResponse>;
            curvePointsMap: Record<string, CurvePointCollection>;
        };
        allMatteredChainBalances(): (state: import("@rematch/core").RematchRootState<RootModel>) => {
            [x: string]: DisplayChainWithWhiteLogo | undefined;
        };
        isLoadingMateeredChainBalances(): (state: import("@rematch/core").RematchRootState<RootModel>) => boolean;
    };
};
export {};
