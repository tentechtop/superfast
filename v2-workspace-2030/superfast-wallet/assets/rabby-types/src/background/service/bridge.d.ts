import { CHAINS_ENUM } from '@debank/common';
import { Tx } from '@rabby-wallet/rabby-api/dist/types';
import { TokenItem } from './openapi';
export type BridgeRecord = {
    aggregator_id: string;
    bridge_id: string;
    from_chain_id: string;
    from_token_id: string;
    from_token_amount: string | number;
    to_chain_id: string;
    to_token_id: string;
    to_token_amount: string | number;
    tx: Partial<Tx>;
    rabby_fee: number;
};
export type BridgeServiceStore = {
    selectedChain: CHAINS_ENUM | null;
    selectedFromToken?: TokenItem;
    selectedToToken?: TokenItem;
    selectedAggregators?: string[];
    txQuotes?: Record<string, BridgeRecord>;
    /**
     * @deprecated
     */
    unlimitedAllowance: boolean;
    /**
     * @deprecated
     */
    sortIncludeGasFee?: boolean;
    /**
     * @deprecated
     */
    firstOpen: boolean;
};
declare class BridgeService {
    store: BridgeServiceStore;
    init: () => Promise<void>;
    getBridgeData: (key?: keyof BridgeServiceStore) => boolean | string[] | CHAINS_ENUM | TokenItem | Record<string, BridgeRecord> | {
        selectedChain: CHAINS_ENUM | null;
        selectedFromToken?: TokenItem | undefined;
        selectedToToken?: TokenItem | undefined;
        selectedAggregators?: string[] | undefined;
        txQuotes?: Record<string, BridgeRecord> | undefined;
        /**
         * @deprecated
         */
        unlimitedAllowance: boolean;
        /**
         * @deprecated
         */
        sortIncludeGasFee?: boolean | undefined;
        /**
         * @deprecated
         */
        firstOpen: boolean;
    } | null | undefined;
    getBridgeAggregators: () => string[] | undefined;
    setBridgeAggregators: (selectedAggregators: string[]) => void;
    getSelectedChain: () => CHAINS_ENUM | null;
    setSelectedChain: (chain: CHAINS_ENUM) => void;
    getSelectedFromToken: () => TokenItem | undefined;
    getSelectedToToken: () => TokenItem | undefined;
    setSelectedFromToken: (token?: TokenItem) => void;
    setSelectedToToken: (token?: TokenItem) => void;
    getUnlimitedAllowance: () => boolean;
    setUnlimitedAllowance: (bool: boolean) => void;
    getBridgeSortIncludeGasFee: () => boolean | undefined;
    setBridgeSortIncludeGasFee: (bool: boolean) => void;
    setBridgeSettingFirstOpen: (bool: boolean) => void;
    txQuotes: Record<string, BridgeRecord>;
    addTx: (chain: CHAINS_ENUM, data: string, info: BridgeRecord) => void;
    postBridge: (chain: CHAINS_ENUM, hash: string, tx: Tx) => Promise<{
        success: boolean;
    }> | undefined;
}
declare const _default: BridgeService;
export default _default;
