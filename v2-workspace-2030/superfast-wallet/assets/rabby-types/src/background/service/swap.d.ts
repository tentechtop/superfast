import { DEX_ENUM } from '@rabby-wallet/rabby-swap';
import { CHAINS_ENUM } from '@debank/common';
import { GasCache, ChainGas } from './preference';
import { CEX, DEX } from '@/constant';
import { OpenApiService } from '@rabby-wallet/rabby-api';
import { TokenItem } from './openapi';
type ViewKey = keyof typeof CEX | keyof typeof DEX;
export type SwapServiceStore = {
    selectedChain: CHAINS_ENUM | null;
    selectedFromToken?: TokenItem;
    selectedToToken?: TokenItem;
    autoSlippage: boolean;
    isCustomSlippage?: boolean;
    slippage: string;
    recentToTokens?: TokenItem[];
    /**
     * @deprecated
     */
    gasPriceCache: GasCache;
    /**
     * @deprecated
     */
    unlimitedAllowance: boolean;
    /**
     * @deprecated
     */
    selectedDex: DEX_ENUM | null;
    /**
     * @deprecated
     */
    viewList: Record<ViewKey, boolean>;
    /**
     * @deprecated
     */
    tradeList: Record<ViewKey, boolean>;
    /**
     * @deprecated
     */
    sortIncludeGasFee?: boolean;
    preferMEVGuarded: boolean;
};
declare class SwapService {
    store: SwapServiceStore;
    init: () => Promise<void>;
    getSwap: (key?: keyof SwapServiceStore) => string | boolean | TokenItem | SwapServiceStore | GasCache | TokenItem[] | Record<ViewKey, boolean> | null | undefined;
    getLastTimeGasSelection: (chainId: keyof GasCache) => ChainGas | null;
    updateLastTimeGasSelection: (chainId: keyof GasCache, gas: ChainGas) => void;
    getSelectedDex: () => DEX_ENUM | null;
    setSelectedDex: (dexId: DEX_ENUM) => void;
    getSelectedChain: () => CHAINS_ENUM | null;
    setSelectedChain: (chain: CHAINS_ENUM) => void;
    getSelectedFromToken: () => TokenItem | undefined;
    getSelectedToToken: () => TokenItem | undefined;
    setSelectedFromToken: (token?: TokenItem) => void;
    setSelectedToToken: (token?: TokenItem) => void;
    getUnlimitedAllowance: () => boolean;
    setUnlimitedAllowance: (bool: boolean) => void;
    getSwapViewList: () => Record<ViewKey, boolean>;
    setSwapView: (id: ViewKey, bool: boolean) => void;
    getSwapTradeList: () => Record<ViewKey, boolean>;
    setSwapTrade: (dexId: ViewKey, bool: boolean) => void;
    getSwapSortIncludeGasFee: () => boolean;
    setSwapSortIncludeGasFee: (bool: boolean) => void;
    txQuotes: Record<string, Omit<Parameters<OpenApiService['postSwap']>[0], 'tx' | 'tx_id'>>;
    addTx: (chain: CHAINS_ENUM, data: string, quoteInfo: Omit<Parameters<OpenApiService['postSwap']>[0], 'tx' | 'tx_id'>) => void;
    postSwap: (chain: CHAINS_ENUM, hash: string, tx: Parameters<OpenApiService['postSwap']>[0]['tx']) => Promise<any> | undefined;
    getSwapPreferMEVGuarded: () => boolean;
    setSwapPreferMEVGuarded: (bool: boolean) => void;
    setAutoSlippage: (auto: boolean) => void;
    setIsCustomSlippage: (isCustomSlippage: boolean) => void;
    setSlippage: (slippage: string) => void;
    getRecentSwapToTokens: () => TokenItem[];
    setRecentSwapToToken: (token: TokenItem) => void;
}
declare const _default: SwapService;
export default _default;
