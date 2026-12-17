import { CHAINS_ENUM, Chain } from '@debank/common';
export type ChainSelectorPurpose = 'dashboard' | 'sendToken' | 'connect' | 'swap' | 'customRPC' | 'addAsset';
/**
 * @description support mainnet ONLY now
 */
export declare function useAsyncInitializeChainList({ supportChains, onChainInitializedAsync, }: {
    supportChains?: Chain['enum'][];
    onChainInitializedAsync?: (firstEnum: CHAINS_ENUM) => void;
}): {
    matteredList: Chain[];
    unmatteredList: Chain[];
    pinned: CHAINS_ENUM[];
    fetchDataOnce: () => Promise<void>;
    markFinishInitializeChainExternally: (chain: CHAINS_ENUM) => void;
};
