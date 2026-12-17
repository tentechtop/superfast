import { TokenItem } from '@rabby-wallet/rabby-api/dist/types';
import { AbstractPortfolioToken } from '../utils/portfolio/types';
import { Chain } from '@debank/common';
export declare function useIsTokenAddedLocally(token?: TokenItem | null): {
    onCustomize: boolean;
    onBlocked: boolean;
    isLocal: boolean;
};
export declare function varyTokensByLocal<T extends TokenItem[] | AbstractPortfolioToken[]>(tokenList: T, input: {
    customize?: AbstractPortfolioToken[];
    blocked?: AbstractPortfolioToken[];
}): {
    remote: TokenItem[];
    local: TokenItem[];
};
export declare function useVaryTokensByLocal<T extends TokenItem[] | AbstractPortfolioToken[]>(tokenList: T): {
    remote: TokenItem[];
    local: TokenItem[];
};
export declare function useOperateCustomToken(): {
    addToken: (tokenWithAmount: TokenItem) => Promise<void | AbstractPortfolioToken>;
    removeToken: (tokenWithAmount: TokenItem) => Promise<void | AbstractPortfolioToken>;
};
/** eslint-enable react-hooks/exhaustive-deps */
export declare function useFindCustomToken(input?: {
    chainServerId?: Chain['serverId'];
    isTestnet?: boolean;
    autoSearch?: boolean;
}): {
    searchCustomToken: (opt?: {
        address?: string;
        q?: string;
        chainServerId?: Chain['serverId'];
    }) => Promise<{
        tokenList: TokenItem[];
        portfolioTokenList: AbstractPortfolioToken[];
    } | undefined>;
    debouncedSearchKeyword: string;
    setSearchKeyword: (newState: string, triggerRerender?: any) => void;
    resetSearchResult: () => void;
    tokenList: TokenItem[];
    foundTokenList: AbstractPortfolioToken[];
    isLoading: boolean;
};
/** eslint-disable react-hooks/exhaustive-deps */
declare const useSearchToken: (address: string | undefined, kw: string, chainServerId?: string, withBalance?: boolean, isTestnet?: boolean) => {
    list: AbstractPortfolioToken[];
    isLoading: boolean;
};
export default useSearchToken;
