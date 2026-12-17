import { RootModel } from '.';
import { ChainGas } from 'background/service/preference';
import { CHAINS_ENUM } from 'consts';
import { SwapServiceStore } from '@/background/service/swap';
import { DEX_ENUM } from '@rabby-wallet/rabby-swap';
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
export declare const swap: {
    name?: string | undefined;
    state: Partial<SwapServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        supportedDEXList: string[];
    };
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped): import("@rematch/core").Action<any, any>;
        syncState(this: import("@rematch/core").ModelEffectThisTyped, key: keyof SwapServiceStore | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getSwapGasCache(this: import("@rematch/core").ModelEffectThisTyped, chain: CHAINS_ENUM, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<ChainGas | null>;
        updateSwapGasCache(this: import("@rematch/core").ModelEffectThisTyped, obj: {
            chain: CHAINS_ENUM;
            gas: ChainGas;
        }, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSwapDexId(this: import("@rematch/core").ModelEffectThisTyped, selectedDex: DEX_ENUM, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedChain(this: import("@rematch/core").ModelEffectThisTyped, selectedChain: CHAINS_ENUM, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedFromToken(this: import("@rematch/core").ModelEffectThisTyped, selectedFromToken: TokenItem | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedToToken(this: import("@rematch/core").ModelEffectThisTyped, selectedToToken: TokenItem | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setUnlimitedAllowance(this: import("@rematch/core").ModelEffectThisTyped, unlimitedAllowance: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getSwapViewList(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<Record<DEX_ENUM.ONEINCH | DEX_ENUM.PARASWAP | DEX_ENUM.ZEROXAPI | DEX_ENUM.OPENOCEAN | DEX_ENUM.KYBERSWAP | DEX_ENUM.PARASWAPV6 | DEX_ENUM.ODOS | DEX_ENUM.ZEROXAPIV2 | DEX_ENUM.MAGPIE, boolean>>;
        getSwapTradeList(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<Record<DEX_ENUM.ONEINCH | DEX_ENUM.PARASWAP | DEX_ENUM.ZEROXAPI | DEX_ENUM.OPENOCEAN | DEX_ENUM.KYBERSWAP | DEX_ENUM.PARASWAPV6 | DEX_ENUM.ODOS | DEX_ENUM.ZEROXAPIV2 | DEX_ENUM.MAGPIE, boolean>>;
        setSwapView(this: import("@rematch/core").ModelEffectThisTyped, unlimitedAllowance: [id: DEX_ENUM.ONEINCH | DEX_ENUM.PARASWAP | DEX_ENUM.ZEROXAPI | DEX_ENUM.OPENOCEAN | DEX_ENUM.KYBERSWAP | DEX_ENUM.PARASWAPV6 | DEX_ENUM.ODOS | DEX_ENUM.ZEROXAPIV2 | DEX_ENUM.MAGPIE, bool: boolean], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSwapTrade(this: import("@rematch/core").ModelEffectThisTyped, unlimitedAllowance: [dexId: DEX_ENUM.ONEINCH | DEX_ENUM.PARASWAP | DEX_ENUM.ZEROXAPI | DEX_ENUM.OPENOCEAN | DEX_ENUM.KYBERSWAP | DEX_ENUM.PARASWAPV6 | DEX_ENUM.ODOS | DEX_ENUM.ZEROXAPIV2 | DEX_ENUM.MAGPIE, bool: boolean], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getSwapSortIncludeGasFee(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSwapSortIncludeGasFee(this: import("@rematch/core").ModelEffectThisTyped, bool: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getSwapPreferMEV(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSwapPreferMEV(this: import("@rematch/core").ModelEffectThisTyped, bool: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        getSwapSupportedDEXList(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setAutoSlippage(this: import("@rematch/core").ModelEffectThisTyped, autoSlippage: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setIsCustomSlippage(this: import("@rematch/core").ModelEffectThisTyped, isCustomSlippage: boolean, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSlippage(this: import("@rematch/core").ModelEffectThisTyped, slippage: string, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setRecentSwapToToken(this: import("@rematch/core").ModelEffectThisTyped, token: TokenItem, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: Partial<SwapServiceStore> & {
            $$initialSelectedChain: CHAINS_ENUM | null;
            supportedDEXList: string[];
        }, payload: Partial<Partial<SwapServiceStore> & {
            $$initialSelectedChain: CHAINS_ENUM | null;
            supportedDEXList: string[];
        }>): {
            selectedChain?: CHAINS_ENUM | null | undefined;
            selectedFromToken?: TokenItem | undefined;
            selectedToToken?: TokenItem | undefined;
            autoSlippage?: boolean | undefined;
            isCustomSlippage?: boolean | undefined;
            slippage?: string | undefined;
            recentToTokens?: TokenItem[] | undefined;
            gasPriceCache?: import("background/service/preference").GasCache | undefined;
            unlimitedAllowance?: boolean | undefined;
            selectedDex?: DEX_ENUM | null | undefined;
            viewList?: Record<DEX_ENUM.ONEINCH | DEX_ENUM.PARASWAP | DEX_ENUM.ZEROXAPI | DEX_ENUM.OPENOCEAN | DEX_ENUM.KYBERSWAP | DEX_ENUM.PARASWAPV6 | DEX_ENUM.ODOS | DEX_ENUM.ZEROXAPIV2 | DEX_ENUM.MAGPIE, boolean> | undefined;
            tradeList?: Record<DEX_ENUM.ONEINCH | DEX_ENUM.PARASWAP | DEX_ENUM.ZEROXAPI | DEX_ENUM.OPENOCEAN | DEX_ENUM.KYBERSWAP | DEX_ENUM.PARASWAPV6 | DEX_ENUM.ODOS | DEX_ENUM.ZEROXAPIV2 | DEX_ENUM.MAGPIE, boolean> | undefined;
            sortIncludeGasFee?: boolean | undefined;
            preferMEVGuarded?: boolean | undefined;
            $$initialSelectedChain: CHAINS_ENUM | null;
            supportedDEXList: string[];
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<Partial<SwapServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        supportedDEXList: string[];
    }>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, Partial<SwapServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        supportedDEXList: string[];
    }>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, Partial<SwapServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        supportedDEXList: string[];
    }>;
});
