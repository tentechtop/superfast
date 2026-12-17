import { CustomTestnetToken, TestnetChain } from '@/background/service/customTestnet';
import { Chain } from '@debank/common';
import { ChainWithBalance, SupportedChain, TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { CHAINS_ENUM } from 'consts';
export declare const getMainnetListFromLocal: () => Promise<any>;
declare const store: {
    mainnetList: Chain[];
    testnetList: TestnetChain[];
};
export declare const updateChainStore: (params: Partial<typeof store>) => void;
export declare const getTestnetChainList: () => TestnetChain[];
export declare const getMainnetChainList: () => Chain[];
export declare const getChainList: (net?: 'mainnet' | 'testnet') => (TestnetChain | Chain)[];
export declare const findChain: (params: {
    enum?: CHAINS_ENUM | string | null;
    id?: number | null;
    serverId?: string | null;
    hex?: string | null;
    networkId?: string | null;
}) => Chain | TestnetChain | null | undefined;
/**
 * @description safe find chain, if not found, return fallback(if provided) or null
 */
export declare function findChainByEnum(chainEnum?: CHAINS_ENUM | string, options?: {
    fallback?: true | CHAINS_ENUM;
}): Chain | null;
export declare function filterChainEnum(chainEnum: CHAINS_ENUM): CHAINS_ENUM | null;
export declare function ensureChainHashValid<T extends {
    [K in CHAINS_ENUM]?: any;
}>(obj: T): T;
export declare function ensureChainListValid<T extends (CHAINS_ENUM | string)[]>(list: T): string[];
/**
 * @description safe find chain
 */
export declare function findChainByID(chainId: Chain['id']): TestnetChain | Chain | null | undefined;
/**
 * @description safe find chain by serverId
 */
export declare function findChainByServerID(chainId: Chain['serverId']): TestnetChain | Chain | null | undefined;
export declare function isTestnet(chainServerId?: string): boolean;
export declare function isTestnetChainId(chainId?: string | number): boolean;
export interface DisplayChainWithWhiteLogo extends ChainWithBalance {
    logo?: string;
    whiteLogo?: string;
}
export declare function formatChainToDisplay(item: ChainWithBalance): DisplayChainWithWhiteLogo;
export declare function sortChainItems<T extends Chain>(items: T[], opts?: {
    cachedChainBalances?: {
        [P in Chain['serverId']]?: DisplayChainWithWhiteLogo;
    };
    supportChains?: CHAINS_ENUM[];
}): T[];
export declare function varyAndSortChainItems(deps: {
    supportChains?: CHAINS_ENUM[];
    searchKeyword?: string;
    pinned: CHAINS_ENUM[];
    matteredChainBalances: {
        [x: string]: DisplayChainWithWhiteLogo | undefined;
    };
    netTabKey?: import('@/ui/component/PillsSwitch/NetSwitchTabs').NetSwitchTabsKey;
    mainnetList?: Chain[];
    testnetList?: Chain[];
}): {
    allSearched: Chain[];
    matteredList: Chain[];
    unmatteredList: Chain[];
};
export declare function makeTokenFromChain(chain: Chain): TokenItem;
export declare function supportedChainToChain(item: SupportedChain): Chain;
export declare const isSameTesnetToken: <T1 extends Pick<CustomTestnetToken, "chainId" | "id">, T2 extends Pick<CustomTestnetToken, "chainId" | "id">>(token1: T1, token2: T2) => boolean;
export {};
