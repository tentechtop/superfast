import { RootModel } from '.';
import { CHAINS_ENUM } from 'consts';
import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { BridgeServiceStore } from '@/background/service/bridge';
import { BridgeAggregator } from '@/background/service/openapi';
export declare const bridge: {
    name?: string | undefined;
    state: Partial<BridgeServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        aggregatorsList: BridgeAggregator[];
        aggregatorsListInit: boolean;
        supportedChains: CHAINS_ENUM[];
    };
} & {
    effects: (dispatch: import("@rematch/core").RematchDispatch<RootModel>) => {
        init(this: import("@rematch/core").ModelEffectThisTyped): import("@rematch/core").Action<any, any>;
        syncState(this: import("@rematch/core").ModelEffectThisTyped, key: keyof BridgeServiceStore | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedAggregators(this: import("@rematch/core").ModelEffectThisTyped, selectedAggregators: string[], store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedChain(this: import("@rematch/core").ModelEffectThisTyped, selectedChain: CHAINS_ENUM, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedFromToken(this: import("@rematch/core").ModelEffectThisTyped, selectedFromToken: TokenItem | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        setSelectedToToken(this: import("@rematch/core").ModelEffectThisTyped, selectedToToken: TokenItem | undefined, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        fetchAggregatorsList(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
        fetchSupportedChains(this: import("@rematch/core").ModelEffectThisTyped, _: void, store: import("@rematch/core").RematchRootState<RootModel, Record<string, never>>): Promise<void>;
    };
} & {
    reducers: {
        setField(state: Partial<BridgeServiceStore> & {
            $$initialSelectedChain: CHAINS_ENUM | null;
            aggregatorsList: BridgeAggregator[];
            aggregatorsListInit: boolean;
            supportedChains: CHAINS_ENUM[];
        }, payload: Partial<Partial<BridgeServiceStore> & {
            $$initialSelectedChain: CHAINS_ENUM | null;
            aggregatorsList: BridgeAggregator[];
            aggregatorsListInit: boolean;
            supportedChains: CHAINS_ENUM[];
        }>): {
            selectedChain?: CHAINS_ENUM | null | undefined;
            selectedFromToken?: TokenItem | undefined;
            selectedToToken?: TokenItem | undefined;
            selectedAggregators?: string[] | undefined;
            txQuotes?: Record<string, import("@/background/service/bridge").BridgeRecord> | undefined;
            unlimitedAllowance?: boolean | undefined;
            sortIncludeGasFee?: boolean | undefined;
            firstOpen?: boolean | undefined;
            $$initialSelectedChain: CHAINS_ENUM | null;
            aggregatorsList: BridgeAggregator[];
            aggregatorsListInit: boolean;
            supportedChains: CHAINS_ENUM[];
        };
    };
} & ({} | {
    baseReducer: import("redux").Reducer<Partial<BridgeServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        aggregatorsList: BridgeAggregator[];
        aggregatorsListInit: boolean;
        supportedChains: CHAINS_ENUM[];
    }>;
}) & ({} | {
    selectors: import("@rematch/select").ModelSelectorsFactory<RootModel, Record<string, never>, Partial<BridgeServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        aggregatorsList: BridgeAggregator[];
        aggregatorsListInit: boolean;
        supportedChains: CHAINS_ENUM[];
    }>;
} | {
    selectors: import("@rematch/select").ModelSelectorFactories<RootModel, Record<string, never>, Partial<BridgeServiceStore> & {
        $$initialSelectedChain: CHAINS_ENUM | null;
        aggregatorsList: BridgeAggregator[];
        aggregatorsListInit: boolean;
        supportedChains: CHAINS_ENUM[];
    }>;
});
